// HTTP tests for the admin-panel and public-catalog endpoints added after the audit (2026-11-11).
// All data is fictional: synthetic bytes, invented names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp, runScheduled } from "../../apps/api/src/index.ts";
import type { Deps } from "../../apps/api/src/index.ts";
import { ADMIN, T_OK, fakeClock, jpeg, seedImage, webp } from "../support/fixtures.ts";
import { memoryStore } from "../support/memory-store.ts";
import { freshDb } from "../support/sqlite-db.ts";
import { brand } from "../../apps/web/lib/brand.ts";
import { sha256Hex } from "../../apps/api/src/integrity/rules.ts";
import { jpegHasGps, stripJpegGps } from "../../apps/api/src/uploads/validate.ts";
import { registerImage, uploadOriginalSingle } from "../../apps/api/src/uploads/images.ts";

const DEV = { ENVIRONMENT: "development", AUTH_MODE: "dev", DEV_ADMIN_TOKEN: "fictional-test-admin-token", DEV_ADMIN_EMAIL: ADMIN };
const ACCESS = { ENVIRONMENT: "production", AUTH_MODE: "access", ACCESS_TEAM_DOMAIN: "team.example.test", ACCESS_AUD: "fictional-aud", ADMIN_EMAILS: ADMIN };
const H = { "x-dev-token": DEV.DEV_ADMIN_TOKEN };
const B = "https://api.example.test";

function setup(over: Partial<Deps> = {}) {
  const { db, raw } = freshDb(); const clock = fakeClock();
  const originals = memoryStore("originals"); const publicStore = memoryStore("public"); const backup = memoryStore("backup");
  let n = 0;
  const deps: Deps = { db, originals, publicStore, clock, newId: () => `id-${++n}`, env: DEV, jwks: async () => [], requireNoGps: true, backup, ...over };
  return { api: createApp(deps), deps, db, raw, clock, originals, publicStore, backup };
}
const call = (api: ReturnType<typeof createApp>, method: string, path: string, body?: unknown, headers: Record<string, string> = H) =>
  api.fetch(new Request(B + path, { method, headers: body === undefined ? headers : { ...headers, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }));
const create = (api: ReturnType<typeof createApp>, id: string, extra: Record<string, unknown> = {}) =>
  call(api, "POST", "/api/admin/projects", { id, categoryId: 1, slug: `slug-${id}`, translations: T_OK, ...extra });
const auditCount = async (db: Deps["db"]) => (await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log"))!.n;

// ---------- Known bugs from HANDOFF section 9 ----------
test("bug #14 fixed: actions on a project that does not exist return 404 and write NO audit entry", async () => {
  const { api, db } = setup();
  const before = await auditCount(db);
  const results = await Promise.all([
    call(api, "PATCH", "/api/admin/projects/ghost", { featured: true }),
    call(api, "DELETE", "/api/admin/projects/ghost"),
    call(api, "POST", "/api/admin/projects/ghost/restore"),
    call(api, "POST", "/api/admin/projects/ghost/publish"),
    call(api, "POST", "/api/admin/projects/ghost/unpublish"),
    call(api, "GET", "/api/admin/projects/ghost"),
  ]);
  assert.deepEqual(results.map((r) => r.status), [404, 404, 404, 404, 404, 404]);
  assert.equal(await auditCount(db), before);
});
test("bug #8 fixed: a variant with a malformed checksum gets a clean 422 error, never HTTP 500", async () => {
  const { api } = setup();
  await create(api, "p1");
  const j = jpeg(); await call(api, "POST", "/api/admin/images", { id: "i1", projectId: "p1", name: "a.jpg", size: j.length, sha256: sha256Hex(j), kind: "single" });
  for (const sha of ["", "abc", "z".repeat(64)]) {
    const r = await api.fetch(new Request(`${B}/api/admin/images/i1/variants/480`, { method: "PUT", headers: { ...H, "x-sha256": sha }, body: webp() }));
    assert.equal(r.status, 422, `sha=${sha}`);
    assert.equal((await r.json()).error, "checksum_invalid");
  }
});

// ---------- Project create / update errors ----------
test("create: unknown category, duplicate slug and unknown language are client errors, not crashes", async () => {
  const { api, db } = setup();
  assert.equal((await create(api, "p1")).status, 201);
  const badCategory = await create(api, "p2", { categoryId: 99 });
  assert.equal(badCategory.status, 422); assert.equal((await badCategory.json()).error, "category_not_found");
  const dupSlug = await create(api, "p3", { slug: "slug-p1" });
  assert.equal(dupSlug.status, 409); assert.equal((await dupSlug.json()).error, "slug_taken");
  const badLocale = await create(api, "p4", { translations: { ...T_OK, xx: { title: "a", description: "b" } } });
  assert.equal(badLocale.status, 400);
  assert.equal((await db.all("SELECT id FROM projects")).length, 1);
});
test("update of a project in the trash is refused until it is restored", async () => {
  const { api } = setup();
  await create(api, "p1"); await call(api, "DELETE", "/api/admin/projects/p1");
  assert.equal((await call(api, "PATCH", "/api/admin/projects/p1", { featured: true })).status, 409);
  assert.equal((await call(api, "DELETE", "/api/admin/projects/p1")).status, 409, "deleting twice is reported, not silently repeated");
  assert.equal((await call(api, "POST", "/api/admin/projects/p1/restore")).status, 200);
  assert.equal((await call(api, "PATCH", "/api/admin/projects/p1", { featured: true })).status, 200);
});

// ---------- Admin reads ----------
test("admin can read who is logged in, the project list by status with counts, and one full project", async () => {
  const s = setup();
  assert.deepEqual(await (await call(s.api, "GET", "/api/admin/me")).json(), { email: ADMIN, role: "platform", workshop: { handle: "usta", name: "USTA" }, main: true, approved: true, login: "dev" });
  await create(s.api, "draft1"); await create(s.api, "pub1"); await create(s.api, "trash1");
  await seedImage(s.deps, "pub1", "img-pub1");
  assert.equal((await call(s.api, "POST", "/api/admin/projects/pub1/publish")).status, 200);
  await call(s.api, "DELETE", "/api/admin/projects/trash1");

  const all = await (await call(s.api, "GET", "/api/admin/projects")).json();
  assert.deepEqual(all.projects.map((p: { id: string }) => p.id).sort(), ["draft1", "pub1"], "trash is not in the default list");
  assert.deepEqual(all.counts, { drafts: 1, published: 1, trash: 1 });
  const pub = all.projects.find((p: { id: string }) => p.id === "pub1");
  assert.equal(pub.visible, true); assert.equal(pub.titles.ru, T_OK.ru.title); assert.equal(pub.cover.length, 3);
  assert.match(pub.cover[0].url, /^https:\/\/api\.example\.test\/media\/public\/img\/[a-f0-9]{64}-480\.webp$/);
  for (const [status, ids] of [["draft", ["draft1"]], ["published", ["pub1"]], ["trash", ["trash1"]]] as const)
    assert.deepEqual((await (await call(s.api, "GET", `/api/admin/projects?status=${status}`)).json()).projects.map((p: { id: string }) => p.id), ids, status);
  assert.equal((await call(s.api, "GET", "/api/admin/projects?status=bogus")).status, 400);
  assert.equal((await call(s.api, "GET", "/api/admin/projects?offset=-1")).status, 400);

  const page = await (await call(s.api, "GET", "/api/admin/projects?limit=1")).json();
  assert.equal(page.projects.length, 1); assert.equal(page.nextOffset, 1);

  const one = (await (await call(s.api, "GET", "/api/admin/projects/draft1")).json()).project;
  assert.deepEqual(one.translations, T_OK); assert.equal(one.publishable, false); assert.deepEqual(one.blockers, ["no_images"]);
  const full = (await (await call(s.api, "GET", "/api/admin/projects/pub1")).json()).project;
  assert.equal(full.images[0].upload, "stored"); assert.equal(full.images[0].integrity, "verified"); assert.equal(full.images[0].backup, "none");
});

// ---------- Photo management ----------
test("cover: exactly one cover per project; the public list then shows that photo", async () => {
  const s = setup();
  await create(s.api, "p1");
  await seedImage(s.deps, "p1", "a", { seed: 1 }); await seedImage(s.deps, "p1", "b", { seed: 2 });
  assert.equal((await call(s.api, "POST", "/api/admin/images/b/cover")).status, 200);
  assert.equal((await call(s.api, "POST", "/api/admin/images/a/cover")).status, 200);
  const covers = await s.db.all<{ id: string; is_cover: number }>("SELECT id, is_cover FROM images ORDER BY id");
  assert.deepEqual(covers.map((r) => ({ ...r })), [{ id: "a", is_cover: 1 }, { id: "b", is_cover: 0 }]);
  assert.equal((await call(s.api, "POST", "/api/admin/images/ghost/cover")).status, 404);
  await call(s.api, "POST", "/api/admin/projects/p1/publish");
  const aKey = (await s.db.first<{ key: string }>("SELECT key FROM image_variants WHERE image_id = 'a' AND width = 480"))!.key;
  const list = await (await call(s.api, "GET", "/api/public/projects", undefined, {})).json();
  assert.ok(list.projects[0].cover[0].url.endsWith(aKey));
});
test("public list says which works are marked for the home page (featured), as a boolean", async () => {
  const s = setup();
  await create(s.api, "p1", { featured: true }); await create(s.api, "p2");
  for (const id of ["p1", "p2"]) { await seedImage(s.deps, id, `${id}-img`, { seed: id === "p1" ? 1 : 2 }); await call(s.api, "POST", `/api/admin/projects/${id}/publish`); }
  const list = await (await call(s.api, "GET", "/api/public/projects?lang=uz", undefined, {})).json();
  const byId = Object.fromEntries(list.projects.map((p: { id: string; featured: unknown }) => [p.id, p.featured]));
  assert.deepEqual(byId, { p1: true, p2: false });
  assert.equal((await call(s.api, "PATCH", "/api/admin/projects/p2", { featured: true })).status, 200);
  const again = await (await call(s.api, "GET", "/api/public/projects?lang=uz", undefined, {})).json();
  assert.ok(again.projects.every((p: { featured: unknown }) => p.featured === true), "changing the tick in the admin changes the public flag");
});
test("new photos are appended; reorder must list every photo exactly once and is atomic", async () => {
  const s = setup();
  await create(s.api, "p1");
  for (const [id, seed] of [["a", 1], ["b", 2], ["c", 3]] as const) await seedImage(s.deps, "p1", id, { seed, variants: false });
  assert.deepEqual((await s.db.all<{ id: string }>("SELECT id FROM images ORDER BY position")).map((r) => r.id), ["a", "b", "c"]);
  for (const bad of [["a", "b"], ["a", "b", "b"], ["a", "b", "x"], ["a", "b", "c", "d"]])
    assert.equal((await call(s.api, "PUT", "/api/admin/projects/p1/image-order", { imageIds: bad })).status, 422, bad.join());
  assert.equal((await call(s.api, "PUT", "/api/admin/projects/p1/image-order", { imageIds: ["c", "a", "b"] })).status, 200);
  assert.deepEqual((await s.db.all<{ id: string }>("SELECT id FROM images ORDER BY position")).map((r) => r.id), ["c", "a", "b"]);
  assert.equal((await call(s.api, "PUT", "/api/admin/projects/ghost/image-order", { imageIds: [] })).status, 404);
});
test("deleting a photo removes its public files but keeps the private original; the last photo unpublishes", async () => {
  const s = setup();
  await create(s.api, "p1");
  await seedImage(s.deps, "p1", "a", { seed: 1 }); await seedImage(s.deps, "p1", "b", { seed: 2 });
  await call(s.api, "POST", "/api/admin/projects/p1/publish");
  const aKeys = (await s.db.all<{ key: string }>("SELECT key FROM image_variants WHERE image_id = 'a'")).map((r) => r.key);
  const aOriginal = (await s.db.first<{ original_key: string }>("SELECT original_key FROM images WHERE id = 'a'"))!.original_key;

  assert.equal((await call(s.api, "DELETE", "/api/admin/images/a")).status, 200);
  for (const k of aKeys) assert.equal(s.publicStore.objects.has(k), false, "public variant removed");
  assert.equal(s.originals.objects.has(aOriginal), true, "original kept");
  assert.notEqual((await s.db.first<{ published_at: string | null }>("SELECT published_at FROM projects WHERE id = 'p1'"))!.published_at, null, "still published: one photo left");
  const audit = await s.db.first<{ details: string }>("SELECT details FROM audit_log WHERE action = 'image.delete'");
  assert.match(audit!.details, new RegExp(aOriginal), "the audit log says where the kept original is");

  assert.equal((await call(s.api, "DELETE", "/api/admin/images/b")).status, 200);
  assert.equal((await s.db.first<{ published_at: string | null }>("SELECT published_at FROM projects WHERE id = 'p1'"))!.published_at, null, "last photo gone: unpublished");
  assert.equal((await call(s.api, "DELETE", "/api/admin/images/b")).status, 404);
});
test("photos cannot be added to a missing project or one in the trash", async () => {
  const s = setup();
  const j = jpeg();
  const reg = (projectId: string) => call(s.api, "POST", "/api/admin/images", { projectId, name: "a.jpg", size: j.length, sha256: sha256Hex(j), kind: "single" });
  assert.equal((await reg("ghost")).status, 404);
  await create(s.api, "p1"); await call(s.api, "DELETE", "/api/admin/projects/p1");
  assert.equal((await reg("p1")).status, 409);
});

// ---------- Public catalog ----------
test("public: categories, project list with covers, one project by slug with all photos, and photo files", async () => {
  const s = setup();
  const cats = (await (await call(s.api, "GET", "/api/public/categories", undefined, {})).json()).categories;
  assert.equal(cats.length, 9); assert.deepEqual(cats[0], { id: 1, slug: "kitchens", names: { uz: "Oshxonalar", ru: "Кухни" } });

  await create(s.api, "p1"); await create(s.api, "hidden");
  await seedImage(s.deps, "p1", "a", { seed: 1 }); await seedImage(s.deps, "p1", "b", { seed: 2 });
  await call(s.api, "POST", "/api/admin/projects/p1/publish");

  const list = await call(s.api, "GET", "/api/public/projects?lang=ru", undefined, {});
  assert.equal(list.headers.get("access-control-allow-origin"), "*", "public reads are open to the site on any domain");
  const body = await list.json();
  assert.deepEqual(body.projects.map((p: { slug: string }) => p.slug), ["slug-p1"]); assert.equal(body.projects[0].title, T_OK.ru.title);

  const detail = (await (await call(s.api, "GET", "/api/public/projects/slug-p1?lang=uz", undefined, {})).json()).project;
  assert.equal(detail.title, T_OK.uz.title); assert.equal(detail.images.length, 2); assert.equal(detail.images[0].variants.length, 3);
  assert.equal((await call(s.api, "GET", "/api/public/projects/slug-hidden", undefined, {})).status, 404, "unpublished stays hidden");
  assert.equal((await call(s.api, "GET", "/api/public/projects/slug-p1?lang=en", undefined, {})).status, 400);

  const url = new URL(detail.images[0].variants[0].url);
  const file = await s.api.fetch(new Request(url));
  assert.equal(file.status, 200); assert.equal(file.headers.get("content-type"), "image/webp");
  assert.match(file.headers.get("cache-control")!, /immutable/);
  assert.equal(sha256Hex(new Uint8Array(await file.arrayBuffer())), url.pathname.match(/([a-f0-9]{64})-/)![1]);
  for (const bad of ["/media/originals/p1/a/x", "/media/public/img/../../originals", "/media/public/img/" + "a".repeat(64) + "-480.webp"])
    assert.equal((await s.api.fetch(new Request(B + bad))).status, 404, bad);
});
test("PUBLIC_MEDIA_BASE moves photo links to a separate media domain", async () => {
  const s = setup({ publicMediaBase: "https://media.example.test/" });
  await create(s.api, "p1"); await seedImage(s.deps, "p1", "a"); await call(s.api, "POST", "/api/admin/projects/p1/publish");
  const list = await (await call(s.api, "GET", "/api/public/projects", undefined, {})).json();
  assert.match(list.projects[0].cover[0].url, /^https:\/\/media\.example\.test\/media\/public\/img\//);
});

// ---------- CSRF and CORS ----------
test("CSRF: with Access login, a state-changing admin request from a foreign or missing Origin is refused before anything else", async () => {
  const s = setup({ env: ACCESS, allowedOrigins: ["https://usta.example.test"] });
  for (const origin of [undefined, "https://evil.example.test", "null"]) {
    const headers: Record<string, string> = origin ? { origin } : {};
    const r = await call(s.api, "POST", "/api/admin/projects/p1/publish", undefined, headers);
    assert.equal(r.status, 403, `origin=${origin}`); assert.equal((await r.json()).error, "origin_denied");
  }
  const allowed = await call(s.api, "POST", "/api/admin/projects/p1/publish", undefined, { origin: "https://usta.example.test" });
  assert.equal(allowed.status, 401, "an allowed origin still needs a valid Access login");
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://usta.example.test");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  const sameOrigin = await call(s.api, "POST", "/api/admin/projects/p1/publish", undefined, { origin: B });
  assert.equal(sameOrigin.status, 401, "the API's own origin is always allowed");
  assert.equal((await call(s.api, "GET", "/api/admin/projects", undefined, {})).status, 401, "reads still need login");
});
test("CORS preflight is answered only for allowed origins", async () => {
  const s = setup({ allowedOrigins: ["https://usta.example.test"] });
  const ok = await s.api.fetch(new Request(`${B}/api/admin/projects`, { method: "OPTIONS", headers: { origin: "https://usta.example.test" } }));
  assert.equal(ok.status, 204); assert.match(ok.headers.get("access-control-allow-methods")!, /PATCH/);
  const bad = await s.api.fetch(new Request(`${B}/api/admin/projects`, { method: "OPTIONS", headers: { origin: "https://evil.example.test" } }));
  assert.equal(bad.status, 403); assert.equal(bad.headers.get("access-control-allow-origin"), null);
});

// ---------- Cron ----------
test("cron: integrity audits are queued weekly in small batches, not every 5 minutes", async () => {
  const s = setup();
  await create(s.api, "p1");
  for (let i = 0; i < 3; i++) await seedImage(s.deps, "p1", `i${i}`, { seed: i + 1, variants: false });
  const first = await runScheduled(s.deps);
  assert.equal(first.audits, 3);
  await s.db.run("UPDATE verification_jobs SET status = 'succeeded'");
  s.clock.advance(5 * 60_000);
  assert.equal((await runScheduled(s.deps)).audits, 0, "five minutes later: nothing new is queued");
  s.clock.advance(7 * 86400_000);
  assert.equal((await runScheduled(s.deps)).audits, 3, "a week later: the weekly audit runs again");
});
test("cron: one weekly database export into the BACKUP bucket, recorded in backup_runs", async () => {
  const s = setup();
  await create(s.api, "p1");
  assert.equal((await runScheduled(s.deps)).dbExported, true);
  assert.equal((await runScheduled(s.deps)).dbExported, false, "not again within the week");
  const keys = [...s.backup.objects.keys()].filter((k) => k.startsWith("backups/db/"));
  assert.equal(keys.length, 1);
  const run = await s.db.first<{ status: string; kind: string }>("SELECT status, kind FROM backup_runs");
  assert.deepEqual({ ...run }, { status: "succeeded", kind: "database" });
  const exported = JSON.parse(new TextDecoder().decode(s.backup.objects.get(keys[0])!.bytes));
  assert.equal(exported.counts.projects, 1);
});
test("manual backup download returns the whole database as an attachment and is audited", async () => {
  const s = setup();
  await create(s.api, "p1");
  const r = await call(s.api, "GET", "/api/admin/backup/export");
  assert.equal(r.status, 200); assert.match(r.headers.get("content-disposition")!, new RegExp(`attachment; filename="${brand.id}-backup-[0-9]{4}-[0-9]{2}-[0-9]{2}[.]json"`));
  assert.equal(r.headers.get("cache-control"), "no-store");
  const text = await r.text(); assert.equal(sha256Hex(new TextEncoder().encode(text)), r.headers.get("x-backup-sha256"));
  assert.equal(JSON.parse(text).counts.projects, 1);
  assert.ok(await s.db.first("SELECT 1 FROM audit_log WHERE action = 'backup.manual_export'"));
  assert.equal((await call(s.api, "GET", "/api/admin/backup/export", undefined, {})).status, 401);
});

// ---------- Memory and GPS ----------
test("the upload GPS check reads the photo without copying it and agrees with the stripping parser", () => {
  for (const exif of ["none", "gps", "nogps"] as const) {
    const b = jpeg({ exif });
    const before = Buffer.from(b).toString("hex");
    assert.equal(jpegHasGps(b).gpsFound, stripJpegGps(b).gpsFound, exif);
    assert.equal(Buffer.from(b).toString("hex"), before, "input is never modified");
  }
});
test("a JPEG original with GPS in XMP (not only EXIF) is also refused when GPS must be removed", async () => {
  const { db, clock, originals } = setup();
  await db.batch([{ sql: "INSERT INTO projects (id, category_id, slug, created_at, updated_at) VALUES ('p1', 1, 'p1', 't', 't')" }]);
  const xmp = Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description exif:GPSLatitude=\"41,18N\"/></x:xmpmeta>", "latin1");
  const base = jpeg();
  const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, (xmp.length + 2) >> 8, (xmp.length + 2) & 255, ...xmp, ...base.slice(2)]);
  await registerImage(db, clock, ADMIN, { id: "x1", projectId: "p1", name: "x.jpg", size: bytes.length, sha256: sha256Hex(bytes), kind: "single" });
  const r = await uploadOriginalSingle({ db, clock, originals, actor: ADMIN, imageId: "x1", bytes, requireNoGps: true });
  assert.deepEqual(r, { ok: false, reason: "gps_present" });
});
