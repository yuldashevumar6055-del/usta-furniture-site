// Publishes works described in a JSON list (photos from one folder) to the admin API, with the same checks as the admin
// panel: SHA-256 of every original, GPS removed from originals (lossless), public WebP versions without metadata.
//
//   node --experimental-strip-types scripts/publish-photo-folder.ts --list "проекты/site-projects.json" --api https://usta-admin.<name>.workers.dev
//
// --list     JSON: { "projects": [{ slug, category, title: {uz, ru}, description: {uz, ru}, photos: ["file.jpg", ...] }] }.
//            Photos are read from the folder of the list. The first photo is the cover. Works are published in list order,
//            so the last one shows first on the site.
// --api      admin API address (the admin Worker in password mode).
// --dry-run  only checks the list and the photos; does not log in and changes nothing.
// The admin password is typed hidden in this terminal; it is sent only to --api and never stored.
// Safe to run again: published works are skipped, an unfinished draft with the same address is completed.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { sha256Hex } from "../apps/api/src/integrity/rules.ts";
import { jpegHasGps, stripJpegGps, MAX_SINGLE_UPLOAD_BYTES } from "../apps/api/src/uploads/validate.ts";

const WIDTHS = [480, 960, 1600];
const ROOT = join(import.meta.dirname, "..");
const require = createRequire(join(ROOT, "apps", "web", "package.json"));
type Sharp = { rotate(): Sharp; resize(o: { width: number; withoutEnlargement: boolean }): Sharp; webp(o: { quality: number }): Sharp; toBuffer(): Promise<Buffer> };
const sharp = require("sharp") as (input: Uint8Array) => Sharp;

interface Work { slug: string; category: string; featured?: boolean; title: Record<string, string>; description: Record<string, string>; photos: string[] }

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const LIST = arg("list") ?? join(ROOT, "проекты", "site-projects.json");
const API = arg("api")?.replace(/\/+$/, "");
const DRY = process.argv.includes("--dry-run");
if (!LIST || !existsSync(LIST)) { console.error("Give --list <file.json>"); process.exit(1); }
if (!DRY && !API) { console.error("Give --api <admin address>"); process.exit(1); }
const FOLDER = dirname(resolve(LIST));
const works = (JSON.parse(readFileSync(LIST, "utf8")) as { projects: Work[] }).projects;

// ---- check everything before touching the server ----
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const seen = new Set<string>();
let problems = 0;
for (const w of works) {
  const where = `${w.slug}:`;
  if (!SLUG.test(w.slug) || seen.has(w.slug)) { console.error(where, "bad or repeated address (slug)"); problems++; }
  seen.add(w.slug);
  for (const l of ["uz", "ru"]) {
    if (!w.title?.[l]?.trim() || !w.description?.[l]?.trim()) { console.error(where, `missing ${l} title or description`); problems++; }
  }
  if (!w.photos?.length) { console.error(where, "no photos"); problems++; }
  for (const f of w.photos ?? []) {
    const file = join(FOLDER, f);
    if (!existsSync(file)) { console.error(where, `missing photo ${f}`); problems++; continue; }
    if (statSync(file).size > MAX_SINGLE_UPLOAD_BYTES) { console.error(where, `${f} is larger than 25 MB`); problems++; }
    if (jpegHasGps(new Uint8Array(readFileSync(file))).xmpGps) { console.error(where, `${f} has GPS in XMP`); problems++; }
  }
}
const photoCount = works.reduce((n, w) => n + w.photos.length, 0);
console.log(`${works.length} works, ${photoCount} photos checked, ${problems} problems.`);
if (problems) process.exit(1);
if (DRY) process.exit(0);

// ---- log in ----
function askHidden(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) { console.error("Run this in a terminal window, so the password can be typed hidden."); process.exit(1); }
  return new Promise((done) => {
    process.stdout.write(prompt);
    const stdin = process.stdin; let value = "";
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") { stdin.setRawMode(false); stdin.pause(); stdin.off("data", onData); process.stdout.write("\n"); done(value); return; }
        if (ch === "\u0003") { process.stdout.write("\n"); process.exit(130); }
        if (ch === "\u007f" || ch === "\b") { if (value) { value = [...value].slice(0, -1).join(""); process.stdout.write("\b \b"); } continue; }
        value += ch; process.stdout.write("*");
      }
    };
    stdin.on("data", onData);
  });
}

const ORIGIN = new URL(API!).origin;
let cookie = "";
async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const isBytes = body instanceof Uint8Array;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(API + path, {
        method, redirect: "manual",
        headers: { origin: ORIGIN, "x-lang": "ru", ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { "content-type": isBytes ? "application/octet-stream" : "application/json" }), ...headers },
        body: body === undefined ? undefined : isBytes ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
      if (res.ok) return Object.assign(data, { _setCookie: res.headers.get("set-cookie") });
      const err = new Error(`${method} ${path} -> ${res.status} ${data.error ?? ""} ${data.message ?? ""}`.trim());
      if (res.status < 500 || attempt >= 3) throw err; // 5xx: try again after a pause
      console.log(`  ${err.message}; retrying`);
    } catch (e) {
      if (!(e instanceof TypeError) || attempt >= 3) throw e; // TypeError = network problem
      console.log(`  network error (${(e as Error).message}); retrying`);
    }
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
}

const password = await askHidden("Admin parol / Пароль админки: ");
const login = await call<{ _setCookie: string | null }>("POST", "/api/admin/login", { password });
const session = login._setCookie?.match(/usta_admin=[^;]+/)?.[0];
if (!session) { console.error("Login did not return a session."); process.exit(1); }
cookie = session;
console.log("Logged in.");

const cats = (await call<{ categories: { id: number; slug: string }[] }>("GET", "/api/public/categories")).categories;
const catId = new Map(cats.map((c) => [c.slug, c.id]));
for (const w of works) if (!catId.has(w.category)) { console.error(`${w.slug}: category ${w.category} does not exist`); process.exit(1); }

interface AdminRow { id: string; slug: string; publishedAt: string | null; deletedAt: string | null }
const existing = new Map<string, AdminRow>();
for (const status of ["all", "trash"]) {
  for (let offset: number | null = 0; offset !== null;) {
    const page: { projects: AdminRow[]; nextOffset: number | null } = await call("GET", `/api/admin/projects?status=${status}&limit=100&offset=${offset}`);
    page.projects.forEach((p) => existing.set(p.slug, p));
    offset = page.nextOffset;
  }
}

interface AdminImage { id: string; name: string; upload: string; variants: { width: number; status?: string }[] }
async function uploadPhoto(projectId: string, file: string, position: number) {
  let bytes: Uint8Array = new Uint8Array(readFileSync(join(FOLDER, file)));
  if (jpegHasGps(bytes).gpsFound) bytes = stripJpegGps(bytes).bytes; // lossless, location only
  const image = await call<{ id: string }>("POST", "/api/admin/images", { projectId, name: file, size: bytes.length, sha256: sha256Hex(bytes), kind: "single", position });
  await call("PUT", `/api/admin/images/${image.id}/original`, bytes);
  for (const width of WIDTHS) {
    // sharp drops all metadata unless asked to keep it; rotate() applies the phone's orientation first.
    const variant = new Uint8Array(await sharp(bytes).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
    await call("PUT", `/api/admin/images/${image.id}/variants/${width}`, variant, { "x-sha256": sha256Hex(variant) });
  }
}

let added = 0; let skipped = 0;
for (const [n, w] of works.entries()) {
  const label = `[${n + 1}/${works.length}] ${w.slug}`;
  const old = existing.get(w.slug);
  if (old?.deletedAt) { console.log(`${label}: in the admin trash, skipped`); skipped++; continue; }
  if (old?.publishedAt) { console.log(`${label}: already published, skipped`); skipped++; continue; }
  let id = old?.id;
  if (!id) {
    id = (await call<{ id: string }>("POST", "/api/admin/projects", {
      categoryId: catId.get(w.category), slug: w.slug, featured: Boolean(w.featured),
      translations: { uz: { title: w.title.uz, description: w.description.uz }, ru: { title: w.title.ru, description: w.description.ru } },
    })).id;
  } else {
    // An unfinished draft from an interrupted run: drop photos that did not finish, keep the complete ones.
    const { project } = await call<{ project: { images: AdminImage[] } }>("GET", `/api/admin/projects/${id}`);
    for (const img of project.images) {
      const complete = img.upload === "stored" && WIDTHS.every((wd) => img.variants.some((v) => v.width === wd));
      if (!complete) await call("DELETE", `/api/admin/images/${img.id}`);
    }
  }
  const { project } = await call<{ project: { images: AdminImage[] } }>("GET", `/api/admin/projects/${id}`);
  const have = new Set(project.images.map((i) => i.name));
  for (const [i, file] of w.photos.entries()) {
    if (have.has(file)) continue;
    process.stdout.write(`${label}: ${file} … `);
    await uploadPhoto(id, file, i);
    process.stdout.write("ok\n");
  }
  await call("POST", `/api/admin/projects/${id}/publish`);
  console.log(`${label}: published (${w.photos.length} photos)`);
  added++;
}
console.log(`Done: ${added} works published, ${skipped} skipped. The site shows them within about a minute.`);
