import type { Actor, Clock, Db, ObjectStore } from "../ports.ts";
import { iso } from "../ports.ts";
import { auditStmt } from "../audit.ts";

export type Translations = Record<string, { title: string; description: string }>;
export interface NewProject { id: string; categoryId: number; slug: string; year?: number | null; featured?: boolean; translations: Translations }
export type PublishResult = { ok: true } | { ok: false; reasons: string[] };

export const TRASH_DAYS = 30;

export function createProject(db: Db, clock: Clock, actor: Actor, p: NewProject) {
  const now = iso(clock);
  const stmts = [
    { sql: "INSERT INTO projects (id, category_id, slug, year, is_featured, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
      params: [p.id, p.categoryId, p.slug, p.year ?? null, p.featured ? 1 : 0, now, now] },
    ...Object.entries(p.translations).map(([locale, t]) => ({
      sql: "INSERT INTO project_translations (project_id, locale, title, description) VALUES (?,?,?,?)", params: [p.id, locale, t.title, t.description] })),
    auditStmt(clock, actor, "project.create", "project", p.id, { slug: p.slug, locales: Object.keys(p.translations) }),
  ];
  return db.batch(stmts);
}

/** Audit records WHICH fields changed, never their free-text content. */
export function updateProject(db: Db, clock: Clock, actor: Actor, id: string, patch: { categoryId?: number; slug?: string; year?: number | null; featured?: boolean; translations?: Translations }) {
  const sets: string[] = ["updated_at = ?"]; const params: unknown[] = [iso(clock)]; const changed: string[] = [];
  if (patch.categoryId !== undefined) { sets.push("category_id = ?"); params.push(patch.categoryId); changed.push("category"); }
  if (patch.slug !== undefined) { sets.push("slug = ?"); params.push(patch.slug); changed.push("slug"); }
  if (patch.year !== undefined) { sets.push("year = ?"); params.push(patch.year); changed.push("year"); }
  if (patch.featured !== undefined) { sets.push("is_featured = ?"); params.push(patch.featured ? 1 : 0); changed.push("featured"); }
  const stmts = [{ sql: `UPDATE projects SET ${sets.join(", ")} WHERE id = ? AND deleted_at IS NULL`, params: [...params, id] }];
  for (const [locale, t] of Object.entries(patch.translations ?? {})) {
    stmts.push({ sql: "INSERT INTO project_translations (project_id, locale, title, description) VALUES (?,?,?,?) ON CONFLICT(project_id, locale) DO UPDATE SET title = excluded.title, description = excluded.description", params: [id, locale, t.title, t.description] });
    changed.push(`text:${locale}`);
  }
  stmts.push(auditStmt(clock, actor, "project.update", "project", id, { changed }));
  return db.batch(stmts);
}

export function deleteProject(db: Db, clock: Clock, actor: Actor, id: string) {
  const now = iso(clock);
  return db.batch([
    { sql: "UPDATE projects SET deleted_at = ?, published_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NULL", params: [now, now, id] },
    auditStmt(clock, actor, "project.delete", "project", id, { toTrash: true }),
  ]);
}
export function restoreProject(db: Db, clock: Clock, actor: Actor, id: string) {
  const now = iso(clock);
  // Restored projects come back UNPUBLISHED on purpose: re-publishing re-runs the safety checks.
  return db.batch([
    { sql: "UPDATE projects SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL", params: [now, id] },
    auditStmt(clock, actor, "project.restore", "project", id),
  ]);
}

export async function publishCheck(db: Db, id: string): Promise<PublishResult> {
  const r = await db.first<{ translations_ok: number; image_count: number; missing_variants: number }>("SELECT translations_ok, image_count, missing_variants FROM project_publishability WHERE project_id = ?", [id]);
  if (!r) return { ok: false, reasons: ["not_found"] };
  const reasons: string[] = [];
  if (!r.translations_ok) reasons.push("translations_incomplete");
  if (r.image_count === 0) reasons.push("no_images");
  if (r.missing_variants > 0) reasons.push("variants_not_verified");
  return reasons.length ? { ok: false, reasons } : { ok: true };
}
export async function publishProject(db: Db, clock: Clock, actor: Actor, id: string): Promise<PublishResult> {
  const check = await publishCheck(db, id);
  if (!check.ok) return check;
  const now = iso(clock);
  try {
    await db.batch([
      { sql: "UPDATE projects SET published_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", params: [now, now, id] },
      auditStmt(clock, actor, "project.publish", "project", id),
    ]);
  } catch (e) { return { ok: false, reasons: [(e as Error).message.includes("project_not_publishable") ? "database_guard" : "error"] }; }
  return { ok: true };
}
export function unpublishProject(db: Db, clock: Clock, actor: Actor, id: string) {
  return db.batch([{ sql: "UPDATE projects SET published_at = NULL, updated_at = ? WHERE id = ?", params: [iso(clock), id] }, auditStmt(clock, actor, "project.unpublish", "project", id)]);
}

/** Visitors only ever read this: the view re-checks translations and verified variants on every read. */
export async function listPublic(db: Db, opts: { locale: string; categorySlug?: string; limit?: number; cursor?: { publishedAt: string; id: string } }) {
  const requestedLimit = opts.limit ?? 24;
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 60) : 24;
  const where: string[] = ["t.locale = ?"]; const params: unknown[] = [opts.locale];
  if (opts.categorySlug) { where.push("c.slug = ?"); params.push(opts.categorySlug); }
  if (opts.cursor) { where.push("(p.published_at < ? OR (p.published_at = ? AND p.id < ?))"); params.push(opts.cursor.publishedAt, opts.cursor.publishedAt, opts.cursor.id); }
  return db.all<{ id: string; slug: string; title: string; description: string; category: string; published_at: string }>(
    `SELECT p.id, p.slug, t.title, t.description, c.slug AS category, p.published_at
       FROM public_projects p JOIN project_translations t ON t.project_id = p.id
       JOIN categories c ON c.id = p.category_id WHERE ${where.join(" AND ")}
      ORDER BY p.published_at DESC, p.id DESC LIMIT ?`, [...params, limit]);
}

/** After 30 days in the trash: remove PUBLIC variants only. Database rows and ORIGINALS are never deleted automatically. */
export async function purgeExpiredTrash(db: Db, clock: Clock, publicStore: ObjectStore) {
  const cutoff = new Date(clock.now().getTime() - TRASH_DAYS * 86400_000).toISOString();
  const due = await db.all<{ id: string }>("SELECT id FROM projects WHERE deleted_at IS NOT NULL AND purged_at IS NULL AND deleted_at < ?", [cutoff]);
  for (const { id } of due) {
    const keys = await db.all<{ key: string }>("SELECT v.key FROM image_variants v JOIN images i ON i.id = v.image_id WHERE i.project_id = ?", [id]);
    for (const k of keys) await publicStore.delete(k.key);
    await db.batch([
      { sql: "DELETE FROM image_variants WHERE image_id IN (SELECT id FROM images WHERE project_id = ?)", params: [id] },
      { sql: "UPDATE projects SET purged_at = ? WHERE id = ?", params: [iso(clock), id] },
      auditStmt(clock, "system", "project.purge", "project", id, { variantsRemoved: keys.length, originalsKept: true }),
    ]);
  }
  return due.map((d) => d.id);
}
