import type { Actor, Clock, Db, ObjectStore } from "../ports.ts";
import { iso } from "../ports.ts";
import { auditStmt } from "../audit.ts";
import { applyIntegrityEvent, canTransitionUpload } from "../../../../packages/shared/src/status.ts";
import type { ImageState, UploadKind } from "../../../../packages/shared/src/status.ts";
import { verifySingle } from "../integrity/rules.ts";
import { checkPublicVariant, MAX_ORIGINAL_BYTES, MAX_SINGLE_UPLOAD_BYTES, stripJpegGps } from "./validate.ts";

export interface ImageRow {
  id: string; project_id: string; original_name: string; original_key: string | null; original_size: number; original_sha256: string;
  upload_kind: UploadKind; upload_status: ImageState["upload"]; integrity_status: ImageState["integrity"]; integrity_method: ImageState["method"];
  integrity_verified_at: string | null; backup_status: ImageState["backup"];
}
export const getImage = (db: Db, id: string) => db.first<ImageRow>("SELECT * FROM images WHERE id = ?", [id]);
export const rowToState = (r: ImageRow): ImageState => ({ kind: r.upload_kind, upload: r.upload_status, integrity: r.integrity_status, method: r.integrity_method, verifiedAt: r.integrity_verified_at, backup: r.backup_status });
export const originalKey = (r: Pick<ImageRow, "project_id" | "id" | "original_sha256">) => `originals/${r.project_id}/${r.id}/${r.original_sha256}`;

export type Outcome = { ok: true } | { ok: false; reason: string };

export function registerImage(db: Db, clock: Clock, actor: Actor, i: { id: string; projectId: string; name: string; size: number; sha256: string; kind: UploadKind; position?: number }) {
  if (!Number.isSafeInteger(i.size) || i.size < 1 || i.size > MAX_ORIGINAL_BYTES) throw new Error("invalid_image_size");
  if (i.kind === "single" && i.size > MAX_SINGLE_UPLOAD_BYTES) throw new Error("invalid_single_upload_size");
  return db.batch([
    { sql: "INSERT INTO images (id, project_id, position, original_name, original_size, original_sha256, upload_kind, created_at) VALUES (?,?,?,?,?,?,?,?)",
      params: [i.id, i.projectId, i.position ?? 0, i.name, i.size, i.sha256.toLowerCase(), i.kind, iso(clock)] },
    auditStmt(clock, actor, "image.register", "image", i.id, { projectId: i.projectId, kind: i.kind, size: i.size }),
  ]);
}

async function fail(db: Db, clock: Clock, actor: Actor, id: string, reason: string, deleteKey?: { store: ObjectStore; key: string }): Promise<Outcome> {
  if (deleteKey) await deleteKey.store.delete(deleteKey.key);
  await db.batch([
    { sql: "UPDATE images SET upload_status = 'failed', integrity_note = ? WHERE id = ? AND upload_status <> 'stored'", params: [reason, id] },
    auditStmt(clock, actor, "image.original_upload_failed", "image", id, { reason }),
  ]);
  return { ok: false, reason };
}

/** Single-request original upload. R2 verifies the declared SHA-256 on receipt; we then independently re-check checksum + size. */
export async function uploadOriginalSingle(d: { db: Db; clock: Clock; originals: ObjectStore; actor: Actor; imageId: string; bytes: Uint8Array; requireNoGps?: boolean }): Promise<Outcome> {
  const { db, clock, originals, actor, imageId, bytes } = d;
  const img = await getImage(db, imageId);
  if (!img) return { ok: false, reason: "not_found" };
  if (img.upload_kind !== "single") return { ok: false, reason: "wrong_kind" };
  if (!canTransitionUpload(img.upload_status, "uploading")) return { ok: false, reason: `already_${img.upload_status}` };
  if (bytes.length !== img.original_size) return fail(db, clock, actor, imageId, "size_mismatch");
  if (d.requireNoGps && stripJpegGps(bytes).gpsFound) return fail(db, clock, actor, imageId, "gps_present");
  await db.run("UPDATE images SET upload_status = 'uploading' WHERE id = ?", [imageId]);
  const key = originalKey(img);
  try { await originals.put(key, bytes, { sha256: img.original_sha256 }); }
  catch { return fail(db, clock, actor, imageId, "storage_rejected_checksum"); }
  const stored = await originals.head(key); // independent look at what is really stored
  if (!stored) return fail(db, clock, actor, imageId, "missing_after_put");
  const verdict = verifySingle({ expected: { sha256: img.original_sha256, size: img.original_size }, stored });
  if (!verdict.ok) return fail(db, clock, actor, imageId, verdict.reason, { store: originals, key });
  const at = iso(clock);
  const next = applyIntegrityEvent({ ...rowToState(img), upload: "stored" }, { type: "single_r2_verified", at });
  await db.batch([
    { sql: "UPDATE images SET original_key = ?, upload_status = 'stored', integrity_status = ?, integrity_method = ?, integrity_verified_at = ?, integrity_note = NULL WHERE id = ?",
      params: [key, next.integrity, next.method, next.verifiedAt, imageId] },
    auditStmt(clock, actor, "image.original_upload", "image", imageId, { kind: "single", size: stored.size, integrity: next.integrity, method: next.method }),
  ]);
  return { ok: true };
}

export const variantKey = (sha256: string, width: number, format: string) => `public/img/${sha256}-${width}.${format === "jpeg" ? "jpg" : "webp"}`;

/** Public variant: validated (format, size, NO metadata), stored with R2-verified SHA-256, then re-checked. Only then 'verified'. */
export async function uploadVariant(d: { db: Db; clock: Clock; publicStore: ObjectStore; actor: Actor; imageId: string; width: number; bytes: Uint8Array; sha256: string }): Promise<Outcome> {
  const { db, clock, publicStore, actor, imageId, width, bytes } = d;
  const sha256 = d.sha256.toLowerCase();
  const check = checkPublicVariant(bytes);
  const markFailed = async (reason: string, format: string = "webp"): Promise<Outcome> => {
    await db.batch([
      { sql: "INSERT INTO image_variants (image_id, width, format, key, size, sha256, status) VALUES (?,?,?,?,?,?, 'failed') ON CONFLICT(image_id, width) DO UPDATE SET status = 'failed', verified_at = NULL",
        params: [imageId, width, format, variantKey(sha256, width, format), Math.max(bytes.length, 1), sha256] },
      auditStmt(clock, actor, "image.variant_upload_failed", "image", imageId, { width, reason }),
    ]);
    return { ok: false, reason };
  };
  if (!(await getImage(db, imageId))) return { ok: false, reason: "not_found" };
  if (!check.ok) return markFailed(check.reason);
  const key = variantKey(sha256, width, check.format);
  try { await publicStore.put(key, bytes, { sha256 }); } catch { return markFailed("storage_rejected_checksum", check.format); }
  const head = await publicStore.head(key);
  if (!head || head.size !== bytes.length || head.sha256 !== sha256) return markFailed("post_store_check_failed", check.format);
  const at = iso(clock);
  await db.batch([
    { sql: "INSERT INTO image_variants (image_id, width, format, key, size, sha256, status, verified_at) VALUES (?,?,?,?,?,?, 'verified', ?) ON CONFLICT(image_id, width) DO UPDATE SET format = excluded.format, key = excluded.key, size = excluded.size, sha256 = excluded.sha256, status = 'verified', verified_at = excluded.verified_at",
      params: [imageId, width, check.format, key, bytes.length, sha256, at] },
    auditStmt(clock, actor, "image.variant_upload", "image", imageId, { width, format: check.format, size: bytes.length }),
  ]);
  return { ok: true };
}
