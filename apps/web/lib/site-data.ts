// Where the public site gets its projects from.
//  * SITE_API_URL set   -> the published works from the admin panel (apps/api public endpoints). Pages are re-checked
//                          every REVALIDATE_SECONDS, so a work published in /admin appears on the site within about a minute.
//  * SITE_API_URL unset -> the built-in works in lib/content.ts (the site keeps working exactly as before).
// If the API is configured but cannot be reached, the request fails instead of silently showing old built-in data
// (with incremental regeneration the visitor keeps seeing the last good page).
import { cache } from "react";
import { categories as builtInCategories, LOCALES, projects as builtInProjects, type Locale } from "./content";

export const REVALIDATE_SECONDS = 60;
/** Languages the admin panel stores works in. English and Arabic pages show these texts until translations exist there. */
const API_LOCALES = ["uz", "ru"] as const;

export interface SitePhoto {
  id: string;
  alt: Record<Locale, string>;
  /** Largest version. */
  src: string;
  /** Present for photos from the API: "url 480w, url 960w, url 1600w". The browser picks the right size itself. */
  srcSet?: string;
  width?: number;
  height?: number;
}
export interface SiteCategory { id: string; title: Record<Locale, string>; short: Record<Locale, string> }
export interface SiteProject {
  id: string; slug: string; category: string; featured: boolean;
  title: Record<Locale, string>; description: Record<Locale, string>;
  /** In lists only the cover; on the project page every photo in order. */
  photos: SitePhoto[];
}
export interface SiteData { source: "api" | "built-in"; projects: SiteProject[]; categories: SiteCategory[] }

export const apiBase = () => (process.env.SITE_API_URL?.trim() ?? "").replace(/\/+$/, "");

/** "?workshop=name" / "&workshop=name" for a workshop profile; "" for the main site (the API's default workshop). */
export const workshopQuery = (handle: string | undefined, first = false) =>
  handle ? `${first ? "?" : "&"}workshop=${encodeURIComponent(handle)}` : "";
/** Profile names as the API accepts them (3–30 of a-z, 0-9, "-"). Anything else is not looked up at all. */
export const isHandle = (value: string) => /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(value);

/** A profile's works are stored as "<handle>-<address>" (unique on the whole site); its pages show only "<address>". */
const shownSlug = (slug: string, handle?: string) => (handle && slug.startsWith(`${handle}-`) && slug.length > handle.length + 1 ? slug.slice(handle.length + 1) : slug);

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(apiBase() + path, { next: { revalidate: REVALIDATE_SECONDS } });
  if (!res.ok) throw new Error(`site API ${path} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

export interface ApiVariant { width: number; url: string }
interface ApiListItem { id: string; slug: string; title: string; description: string; category: string; published_at?: string; featured?: boolean; cover: ApiVariant[] }
interface ApiDetail { id: string; slug: string; title: string; description: string; category: string; images: { id: string; variants: ApiVariant[] }[] }
interface ApiCategory { id: number; slug: string; names: Record<string, string> }

export function photoFromVariants(id: string, variants: ApiVariant[], alt: Record<Locale, string>): SitePhoto | null {
  const sorted = [...variants].sort((a, b) => a.width - b.width);
  if (!sorted.length) return null;
  return { id, alt, src: sorted[sorted.length - 1].url, srcSet: sorted.map((v) => `${v.url} ${v.width}w`).join(", ") };
}
/** A text in every site language from the two the admin panel has; English and Arabic use the Russian text (or Uzbek). */
const both = (uz: string | undefined, ru: string | undefined): Record<Locale, string> => {
  const r = ru || uz || "";
  return { uz: uz || ru || "", ru: r, en: r, ar: r };
};
const numbered = (text: Record<Locale, string>, n: number) =>
  Object.fromEntries(LOCALES.map((l) => [l, `${text[l]} (${n})`])) as Record<Locale, string>;

function builtIn(): SiteData {
  return {
    source: "built-in",
    categories: builtInCategories.map((c) => ({ id: c.id, title: c.title, short: c.short })),
    projects: builtInProjects.map((p) => ({ id: p.id, slug: p.slug, category: p.category, featured: Boolean(p.featured), title: p.title, description: p.description, photos: p.photos })),
  };
}

/** The API returns at most this many works per request, so the site asks category by category. */
const API_LIST_LIMIT = 60;
const newestFirst = (a: ApiListItem, b: ApiListItem) =>
  (b.published_at ?? "").localeCompare(a.published_at ?? "") || b.id.localeCompare(a.id);

/** Published works of one language: one request per category (each category up to API_LIST_LIMIT), newest first. */
async function listAll(lang: (typeof API_LOCALES)[number], cats: ApiCategory[], handle?: string): Promise<ApiListItem[]> {
  const lists = await Promise.all(cats.map((c) =>
    getJson<{ projects: ApiListItem[] }>(`/api/public/projects?lang=${lang}&category=${c.slug}&limit=${API_LIST_LIMIT}${workshopQuery(handle)}`)));
  return lists.flatMap((l) => l.projects).sort(newestFirst);
}

/** All published works (newest first, as the API orders them) and the categories that have at least one work.
 * `handle`: a workshop profile (/w/name); without it the main site. Profiles exist only with the API. */
export const getSiteData = cache(async (handle?: string): Promise<SiteData> => {
  if (!apiBase()) return handle ? { source: "built-in", projects: [], categories: [] } : builtIn();
  const cats = await getJson<{ categories: ApiCategory[] }>(`/api/public/categories${workshopQuery(handle, true)}`);
  const [uz, ru] = await Promise.all(API_LOCALES.map((l) => listAll(l, cats.categories, handle)));
  const ruById = new Map(ru.map((p) => [p.id, p]));
  const projects: SiteProject[] = uz.map((p) => {
    const r = ruById.get(p.id);
    const title = both(p.title, r?.title);
    const cover = photoFromVariants(`${p.id}-cover`, p.cover, title);
    return { id: p.id, slug: shownSlug(p.slug, handle), category: p.category, featured: Boolean(p.featured), title, description: both(p.description, r?.description), photos: cover ? [cover] : [] };
  });
  // Names: the site's own wording where it has one, otherwise the names stored with the category.
  // A profile's categories are the workshop's own (it renames them itself), so only its stored names are used.
  const known = new Map(handle ? [] : builtInCategories.map((c) => [c.id as string, c]));
  const categories = cats.categories
    .filter((c) => projects.some((p) => p.category === c.slug))
    .map((c) => {
      const k = known.get(c.slug);
      const names = both(c.names.uz, c.names.ru);
      return { id: c.slug, title: k?.title ?? names, short: k?.short ?? names };
    });
  return { source: "api", projects, categories };
});

/** One work with all its photos, or null. */
export const getSiteProject = cache(async (slug: string, handle?: string): Promise<SiteProject | null> => {
  if (!apiBase()) return handle ? null : builtIn().projects.find((p) => p.slug === slug) ?? null;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  const load = (stored: string) => Promise.all(API_LOCALES.map(async (l) => {
    const res = await fetch(`${apiBase()}/api/public/projects/${stored}?lang=${l}${workshopQuery(handle)}`, { next: { revalidate: REVALIDATE_SECONDS } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`site API project ${stored} -> HTTP ${res.status}`);
    return ((await res.json()) as { project: ApiDetail }).project;
  }));
  // On a profile the address is shown without the workshop's prefix; older works may have none.
  let details = handle ? await load(`${handle}-${slug}`) : [null];
  if (!details[0]) details = await load(slug);
  const [uz, ru] = details;
  if (!uz) return null;
  const title = both(uz.title, ru?.title);
  const photos = uz.images
    .map((img, i) => photoFromVariants(img.id, img.variants, i === 0 ? title : numbered(title, i + 1)))
    .filter((p): p is SitePhoto => p !== null);
  const list = await getSiteData(handle);
  return { id: uz.id, slug: shownSlug(uz.slug, handle), category: uz.category, featured: list.projects.find((p) => p.id === uz.id)?.featured ?? false, title, description: both(uz.description, ru?.description), photos };
});

/** Photo for the full-screen hero: the cover of the first featured work (or of the first work). */
export function heroPhotoOf(data: SiteData): SitePhoto | null {
  const p = data.projects.find((x) => x.featured && x.photos.length) ?? data.projects.find((x) => x.photos.length);
  return p?.photos[0] ?? null;
}

export interface WorkshopCard { handle: string; name: string; works: number; location: string; cover: SitePhoto | null }
/** Every workshop with at least one published work, most recently active first (empty without the API). */
export const getWorkshopDirectory = cache(async (): Promise<WorkshopCard[]> => {
  if (!apiBase()) return [];
  const body = await getJson<{ workshops: { handle: string; name: string; works: number; location?: string; cover: ApiVariant[] }[] }>("/api/public/workshops");
  return body.workshops.map((w) => {
    const alt = Object.fromEntries(LOCALES.map((l) => [l, w.name])) as Record<Locale, string>;
    return { handle: w.handle, name: w.name, works: w.works, location: w.location ?? "", cover: photoFromVariants(`${w.handle}-cover`, w.cover, alt) };
  });
});
