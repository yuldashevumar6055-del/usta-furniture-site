import type { Actor, Clock, Db, MultipartStore, ObjectStore } from "../ports.ts";
import { iso } from "../ports.ts";
import { auditStmt } from "../audit.ts";
import { MIN_PART_SIZE, verifyMultipartTransport } from "../integrity/rules.ts";
import { getImage, originalKey } from "./images.ts";
import type { Outcome } from "./images.ts";
import { jpegHasGps, MAX_MULTIPART_PART_BYTES, MAX_ORIGINAL_BYTES } from "./validate.ts";

export const DEFAULT_PART_SIZE = 8 * 1024 * 1024;
export const MAX_PARTS = 10_000;
export const SESSION_DAYS = 7; // R2 aborts incomplete multipart uploads after 7 days
type Session = { id: string; image_id: string; upload_id: string; store_key: string; total_size: number; part_size: number; total_parts: number; state: string; expires_at: string };

export const partSizeFor = (s: Session, n: number) => (n < s.total_parts ? s.part_size : s.total_size - s.part_size * (s.total_parts - 1));

export async function initMultipart(d: { db: Db; clock: Clock; store: MultipartStore; actor: Actor; sessionId: string; imageId: string; partSize?: number }): Promise<Outcome & { totalParts?: number; partSize?: number }> {
  const img = await getImage(d.db, d.imageId);
  if (!img) return { ok: false, reason: "not_found" };
  if (img.upload_kind !== "multipart") return { ok: false, reason: "wrong_kind" };
  if (img.upload_status === "stored") return { ok: false, reason: "already_stored" };
  const partSize = d.partSize ?? DEFAULT_PART_SIZE;
  if (img.original_size > MAX_ORIGINAL_BYTES) return { ok: false, reason: "file_too_large" };
  if (partSize < MIN_PART_SIZE) return { ok: false, reason: "part_size_too_small" };
  if (partSize > MAX_MULTIPART_PART_BYTES) return { ok: false, reason: "part_size_too_large" };
  const totalParts = Math.ceil(img.original_size / partSize);
  if (totalParts > MAX_PARTS) return { ok: false, reason: "too_many_parts" };
  const key = originalKey(img);
  const { uploadId } = await d.store.create(key);
  const expires = new Date(d.clock.now().getTime() + SESSION_DAYS * 86400_000).toISOString();
  await d.db.batch([
    { sql: "DELETE FROM upload_sessions WHERE image_id = ?", params: [d.imageId] },
    { sql: "INSERT INTO upload_sessions (id, image_id, upload_id, store_key, total_size, part_size, total_parts, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?)",
      params: [d.sessionId, d.imageId, uploadId, key, img.original_size, partSize, totalParts, iso(d.clock), expires] },
    { sql: "UPDATE images SET upload_status = 'uploading' WHERE id = ?", params: [d.imageId] },
    auditStmt(d.clock, d.actor, "image.multipart_start", "image", d.imageId, { totalParts, partSize }),
  ]);
  return { ok: true, totalParts, partSize };
}

/** Resume: the database knows which parts are done, even after the browser or the Worker restarted. */
export async function sessionState(db: Db, imageId: string) {
  const s = await db.first<Session>("SELECT * FROM upload_sessions WHERE image_id = ?", [imageId]);
  if (!s) return null;
  const done = (await db.all<{ part_number: number }>("SELECT part_number FROM upload_parts WHERE session_id = ? ORDER BY part_number", [s.id])).map((r) => r.part_number);
  const missing: number[] = []; for (let n = 1; n <= s.total_parts; n++) if (!done.includes(n)) missing.push(n);
  return { session: s, done, missing };
}

export async function putPart(d: { db: Db; clock: Clock; store: MultipartStore; sessionId: string; partNumber: number; bytes: Uint8Array; clientMd5: string; requireNoGps?: boolean }): Promise<Outcome> {
  const s = await d.db.first<Session>("SELECT * FROM upload_sessions WHERE id = ?", [d.sessionId]);
  if (!s) return { ok: false, reason: "no_session" };
  if (s.state !== "open") return { ok: false, reason: `session_${s.state}` };
  if (s.expires_at <= iso(d.clock)) return { ok: false, reason: "session_expired" };
  if (d.partNumber < 1 || d.partNumber > s.total_parts) return { ok: false, reason: "bad_part_number" };
  if (d.bytes.length > MAX_MULTIPART_PART_BYTES) return { ok: false, reason: "part_too_large" };
  if (d.bytes.length !== partSizeFor(s, d.partNumber)) return { ok: false, reason: "bad_part_size" };
  if (d.partNumber === 1 && d.requireNoGps) { const g = jpegHasGps(d.bytes); if (g.gpsFound || g.xmpGps) return { ok: false, reason: "gps_present" }; } // EXIF lives at the start of the file
  const { etag } = await d.store.uploadPart(s.store_key, s.upload_id, d.partNumber, d.bytes);
  // R2 computed the MD5 of what it received; the browser computed it before sending. They must agree (no Worker CPU spent hashing).
  if (etag.replace(/"/g, "").toLowerCase() !== d.clientMd5.toLowerCase()) return { ok: false, reason: "part_md5_mismatch" };
  await d.db.run("INSERT INTO upload_parts (session_id, part_number, size, md5, etag) VALUES (?,?,?,?,?) ON CONFLICT(session_id, part_number) DO UPDATE SET size = excluded.size, md5 = excluded.md5, etag = excluded.etag",
    [s.id, d.partNumber, d.bytes.length, d.clientMd5.toLowerCase(), etag]);
  return { ok: true };
}

/** Completion proves transport only: the original ends as upload=stored, integrity=transport_checked (NEVER verified). */
export async function completeMultipart(d: { db: Db; clock: Clock; store: MultipartStore & ObjectStore; actor: Actor; imageId: string; jobId: string }): Promise<Outcome> {
  const st = await sessionState(d.db, d.imageId);
  if (!st) return { ok: false, reason: "no_session" };
  if (st.session.state !== "open") return { ok: false, reason: `session_${st.session.state}` };
  if (st.missing.length) return { ok: false, reason: "parts_missing" };
  const parts = await d.db.all<{ part_number: number; md5: string; etag: string }>("SELECT part_number, md5, etag FROM upload_parts WHERE session_id = ? ORDER BY part_number", [st.session.id]);
  const abort = async (reason: string): Promise<Outcome> => {
    await d.store.delete(st.session.store_key);
    await d.db.batch([
      { sql: "UPDATE images SET upload_status = 'failed', integrity_note = ? WHERE id = ?", params: [reason, d.imageId] },
      { sql: "UPDATE upload_sessions SET state = 'aborted' WHERE id = ?", params: [st.session.id] },
      auditStmt(d.clock, d.actor, "image.original_upload_failed", "image", d.imageId, { reason, kind: "multipart" }),
    ]);
    return { ok: false, reason };
  };
  let done: { size: number; etag: string };
  try { done = await d.store.complete(st.session.store_key, st.session.upload_id, parts.map((p) => ({ partNumber: p.part_number, etag: p.etag }))); }
  catch { return abort("storage_rejected_complete"); }
  const verdict = verifyMultipartTransport({ clientPartMd5: parts.map((p) => p.md5), r2PartEtags: parts.map((p) => p.etag), finalEtag: done.etag, finalSize: done.size, expectedSize: st.session.total_size });
  if (!verdict.ok) return abort(verdict.reason);
  const at = iso(d.clock);
  await d.db.batch([
    { sql: "UPDATE images SET original_key = ?, upload_status = 'stored', integrity_status = 'transport_checked', integrity_method = 'md5_parts_etag', integrity_verified_at = NULL, integrity_note = NULL WHERE id = ?", params: [st.session.store_key, d.imageId] },
    { sql: "UPDATE upload_sessions SET state = 'completed' WHERE id = ?", params: [st.session.id] },
    // Independent SHA-256 verification is queued immediately; "verified" cannot happen without it.
    { sql: "INSERT INTO verification_jobs (id, image_id, trigger, requested_by, requested_at) VALUES (?,?, 'upload_complete', ?, ?)", params: [d.jobId, d.imageId, d.actor, at] },
    auditStmt(d.clock, d.actor, "image.original_upload", "image", d.imageId, { kind: "multipart", size: done.size, integrity: "transport_checked" }),
  ]);
  return { ok: true };
}

export async function abortMultipart(d: { db: Db; clock: Clock; store: MultipartStore; actor: Actor; imageId: string }) {
  const st = await sessionState(d.db, d.imageId);
  if (!st || st.session.state !== "open") return;
  await d.store.abort(st.session.store_key, st.session.upload_id);
  await d.db.batch([
    { sql: "UPDATE upload_sessions SET state = 'aborted' WHERE id = ?", params: [st.session.id] },
    { sql: "UPDATE images SET upload_status = 'failed', integrity_note = 'aborted' WHERE id = ? AND upload_status <> 'stored'", params: [d.imageId] },
    auditStmt(d.clock, d.actor, "image.multipart_abort", "image", d.imageId),
  ]);
}

/** Scheduled cleanup: sessions past their 7-day life become 'expired' and the image can be retried from scratch. */
export async function expireStaleSessions(d: { db: Db; clock: Clock; store: MultipartStore }) {
  const stale = await d.db.all<Session>("SELECT * FROM upload_sessions WHERE state = 'open' AND expires_at <= ?", [iso(d.clock)]);
  for (const s of stale) {
    try { await d.store.abort(s.store_key, s.upload_id); } catch { /* already gone: R2 aborts expired uploads itself */ }
    await d.db.batch([
      { sql: "UPDATE upload_sessions SET state = 'expired' WHERE id = ?", params: [s.id] },
      { sql: "UPDATE images SET upload_status = 'failed', integrity_note = 'session_expired' WHERE id = ? AND upload_status <> 'stored'", params: [s.image_id] },
      auditStmt(d.clock, "system", "image.multipart_expired", "image", s.image_id),
    ]);
  }
  return stale.length;
}
