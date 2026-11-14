// Bulk import of new works from a folder (for example phone photos copied to the computer).
//
//   ADMIN_DEV_TOKEN=<token printed by npm run admin:api> npm run admin:import-folder -- --folder ./import [--auto-text] [--dry-run]
//
// Folder layout: one folder per category, one sub-folder per work (the sub-folder name becomes the web address):
//
//   import/
//     living/                     <- category: kitchens storage bedrooms living bathrooms workspaces hallways doors stairs
//       white-living-room/        <- one work
//         1.jpg 2.jpg 3.jpg       <- its photos (jpg, jpeg, png, webp), shown in file-name order
//         info.txt                <- optional texts, see below
//
// info.txt (any of these lines, in any order; lines starting with # are ignored):
//   title.ru: Белая гостиная
//   title.uz: Oq mehmonxona
//   description.ru: Стена с панелями и шкаф.
//   description.uz: Panelli devor va shkaf.
//   featured: yes
//
// A work can only be published when both languages have a title AND a description. Without info.txt (or with missing
// lines) the work is saved as a DRAFT with a title made from the folder name and "—" as the description; finish the texts in the admin panel.
// --auto-text instead fills the missing description with a short standard sentence and publishes right away.
// --dry-run only prints what would be added.
//
// Safe to run again: a work whose web address (slug) already exists (also in the trash) is skipped, so move only NEW
// works into the folder, or keep the same folder names as before.
// Same checks as the admin panel: SHA-256, GPS removed from originals, no metadata in the public WebP versions.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { sha256Hex } from "../apps/api/src/integrity/rules.ts";
import { jpegHasGps, stripJpegGps, MAX_SINGLE_UPLOAD_BYTES } from "../apps/api/src/uploads/validate.ts";

const WIDTHS = [480, 960, 1600];
const ROOT = join(import.meta.dirname, "..");
const require = createRequire(join(ROOT, "apps", "web", "package.json"));
const sharp = require("sharp") as (input: Uint8Array) => {
  rotate(): ReturnType<typeof sharp>; resize(o: { width: number; withoutEnlargement: boolean }): ReturnType<typeof sharp>;
  webp(o: { quality: number }): ReturnType<typeof sharp>; toBuffer(): Promise<Buffer>;
};

const flag = (name: string) => process.argv.includes(`--${name}`);
function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const API = (arg("api") ?? "http://localhost:8787").replace(/\/+$/, "");
const FOLDER = arg("folder");
const AUTO_TEXT = flag("auto-text");
const DRY = flag("dry-run");
const TOKEN = process.env.ADMIN_DEV_TOKEN;
if (!FOLDER || !existsSync(FOLDER)) { console.error("Give an existing folder: --folder ./import"); process.exit(1); }
if (!TOKEN && !DRY) { console.error("Set ADMIN_DEV_TOKEN to the token printed by `npm run admin:api`."); process.exit(1); }

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const isBytes = body instanceof Uint8Array;
  const res = await fetch(API + path, {
    method,
    headers: { "x-dev-token": TOKEN ?? "", "x-lang": "ru", ...(body === undefined ? {} : { "content-type": isBytes ? "application/octet-stream" : "application/json" }), ...headers },
    body: body === undefined ? undefined : isBytes ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${data.error ?? ""} ${data.message ?? ""}`.trim());
  return data;
}

const dirs = (p: string) => readdirSync(p).filter((n) => statSync(join(p, n)).isDirectory()).sort();
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const titleFromFolder = (s: string) => { const t = s.replace(/[-_]+/g, " ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

type Info = { title: { uz?: string; ru?: string }; description: { uz?: string; ru?: string }; featured: boolean };
function readInfo(dir: string): Info {
  const info: Info = { title: {}, description: {}, featured: false };
  const file = join(dir, "info.txt");
  if (!existsSync(file)) return info;
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(title|description|featured)(?:\.(uz|ru))?\s*:\s*(.+?)\s*$/i.exec(raw);
    if (!m || raw.trim().startsWith("#")) continue;
    const key = m[1].toLowerCase();
    if (key === "featured") info.featured = /^(yes|true|1|да|ha)$/i.test(m[3]);
    else if (m[2]) (info[key as "title" | "description"] as Record<string, string>)[m[2].toLowerCase()] = m[3];
  }
  return info;
}

function photoBytes(file: string): Uint8Array {
  let bytes: Uint8Array = new Uint8Array(readFileSync(file));
  if (/\.jpe?g$/i.test(file)) {
    const gps = jpegHasGps(bytes);
    if (gps.xmpGps) throw new Error(`${file}: GPS in XMP; remove it before importing`);
    if (gps.gpsFound) bytes = stripJpegGps(bytes).bytes; // lossless
  }
  return bytes;
}

const cats = DRY ? [] : (await call<{ categories: { id: number; slug: string }[] }>("GET", "/api/public/categories")).categories;
const catId = new Map(cats.map((c) => [c.slug, c.id]));
const taken = new Set<string>();
if (!DRY) {
  for (const status of ["all", "trash"]) {
    const list = await call<{ projects: { slug: string }[] }>("GET", `/api/admin/projects?status=${status}&limit=100`);
    list.projects.forEach((p) => taken.add(p.slug));
  }
}

let created = 0, skipped = 0, drafts = 0, failed = 0, photos = 0;
for (const category of dirs(FOLDER!)) {
  if (!DRY && !catId.has(category)) { console.error(`FAIL  folder "${category}" is not a category (${[...catId.keys()].join(", ")})`); failed++; continue; }
  for (const work of dirs(join(FOLDER!, category))) {
    const dir = join(FOLDER!, category, work);
    const slug = slugify(work);
    const files = readdirSync(dir).filter((n) => /\.(jpe?g|png|webp)$/i.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (!slug || files.length === 0) { console.error(`FAIL  ${category}/${work}: no photos or unusable folder name`); failed++; continue; }
    if (taken.has(slug)) { console.log(`skip  ${slug} (already exists)`); skipped++; continue; }
    const info = readInfo(dir);
    const fallback = titleFromFolder(work);
    const title = { uz: info.title.uz ?? info.title.ru ?? fallback, ru: info.title.ru ?? info.title.uz ?? fallback };
    const description = {
      uz: info.description.uz ?? (AUTO_TEXT ? `${title.uz} — Usta ustaxonasi ishi.` : ""),
      ru: info.description.ru ?? (AUTO_TEXT ? `${title.ru} — работа мастерской Usta.` : ""),
    };
    const complete = Boolean(description.uz && description.ru);
    if (DRY) { console.log(`would add ${category}/${slug}: ${files.length} photos, ${complete ? "publish" : "draft"}`); continue; }
    try {
      const { id } = await call<{ id: string }>("POST", "/api/admin/projects", {
        categoryId: catId.get(category), slug, featured: info.featured,
        // The API refuses an empty description, so a draft gets a "—" placeholder (it is NOT published).
        translations: { uz: { title: title.uz, description: description.uz || "—" }, ru: { title: title.ru, description: description.ru || "—" } },
      });
      for (const name of files) {
        const file = join(dir, name);
        if (statSync(file).size > MAX_SINGLE_UPLOAD_BYTES) throw new Error(`${name} is larger than 25 MB`);
        const bytes = photoBytes(file);
        const image = await call<{ id: string }>("POST", "/api/admin/images", { projectId: id, name, size: bytes.length, sha256: sha256Hex(bytes), kind: "single" });
        await call("PUT", `/api/admin/images/${image.id}/original`, bytes);
        for (const width of WIDTHS) {
          const variant = new Uint8Array(await sharp(bytes).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
          await call("PUT", `/api/admin/images/${image.id}/variants/${width}`, variant, { "x-sha256": sha256Hex(variant) });
        }
        photos++;
      }
      if (complete) { await call("POST", `/api/admin/projects/${id}/publish`); created++; console.log(`added ${slug} (${files.length} photos, published)`); }
      else { drafts++; console.log(`draft ${slug} (${files.length} photos) — add texts in the admin panel to publish`); }
    } catch (e) {
      failed++; console.error(`FAIL  ${category}/${work}: ${(e as Error).message} — run again to retry (existing works are skipped)`);
    }
  }
}
if (!DRY) console.log(`Done: ${created} published, ${drafts} drafts, ${skipped} skipped, ${failed} failed (${photos} photos).`);
