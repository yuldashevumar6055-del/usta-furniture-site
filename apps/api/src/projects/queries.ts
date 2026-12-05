// Read-only queries for the admin panel and the public catalog. No writes, no audit rows.
import type { Db } from "../ports.ts";
import { publishCheck } from "./service.ts";

export interface VariantOut { width: number; format: string; url: string }
export interface ImageOut { id: string; position: number; isCover: boolean; variants: VariantOut[] }

/** Public URL of a stored public variant. `base` is the API origin, or a separate media domain set via PUBLIC_MEDIA_BASE. */
export const mediaUrl = (base: string, key: string) => `${base.replace(/\/+$/, "")}/media/${key}`;

const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(",");

/** Verified variants of the cover image of each project (cover = is_cover, otherwise the first photo by position). */
async function coversFor(db: Db, projectIds: string[], base: string): Promise<Map<string, VariantOut[]>> {
  const out = new Map<string, VariantOut[]>();
  if (!projectIds.length) return out;
  const rows = await db.all<{ project_id: string; width: number; format: string; key: string }>(
    `SELECT i.project_id, v.width, v.format, v.key FROM images i
       JOIN image_variants v ON v.image_id = i.id AND v.status = 'verified'
      WHERE i.project_id IN (${placeholders(projectIds.length)})
        AND i.id = (SELECT i2.id FROM images i2 WHERE i2.project_id = i.project_id ORDER BY i2.is_cover DESC, i2.position, i2.created_at, i2.id LIMIT 1)
      ORDER BY v.width`, projectIds);
  for (const r of rows) {
    const list = out.get(r.project_id) ?? [];
    list.push({ width: r.width, format: r.format, url: mediaUrl(base, r.key) });
    out.set(r.project_id, list);
  }
  return out;
}

async function imagesFor(db: Db, projectId: string, base: string, onlyVerified: boolean) {
  const images = await db.all<{ id: string; position: number; is_cover: number; original_name: string; original_size: number; upload_kind: string; upload_status: string; integrity_status: string; backup_status: string; integrity_note: string | null }>(
    "SELECT id, position, is_cover, original_name, original_size, upload_kind, upload_status, integrity_status, backup_status, integrity_note FROM images WHERE project_id = ? ORDER BY is_cover DESC, position, created_at, id", [projectId]);
  const variants = await db.all<{ image_id: string; width: number; format: string; key: string; status: string }>(
    `SELECT v.image_id, v.width, v.format, v.key, v.status FROM image_variants v JOIN images i ON i.id = v.image_id WHERE i.project_id = ?${onlyVerified ? " AND v.status = 'verified'" : ""} ORDER BY v.width`, [projectId]);
  return images.map((i) => ({
    ...i,
    variants: variants.filter((v) => v.image_id === i.id).map((v) => ({ width: v.width, format: v.format, status: v.status, url: mediaUrl(base, v.key) })),
  }));
}

// ---------- Categories ----------
/** The categories of one workshop (default 1 = USTA). */
export async function listCategories(db: Db, workshopId = 1) {
  const cats = await db.all<{ id: number; slug: string; sort_order: number }>("SELECT id, slug, sort_order FROM categories WHERE workshop_id = ? ORDER BY sort_order, id", [workshopId]);
  const names = await db.all<{ category_id: number; locale: string; name: string }>("SELECT t.category_id, t.locale, t.name FROM category_translations t JOIN categories c ON c.id = t.category_id WHERE c.workshop_id = ?", [workshopId]);
  return cats.map((c) => ({ id: c.id, slug: c.slug, names: Object.fromEntries(names.filter((n) => n.category_id === c.id).map((n) => [n.locale, n.name])) }));
}

// ---------- Public ----------
export async function listPublicWithCovers(db: Db, base: string, rows: { id: string; slug: string; title: string; description: string; category: string; published_at: string; featured?: number }[]) {
  const covers = await coversFor(db, rows.map((r) => r.id), base);
  return rows.map((r) => ({ ...r, featured: r.featured === 1, cover: covers.get(r.id) ?? [] }));
}

/** One published project by slug, or null. Visibility is decided by the same public_projects view as the list. */
export async function getPublicProject(db: Db, opts: { locale: string; slug: string; base: string; workshopId?: number }) {
  const p = await db.first<{ id: string; slug: string; title: string; description: string; category: string; year: number | null; published_at: string }>(
    `SELECT p.id, p.slug, t.title, t.description, c.slug AS category, p.year, p.published_at
       FROM public_projects p JOIN project_translations t ON t.project_id = p.id AND t.locale = ?
       JOIN categories c ON c.id = p.category_id WHERE p.slug = ? AND p.workshop_id = ?`, [opts.locale, opts.slug, opts.workshopId ?? 1]);
  if (!p) return null;
  const images = (await imagesFor(db, p.id, opts.base, true)).map((i) => ({ id: i.id, isCover: i.is_cover === 1, variants: i.variants.map(({ width, format, url }) => ({ width, format, url })) }));
  return { ...p, images };
}

// ---------- Admin ----------
export type AdminStatus = "all" | "draft" | "published" | "trash";
const STATUS_WHERE: Record<AdminStatus, string> = {
  all: "p.deleted_at IS NULL",
  draft: "p.deleted_at IS NULL AND p.published_at IS NULL",
  published: "p.deleted_at IS NULL AND p.published_at IS NOT NULL",
  trash: "p.deleted_at IS NOT NULL",
};

/** Every project the admin can see, newest change first, with both titles, readiness and a small cover. */
export async function listAdminProjects(db: Db, opts: { status: AdminStatus; limit: number; offset: number; base: string; workshopId?: number }) {
  const workshopId = opts.workshopId ?? 1;
  const rows = await db.all<{ id: string; slug: string; category: string; category_id: number; is_featured: number; published_at: string | null; deleted_at: string | null; updated_at: string; title_uz: string | null; title_ru: string | null; ready: number; image_count: number; missing_variants: number; visible: number }>(
    `SELECT p.id, p.slug, c.slug AS category, p.category_id, p.is_featured, p.published_at, p.deleted_at, p.updated_at,
            tu.title AS title_uz, tr.title AS title_ru, pp.ready, pp.image_count, pp.missing_variants,
            CASE WHEN p.published_at IS NOT NULL AND p.deleted_at IS NULL AND pp.ready = 1 THEN 1 ELSE 0 END AS visible
       FROM projects p JOIN categories c ON c.id = p.category_id
       JOIN project_publishability pp ON pp.project_id = p.id
       LEFT JOIN project_translations tu ON tu.project_id = p.id AND tu.locale = 'uz'
       LEFT JOIN project_translations tr ON tr.project_id = p.id AND tr.locale = 'ru'
      WHERE ${STATUS_WHERE[opts.status]} AND p.workshop_id = ?
      ORDER BY p.updated_at DESC, p.id DESC LIMIT ? OFFSET ?`, [workshopId, opts.limit + 1, opts.offset]);
  const page = rows.slice(0, opts.limit);
  const covers = await coversFor(db, page.map((r) => r.id), opts.base);
  const counts = await db.first<{ drafts: number; published: number; trash: number }>(
    `SELECT SUM(CASE WHEN deleted_at IS NULL AND published_at IS NULL THEN 1 ELSE 0 END) AS drafts,
            SUM(CASE WHEN deleted_at IS NULL AND published_at IS NOT NULL THEN 1 ELSE 0 END) AS published,
            SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash FROM projects WHERE workshop_id = ?`, [workshopId]);
  return {
    projects: page.map((r) => ({
      id: r.id, slug: r.slug, category: r.category, categoryId: r.category_id, featured: r.is_featured === 1,
      titles: { uz: r.title_uz ?? "", ru: r.title_ru ?? "" }, publishedAt: r.published_at, deletedAt: r.deleted_at, updatedAt: r.updated_at,
      ready: r.ready === 1, visible: r.visible === 1, imageCount: r.image_count, missingVariants: r.missing_variants,
      cover: covers.get(r.id) ?? [],
    })),
    nextOffset: rows.length > opts.limit ? opts.offset + opts.limit : null,
    counts: { drafts: counts?.drafts ?? 0, published: counts?.published ?? 0, trash: counts?.trash ?? 0 },
  };
}

/** One project with everything the edit screen needs: texts, photos with all three statuses, and why it cannot be published yet. */
export async function getAdminProject(db: Db, id: string, base: string) {
  const p = await db.first<{ id: string; slug: string; category_id: number; year: number | null; is_featured: number; published_at: string | null; deleted_at: string | null; created_at: string; updated_at: string }>(
    "SELECT id, slug, category_id, year, is_featured, published_at, deleted_at, created_at, updated_at FROM projects WHERE id = ?", [id]);
  if (!p) return null;
  const translations = await db.all<{ locale: string; title: string; description: string }>("SELECT locale, title, description FROM project_translations WHERE project_id = ?", [id]);
  const images = (await imagesFor(db, id, base, false)).map((i) => ({
    id: i.id, position: i.position, isCover: i.is_cover === 1, name: i.original_name, size: i.original_size, kind: i.upload_kind,
    upload: i.upload_status, integrity: i.integrity_status, backup: i.backup_status, note: i.integrity_note, variants: i.variants,
  }));
  const check = await publishCheck(db, id);
  return {
    id: p.id, slug: p.slug, categoryId: p.category_id, year: p.year, featured: p.is_featured === 1,
    publishedAt: p.published_at, deletedAt: p.deleted_at, createdAt: p.created_at, updatedAt: p.updated_at,
    translations: Object.fromEntries(translations.map((t) => [t.locale, { title: t.title, description: t.description }])),
    images, publishable: check.ok, blockers: check.ok ? [] : check.reasons,
  };
}
