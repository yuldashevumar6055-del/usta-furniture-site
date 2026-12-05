import type { Actor, Clock, Db, ObjectStore } from "../ports.ts";
import { iso } from "../ports.ts";
import { auditStmt } from "../audit.ts";
import { sha256Hex } from "../integrity/rules.ts";
import { applyBackupEvent } from "../../../../packages/shared/src/status.ts";
import { getImage, rowToState } from "../uploads/images.ts";

/** Parents before children, so foreign keys are satisfied on restore. */
export const TABLE_ORDER = ["locales", "required_variant_widths", "workshops", "accounts", "categories", "category_translations", "projects", "project_translations", "images", "image_variants", "inquiries", "inquiry_rate_limits", "upload_sessions", "upload_parts", "verification_jobs", "settings", "backup_runs", "audit_log"] as const;
export interface DbExport { format: 1; createdAt: string; counts: Record<string, number>; tables: Record<string, Record<string, unknown>[]> }
export interface ManifestEntry { store: "originals" | "public"; key: string; size: number; sha256: string }

export async function exportDatabase(db: Db, clock: Clock): Promise<{ json: string; sha256: string; counts: Record<string, number> }> {
  const tables: DbExport["tables"] = {}; const counts: Record<string, number> = {};
  for (const t of TABLE_ORDER) { tables[t] = await db.all(`SELECT * FROM ${t}`); counts[t] = tables[t].length; }
  const json = JSON.stringify({ format: 1, createdAt: iso(clock), counts, tables } satisfies DbExport);
  return { json, sha256: sha256Hex(new TextEncoder().encode(json)), counts };
}

/** Restores into an EMPTY, freshly migrated database and refuses anything else. Verifies row counts afterwards. */
export async function restoreDatabase(db: Db, clock: Clock, json: string): Promise<{ ok: true; counts: Record<string, number>; unpublished: string[] } | { ok: false; reason: string }> {
  let data: DbExport; try { data = JSON.parse(json); } catch { return { ok: false, reason: "not_json" }; }
  if (data.format !== 1 || !data.tables) return { ok: false, reason: "bad_format" };
  for (const t of ["projects", "images", "inquiries", "audit_log"]) if ((await db.first(`SELECT 1 FROM ${t} LIMIT 1`)) !== null) return { ok: false, reason: "target_not_empty" };
  const wasPublished: { id: string; at: string }[] = [];
  for (const t of TABLE_ORDER) {
    let rows = data.tables[t]; if (!rows) return { ok: false, reason: `missing_table_${t}` };
    // Projects are inserted UNPUBLISHED: the database guard (rightly) refuses a published project whose photos are not restored yet.
    if (t === "projects") rows = rows.map((r) => { if (r.published_at) wasPublished.push({ id: r.id as string, at: r.published_at as string }); return { ...r, published_at: null }; });
    for (let i = 0; i < rows.length; i += 50) {
      await db.batch(rows.slice(i, i + 50).map((r) => { const cols = Object.keys(r); return { sql: `INSERT OR REPLACE INTO ${t} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, params: cols.map((c) => r[c]) }; }));
    }
  }
  // Re-publish only what the guard accepts: a project is public again only if its translations and verified variants are present.
  const unpublished: string[] = [];
  for (const w of wasPublished) { try { await db.run("UPDATE projects SET published_at = ? WHERE id = ?", [w.at, w.id]); } catch { unpublished.push(w.id); } }
  const counts: Record<string, number> = {};
  for (const t of TABLE_ORDER) { counts[t] = (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))!.n; if (counts[t] !== data.counts[t]) return { ok: false, reason: `count_mismatch_${t}` }; }
  await db.batch([auditStmt(clock, "system", "backup.restore", "database", null, { tables: TABLE_ORDER.length })]);
  return { ok: true, counts, unpublished };
}

/** SHA-256 of a stored object: streamed when the store supports it, otherwise read and hashed. null = missing. */
async function hashOf(store: ObjectStore, key: string): Promise<string | null> {
  if (store.sha256) return store.sha256(key);
  const b = await store.get(key); return b ? sha256Hex(b) : null;
}

export async function buildManifest(db: Db): Promise<ManifestEntry[]> {
  const o = await db.all<{ original_key: string; original_size: number; original_sha256: string }>("SELECT original_key, original_size, original_sha256 FROM images WHERE upload_status = 'stored' AND original_key IS NOT NULL");
  const v = await db.all<{ key: string; size: number; sha256: string }>("SELECT key, size, sha256 FROM image_variants WHERE status = 'verified'");
  return [...o.map((r) => ({ store: "originals" as const, key: r.original_key, size: r.original_size, sha256: r.original_sha256 })), ...v.map((r) => ({ store: "public" as const, key: r.key, size: r.size, sha256: r.sha256 }))];
}

export interface Report { missing: string[]; sizeMismatch: string[]; hashMismatch: string[]; backupMissing: string[]; orphaned: string[]; ok: boolean }
/** Compares the database's idea of what exists against the buckets (and optionally the backup copy). `deep` re-hashes every object. */
export async function checkConsistency(d: { db: Db; originals: ObjectStore; publicStore: ObjectStore; backup?: ObjectStore; deep?: boolean }): Promise<Report> {
  const rep: Report = { missing: [], sizeMismatch: [], hashMismatch: [], backupMissing: [], orphaned: [], ok: true };
  const manifest = await buildManifest(d.db); const known = new Set(manifest.map((m) => m.key));
  for (const m of manifest) {
    const store = m.store === "originals" ? d.originals : d.publicStore; const head = await store.head(m.key);
    if (!head) { rep.missing.push(m.key); continue; }
    if (head.size !== m.size) rep.sizeMismatch.push(m.key);
    else if (d.deep) { if ((await hashOf(store, m.key)) !== m.sha256) rep.hashMismatch.push(m.key); }
    if (d.backup && !(await d.backup.head(m.key))) rep.backupMissing.push(m.key);
  }
  for (const [store, prefix] of [[d.originals, "originals/"], [d.publicStore, "public/"]] as const) for (const o of await store.list(prefix)) if (!known.has(o.key)) rep.orphaned.push(o.key);
  rep.ok = !rep.missing.length && !rep.sizeMismatch.length && !rep.hashMismatch.length && !rep.backupMissing.length; // orphans are informational
  return rep;
}

// ----- Per-original backup status (the third, separate status) -----
export async function copyOriginalToBackup(d: { db: Db; clock: Clock; originals: ObjectStore; backup: ObjectStore; actor: Actor; imageId: string }) {
  const img = await getImage(d.db, d.imageId); if (!img || img.upload_status !== "stored" || !img.original_key) return { ok: false as const, reason: "not_stored" };
  const bytes = await d.originals.get(img.original_key); if (!bytes) return { ok: false as const, reason: "original_missing" };
  try { await d.backup.put(img.original_key, bytes, { sha256: img.original_sha256 }); }
  catch { await d.db.batch([{ sql: "UPDATE images SET backup_status = 'failed' WHERE id = ?", params: [d.imageId] }, auditStmt(d.clock, d.actor, "backup.copy_failed", "image", d.imageId)]); return { ok: false as const, reason: "copy_rejected" }; }
  const next = applyBackupEvent(rowToState(img), { type: "copied" });
  await d.db.batch([{ sql: "UPDATE images SET backup_status = ? WHERE id = ?", params: [next.backup, d.imageId] }, auditStmt(d.clock, d.actor, "backup.copy", "image", d.imageId)]);
  return { ok: true as const };
}
/** "verified" = the copy was re-read and re-hashed, and matches the original's proven SHA-256. Needs integrity=verified first. */
export async function verifyBackupCopy(d: { db: Db; clock: Clock; backup: ObjectStore; actor: Actor; imageId: string }) {
  const img = await getImage(d.db, d.imageId); if (!img || !img.original_key) return { ok: false as const, reason: "not_found" };
  if (img.integrity_status !== "verified") return { ok: false as const, reason: "integrity_required" };
  const actual = await hashOf(d.backup, img.original_key); const at = iso(d.clock);
  if (actual !== img.original_sha256) {
    await d.db.batch([{ sql: "UPDATE images SET backup_status = 'failed', backup_verified_at = NULL WHERE id = ?", params: [d.imageId] }, auditStmt(d.clock, d.actor, "backup.verify_failed", "image", d.imageId, { missing: actual === null })]);
    return { ok: false as const, reason: actual !== null ? "checksum_mismatch" : "backup_missing" };
  }
  await d.db.batch([{ sql: "UPDATE images SET backup_status = 'verified', backup_verified_at = ? WHERE id = ?", params: [at, d.imageId] }, auditStmt(d.clock, d.actor, "backup.verified", "image", d.imageId)]);
  return { ok: true as const };
}
/** Copies EVERY object the database references (originals and public variants) to the backup store. */
export async function backupAllObjects(d: { db: Db; originals: ObjectStore; publicStore: ObjectStore; backup: ObjectStore }) {
  let copied = 0;
  for (const m of await buildManifest(d.db)) { const src = m.store === "originals" ? d.originals : d.publicStore; const b = await src.get(m.key); if (b) { await d.backup.put(m.key, b, { sha256: m.sha256 }); copied++; } }
  return copied;
}
/** Restores objects from the backup store into (new) buckets, verifying every SHA-256 against the database. */
export async function restoreObjects(d: { db: Db; backup: ObjectStore; originals: ObjectStore; publicStore: ObjectStore }) {
  const out = { restored: 0, failed: [] as string[] };
  for (const m of await buildManifest(d.db)) {
    const b = await d.backup.get(m.key); if (!b || sha256Hex(b) !== m.sha256) { out.failed.push(m.key); continue; }
    await (m.store === "originals" ? d.originals : d.publicStore).put(m.key, b, { sha256: m.sha256 }); out.restored++;
  }
  return out;
}
