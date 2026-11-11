// Independent SHA-256 verification. Deliberately a PORTABLE function: it does not assume it runs inside a Worker,
// because hashing a large original exceeds the Workers Free CPU limit. See docs/11-verification-infrastructure.md.
import type { Actor, Clock, Db, ObjectStore } from "../ports.ts";
import { iso } from "../ports.ts";
import { auditStmt } from "../audit.ts";
import { sha256Hex } from "./rules.ts";
import { getImage } from "../uploads/images.ts";

export interface VerificationDispatcher { dispatch(jobId: string): Promise<void> }

export async function requestVerification(db: Db, clock: Clock, actor: Actor, jobId: string, imageId: string, trigger: "verify_now" | "scheduled" = "verify_now") {
  const img = await getImage(db, imageId);
  if (!img) return { ok: false as const, reason: "not_found" };
  if (img.upload_status !== "stored") return { ok: false as const, reason: "not_stored" };
  const open = await db.first("SELECT id FROM verification_jobs WHERE image_id = ? AND status IN ('queued','running')", [imageId]);
  if (open) return { ok: false as const, reason: "already_queued" };
  await db.batch([
    { sql: "INSERT INTO verification_jobs (id, image_id, trigger, requested_by, requested_at) VALUES (?,?,?,?,?)", params: [jobId, imageId, trigger, actor, iso(clock)] },
    auditStmt(clock, actor, "image.verify_requested", "image", imageId, { trigger }),
  ]);
  return { ok: true as const, jobId };
}

export async function runVerificationJob(d: { db: Db; clock: Clock; originals: ObjectStore; hash?: (b: Uint8Array) => string | Promise<string> }, jobId: string) {
  const job = await d.db.first<{ id: string; image_id: string; status: string }>("SELECT id, image_id, status FROM verification_jobs WHERE id = ?", [jobId]);
  if (!job || job.status !== "queued") return { ok: false as const, reason: job ? `job_${job.status}` : "no_job" };
  const claimed = await d.db.run("UPDATE verification_jobs SET status = 'running', started_at = ? WHERE id = ? AND status = 'queued'", [iso(d.clock), jobId]);
  if (claimed.changes !== 1) return { ok: false as const, reason: "claimed_elsewhere" };
  const img = await getImage(d.db, job.image_id);
  const at = iso(d.clock);
  const finish = (status: string, detail: string | null, imgSql: string, imgParams: unknown[], action: string) =>
    d.db.batch([
      { sql: "UPDATE verification_jobs SET status = ?, finished_at = ?, detail = ? WHERE id = ?", params: [status, at, detail, jobId] },
      { sql: imgSql, params: imgParams },
      auditStmt(d.clock, "system", action, "image", job.image_id, { jobId, detail }),
    ]);
  const mismatchSql = "UPDATE images SET integrity_status = 'failed', integrity_method = NULL, integrity_verified_at = NULL, integrity_note = ?, last_audit_at = ?, last_audit_result = ?, backup_status = CASE WHEN backup_status = 'verified' THEN 'copied' ELSE backup_status END WHERE id = ?";
  if (!img || !img.original_key) { await finish("failed", "no_original", "UPDATE images SET last_audit_at = ? WHERE id = ?", [at, job.image_id], "image.verify_failed"); return { ok: false as const, reason: "no_original" }; }
  // Streaming hash when the store supports it (R2), so a 100 MB original is never held in memory at once.
  let actual: string | null;
  if (!d.hash && d.originals.sha256) actual = await d.originals.sha256(img.original_key);
  else { const bytes = await d.originals.get(img.original_key); actual = bytes ? await (d.hash ?? sha256Hex)(bytes) : null; }
  if (actual === null) { await finish("mismatch", "missing", mismatchSql, ["original_missing", at, "missing", img.id], "image.verify_mismatch"); return { ok: false as const, reason: "missing" }; }
  if (actual !== img.original_sha256) { await finish("mismatch", "checksum_mismatch", mismatchSql, ["checksum_mismatch", at, "mismatch", img.id], "image.verify_mismatch"); return { ok: false as const, reason: "checksum_mismatch" }; }
  await finish("succeeded", null,
    "UPDATE images SET integrity_status = 'verified', integrity_method = 'independent_sha256', integrity_verified_at = ?, integrity_note = NULL, last_audit_at = ?, last_audit_result = 'ok' WHERE id = ? AND upload_status = 'stored'",
    [at, at, img.id], "image.verified");
  return { ok: true as const };
}

/** Weekly audit selection: every stored original not verified, never audited, or last audited over `days` ago. */
export async function enqueueScheduledAudits(db: Db, clock: Clock, newId: () => string, days = 7, limit = 500) {
  const cutoff = new Date(clock.now().getTime() - days * 86400_000).toISOString();
  const rows = await db.all<{ id: string }>(
    "SELECT id FROM images WHERE upload_status = 'stored' AND (integrity_status <> 'verified' OR last_audit_at IS NULL OR last_audit_at < ?) ORDER BY COALESCE(last_audit_at, '') LIMIT ?", [cutoff, limit]);
  let queued = 0;
  for (const r of rows) { const res = await requestVerification(db, clock, "system", newId(), r.id, "scheduled"); if (res.ok) queued++; }
  return queued;
}
