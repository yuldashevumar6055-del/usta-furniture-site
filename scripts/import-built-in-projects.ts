// One-time move of the built-in works (apps/web/lib/content.ts) into the admin database, through the same HTTP API the
// admin panel uses (same checks: SHA-256, no GPS in originals, no metadata in public versions).
//
//   ADMIN_DEV_TOKEN=<token printed by npm run admin:api> npm run admin:import -- --originals "C:\path\to\phone photos"
//
// --api        API address (default http://localhost:8787, the local server from `npm run admin:api`)
// --originals  folder with the phone originals named like the photos (38866.jpg …). Without it the public WebP copy
//              in apps/web/public/images/projects is stored as the "original".
// Safe to run again: a work whose web address (slug) already exists — also in the trash — is skipped.
// Login: ADMIN_DEV_TOKEN for the local server, or ADMIN_ACCESS_TOKEN for the Cloudflare admin Worker
// (the token printed by `cloudflared access token -app=<admin address>` after `cloudflared access login`).
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { projects } from "../apps/web/lib/content.ts";
import { sha256Hex } from "../apps/api/src/integrity/rules.ts";
import { jpegHasGps, stripJpegGps } from "../apps/api/src/uploads/validate.ts";

const WIDTHS = [480, 960, 1600];
const ROOT = join(import.meta.dirname, "..");
const require = createRequire(join(ROOT, "apps", "web", "package.json"));
const sharp = require("sharp") as (input: Uint8Array) => {
  rotate(): ReturnType<typeof sharp>; resize(o: { width: number; withoutEnlargement: boolean }): ReturnType<typeof sharp>;
  webp(o: { quality: number }): ReturnType<typeof sharp>; toBuffer(): Promise<Buffer>;
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const API = (arg("api") ?? "http://localhost:8787").replace(/\/+$/, "");
const ORIGINALS = arg("originals");
const TOKEN = process.env.ADMIN_DEV_TOKEN;
const ACCESS_TOKEN = process.env.ADMIN_ACCESS_TOKEN?.trim();
if (!TOKEN && !ACCESS_TOKEN) { console.error("Set ADMIN_DEV_TOKEN (local server) or ADMIN_ACCESS_TOKEN (Cloudflare, from cloudflared)."); process.exit(1); }
// Cloudflare Access reads its login from the cf-access-token header. The admin API also requires an allowed Origin on
// every change (protection against other sites); the API's own address is always allowed.
const AUTH: Record<string, string> = ACCESS_TOKEN ? { "cf-access-token": ACCESS_TOKEN, origin: new URL(API).origin } : { "x-dev-token": TOKEN! };
if (ORIGINALS && !existsSync(ORIGINALS)) { console.error(`Folder not found: ${ORIGINALS}`); process.exit(1); }

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const isBytes = body instanceof Uint8Array;
  const res = await fetch(API + path, {
    method,
    redirect: "manual", // a redirect means "not logged in" (Access login page), never follow it with the photos
    headers: { ...AUTH, "x-lang": "ru", ...(body === undefined ? {} : { "content-type": isBytes ? "application/octet-stream" : "application/json" }), ...headers },
    body: body === undefined ? undefined : isBytes ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${data.error ?? ""} ${data.message ?? ""}`.trim());
  return data;
}

function originalBytes(photoId: string): { bytes: Uint8Array; from: string } {
  const phone = ORIGINALS ? join(ORIGINALS, `${photoId}.jpg`) : "";
  if (phone && existsSync(phone)) {
    let bytes: Uint8Array = new Uint8Array(readFileSync(phone));
    const gps = jpegHasGps(bytes);
    if (gps.xmpGps) throw new Error(`${photoId}.jpg has GPS in XMP; remove it before importing`);
    if (gps.gpsFound) bytes = stripJpegGps(bytes).bytes; // lossless
    return { bytes, from: "phone original" };
  }
  return { bytes: new Uint8Array(readFileSync(join(ROOT, "apps", "web", "public", "images", "projects", `${photoId}.webp`))), from: "public copy" };
}

const cats = (await call<{ categories: { id: number; slug: string }[] }>("GET", "/api/public/categories")).categories;
const catId = new Map(cats.map((c) => [c.slug, c.id]));
const taken = new Set<string>();
for (const status of ["all", "trash"]) {
  const list = await call<{ projects: { slug: string }[] }>("GET", `/api/admin/projects?status=${status}&limit=100`);
  list.projects.forEach((p) => taken.add(p.slug));
}

let created = 0; let skipped = 0; let photos = 0;
// Oldest first, so the first work in content.ts ends up newest (the site lists newest first, keeping today's order).
for (const p of [...projects].reverse()) {
  if (taken.has(p.slug)) { console.log(`skip  ${p.slug} (already in the admin)`); skipped++; continue; }
  const categoryId = catId.get(p.category);
  if (!categoryId) throw new Error(`category ${p.category} is not in the database (run the migrations)`);
  const { id } = await call<{ id: string }>("POST", "/api/admin/projects", {
    categoryId, slug: p.slug, featured: Boolean(p.featured),
    translations: { uz: { title: p.title.uz, description: p.description.uz }, ru: { title: p.title.ru, description: p.description.ru } },
  });
  for (const photo of p.photos) {
    const { bytes, from } = originalBytes(photo.id);
    const image = await call<{ id: string }>("POST", "/api/admin/images", { projectId: id, name: `${photo.id}.${from === "public copy" ? "webp" : "jpg"}`, size: bytes.length, sha256: sha256Hex(bytes), kind: "single" });
    await call("PUT", `/api/admin/images/${image.id}/original`, bytes);
    for (const width of WIDTHS) {
      // sharp drops all metadata unless asked to keep it; rotate() applies the phone's orientation first.
      const variant = new Uint8Array(await sharp(bytes).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
      await call("PUT", `/api/admin/images/${image.id}/variants/${width}`, variant, { "x-sha256": sha256Hex(variant) });
    }
    photos++;
  }
  await call("POST", `/api/admin/projects/${id}/publish`);
  console.log(`added ${p.slug} (${p.photos.length} photos)`);
  created++;
}
console.log(`Done: ${created} works added (${photos} photos), ${skipped} skipped.`);
