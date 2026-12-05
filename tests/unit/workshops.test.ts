// Platform: workshops register themselves, each sees and changes only its own data, the developer manages them all.
// Every name, phone and password here is fictional.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../apps/api/src/index.ts";
import type { Deps } from "../../apps/api/src/index.ts";
import { hashPassword } from "../../apps/api/src/auth/password.ts";
import { handleFromName, handleProblem } from "../../apps/api/src/workshops/workshops.ts";
import { T_OK, fakeClock, seedImage } from "../support/fixtures.ts";
import { memoryStore } from "../support/memory-store.ts";
import { freshDb } from "../support/sqlite-db.ts";

const ADMIN_PASSWORD = "fictional-admin-password";
const HASH = await hashPassword(ADMIN_PASSWORD, 1000);
const B = "https://admin.example.test";
const OWNER = { handle: "art-mebel", name: "Art Mebel", phone: "+998 00 000 00 01", password: "fictional-owner-pass" };
const OTHER = { handle: "yogoch-uy", name: "Yogʻoch uy", phone: "+998 00 000 00 02", password: "fictional-other-pass" };

function setup() {
  const { db } = freshDb(); const clock = fakeClock();
  const originals = memoryStore("o"); const publicStore = memoryStore("p");
  const env = { ENVIRONMENT: "production", AUTH_MODE: "password", ADMIN_PASSWORD_HASH: HASH };
  const deps: Deps = { db, originals, publicStore, clock, newId: () => crypto.randomUUID(), env, jwks: async () => [], requireNoGps: true };
  const api = createApp(deps);
  let ip = 0;
  const call = async (method: string, path: string, opts: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { origin: B, "cf-connecting-ip": `198.51.100.${++ip % 250}`, ...opts.headers };
    if (opts.cookie) headers.cookie = opts.cookie;
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    const res = await api.fetch(new Request(B + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }));
    return { status: res.status, body: (await res.json().catch(() => ({}))) as any, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0], headers: res.headers };
  };
  const developer = async () => (await call("POST", "/api/admin/login", { body: { password: ADMIN_PASSWORD } })).cookie;
  /** A new workshop; `approve` (default): the developer lets its page be shown, as after checking it. */
  const register = async (r = OWNER, approve = true) => {
    const res = await call("POST", "/api/admin/register", { body: r });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    if (approve) assert.equal((await call("POST", `/api/admin/platform/workshops/${r.handle}/approve`, { cookie: await developer(), body: {} })).status, 200);
    return res.cookie;
  };
  return { db, clock, originals, publicStore, call, register, developer };
}
/** A work with one photo, published, owned by whoever `cookie` belongs to. */
async function publishedWork(s: ReturnType<typeof setup>, cookie: string, id: string) {
  const cats = (await s.call("GET", "/api/admin/categories", { cookie })).body.categories;
  const created = await s.call("POST", "/api/admin/projects", { cookie, body: { id, categoryId: cats[0].id, slug: `slug-${id}`, translations: T_OK } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  await seedImage(s, id, `img-${id}`, { seed: id.length });
  assert.equal((await s.call("POST", `/api/admin/projects/${id}/publish`, { cookie })).status, 200);
}

test("handle: from the name, with Cyrillic transliterated; reserved and malformed handles are refused", () => {
  assert.equal(handleFromName("Art Mebel"), "art-mebel");
  assert.equal(handleFromName("Мебель Хаус"), "mebel-xaus");
  assert.equal(handleFromName("Yogʻoch uy!"), "yogoch-uy");
  for (const bad of ["ab", "-abc", "abc-", "a--b", "Abc", "a b c", "x".repeat(31)]) assert.equal(handleProblem(bad), "handle_invalid", bad);
  for (const word of ["admin", "api", "w", "join"]) assert.equal(handleProblem(word), word === "w" ? "handle_invalid" : "handle_reserved", word);
  assert.equal(handleProblem("art-mebel"), null);
});

test("migration: everything that existed belongs to USTA (workshop 1), including the saved settings", () => {
  const { raw } = freshDb();
  const w = raw.prepare("SELECT id, handle, status FROM workshops").all() as { id: number; handle: string; status: string }[];
  assert.deepEqual(w.map((r) => ({ ...r })), [{ id: 1, handle: "usta", status: "active" }]);
  const cats = raw.prepare("SELECT DISTINCT workshop_id FROM categories").all() as { workshop_id: number }[];
  assert.deepEqual(cats.map((c) => c.workshop_id), [1]);
});

test("register: a workshop, its login, starter categories, the name and phone on the site; then logged in", async () => {
  const s = setup();
  const cookie = await s.register();
  assert.match(cookie, /^usta_account=a1\./);
  const me = await s.call("GET", "/api/admin/me", { cookie });
  assert.equal(me.status, 200);
  assert.deepEqual({ role: me.body.role, workshop: me.body.workshop, main: me.body.main }, { role: "workshop", workshop: { handle: "art-mebel", name: "Art Mebel" }, main: false });
  const cats = (await s.call("GET", "/api/admin/categories", { cookie })).body.categories;
  assert.equal(cats.length, 6);
  assert.ok(cats.every((c: any) => c.slug.startsWith("art-mebel-") && c.names.uz && c.names.ru));
  const site = await s.call("GET", "/api/public/site?workshop=art-mebel");
  assert.deepEqual(site.body, { settings: { logo: "Art Mebel", contacts: { phone: "+998 00 000 00 01" } }, workshop: { handle: "art-mebel", name: "Art Mebel" } });
  const row = await s.db.first<{ password_hash: string }>("SELECT password_hash FROM accounts");
  assert.doesNotMatch(row!.password_hash, /fictional-owner-pass/, "only the hash is stored");
});

test("register: taken, reserved and wrong values are refused with every reason; nothing is half-created", async () => {
  const s = setup();
  await s.register();
  const taken = await s.call("POST", "/api/admin/register", { body: { ...OTHER, handle: "art-mebel" } });
  assert.equal(taken.status, 409); assert.equal(taken.body.error, "handle_taken"); assert.ok(taken.body.message);
  assert.equal((await s.call("POST", "/api/admin/register", { body: { ...OTHER, handle: "usta" } })).body.error, "handle_taken");
  const bad = await s.call("POST", "/api/admin/register", { body: { handle: "admin", name: "", phone: "12", password: "short" } });
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.body.reasons.map((r: any) => r.error), ["handle_reserved", "name_invalid", "phone_invalid", "password_short"]);
  assert.equal((await s.db.first<{ n: number }>("SELECT COUNT(*) AS n FROM workshops"))!.n, 2);
  assert.equal((await s.call("POST", "/api/admin/register", { body: { ...OTHER, extra: 1 } })).status, 400);
});

test("register: at most 3 new workshops per address in 10 minutes", async () => {
  const s = setup();
  const fixed = { "cf-connecting-ip": "203.0.113.9" };
  for (let i = 0; i < 3; i++) {
    const r = await s.call("POST", "/api/admin/register", { body: { ...OTHER, handle: `shop-${i}` }, headers: fixed });
    assert.equal(r.status, 201);
  }
  assert.equal((await s.call("POST", "/api/admin/register", { body: { ...OTHER, handle: "shop-9" }, headers: fixed })).status, 429);
});

test("isolation: a workshop never sees or changes USTA's works, photos, categories or settings", async () => {
  const s = setup();
  const dev = await s.developer();
  await publishedWork(s, dev, "usta-work"); // the developer works as USTA
  const cookie = await s.register();
  // Lists are empty for the newcomer.
  assert.deepEqual((await s.call("GET", "/api/admin/projects?status=all", { cookie })).body.projects, []);
  // Every way to reach USTA's work or photo answers "not found", and nothing changes.
  for (const [method, path, body] of [
    ["GET", "/api/admin/projects/usta-work"], ["PATCH", "/api/admin/projects/usta-work", { featured: true }], ["DELETE", "/api/admin/projects/usta-work"],
    ["POST", "/api/admin/projects/usta-work/unpublish"], ["PUT", "/api/admin/projects/usta-work/image-order", { imageIds: ["img-usta-work"] }],
    ["GET", "/api/admin/images/img-usta-work"], ["DELETE", "/api/admin/images/img-usta-work"], ["POST", "/api/admin/images/img-usta-work/cover"],
    ["POST", "/api/admin/images", { projectId: "usta-work", name: "x.jpg", size: 10, sha256: "a".repeat(64), kind: "single" }],
  ] as [string, string, unknown?][]) {
    const r = await s.call(method, path, { cookie, body });
    assert.equal(r.status, 404, `${method} ${path}`);
  }
  assert.ok((await s.db.first("SELECT 1 FROM public_projects WHERE id = 'usta-work'")), "USTA's work is still on the site");
  // USTA's categories cannot be used or renamed.
  const ustaCategory = 1;
  const r = await s.call("POST", "/api/admin/projects", { cookie, body: { categoryId: ustaCategory, slug: "mine", translations: T_OK } });
  assert.equal(r.body.error, "category_not_found");
  assert.equal((await s.call("PATCH", `/api/admin/categories/${ustaCategory}`, { cookie, body: { names: { uz: "X" } } })).status, 404);
  assert.equal((await s.call("DELETE", `/api/admin/categories/${ustaCategory}`, { cookie })).status, 404);
  // Settings are separate.
  await s.call("PUT", "/api/admin/site", { cookie, body: { settings: { logo: "ART" } } });
  assert.deepEqual((await s.call("GET", "/api/public/site")).body.settings, {});
  assert.equal((await s.call("GET", "/api/public/site?workshop=art-mebel")).body.settings.logo, "ART");
});

test("isolation: two workshops, each with its own published work, see only their own", async () => {
  const s = setup();
  const a = await s.register(OWNER);
  const b = await s.register(OTHER);
  await publishedWork(s, a, "work-a");
  await publishedWork(s, b, "work-b");
  const ids = async (cookie: string) => (await s.call("GET", "/api/admin/projects?status=all", { cookie })).body.projects.map((p: any) => p.id);
  assert.deepEqual(await ids(a), ["work-a"]);
  assert.deepEqual(await ids(b), ["work-b"]);
  const pub = async (q: string) => (await s.call("GET", `/api/public/projects?lang=uz${q}`)).body.projects?.map((p: any) => p.id);
  assert.deepEqual(await pub("&workshop=art-mebel"), ["work-a"]);
  assert.deepEqual(await pub("&workshop=yogoch-uy"), ["work-b"]);
  assert.deepEqual(await pub(""), [], "without ?workshop the main site (USTA) shows only its own works");
  assert.equal((await s.call("GET", "/api/public/projects/slug-work-a?lang=uz&workshop=yogoch-uy")).status, 404);
  assert.equal((await s.call("GET", "/api/public/projects/slug-work-a?lang=uz&workshop=art-mebel")).status, 200);
  const cats = (await s.call("GET", "/api/public/categories?workshop=art-mebel")).body.categories;
  assert.ok(cats.length === 6 && cats.every((c: any) => c.slug.startsWith("art-mebel-")));
});

test("directory: only workshops with a work on the site, each with a cover; blocked ones disappear", async () => {
  const s = setup();
  const a = await s.register(OWNER);
  await s.register(OTHER); // no works: not listed
  await publishedWork(s, a, "work-a");
  const list = (await s.call("GET", "/api/public/workshops")).body.workshops;
  assert.deepEqual(list.map((w: any) => [w.handle, w.name, w.works]), [["art-mebel", "Art Mebel", 1]]);
  assert.equal(list[0].cover.length, 3);
  const dev = await s.developer();
  assert.equal((await s.call("POST", "/api/admin/platform/workshops/art-mebel/status", { cookie: dev, body: { status: "blocked" } })).status, 200);
  assert.deepEqual((await s.call("GET", "/api/public/workshops")).body.workshops, []);
  for (const path of ["/api/public/site?workshop=art-mebel", "/api/public/categories?workshop=art-mebel", "/api/public/projects?lang=uz&workshop=art-mebel", "/api/public/projects/slug-work-a?lang=uz&workshop=art-mebel"]) {
    assert.equal((await s.call("GET", path)).status, 404, path);
  }
});

test("login: by profile name and password; wrong ones look the same; a blocked workshop is locked out at once", async () => {
  const s = setup();
  const first = await s.register();
  const ok = await s.call("POST", "/api/admin/login", { body: { login: "@Art-Mebel", password: OWNER.password } });
  assert.equal(ok.status, 200); assert.match(ok.cookie, /^usta_account=/);
  for (const [login, password] of [["art-mebel", "fictional-wrong"], ["nobody-here", OWNER.password]]) {
    const r = await s.call("POST", "/api/admin/login", { body: { login, password } });
    assert.equal(r.status, 401); assert.equal(r.body.error, "bad_password");
  }
  const dev = await s.developer();
  await s.call("POST", "/api/admin/platform/workshops/art-mebel/status", { cookie: dev, body: { status: "blocked" } });
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: first })).body.error, "account_blocked");
  assert.equal((await s.call("POST", "/api/admin/login", { body: { login: "art-mebel", password: OWNER.password } })).status, 403);
  assert.equal((await s.call("POST", "/api/admin/platform/workshops/usta/status", { cookie: dev, body: { status: "blocked" } })).body.error, "main_workshop");
});

test("login cookie: forged, expired or after a password change it no longer works", async () => {
  const s = setup();
  const cookie = await s.register();
  const [name, token] = cookie.split("=");
  const forged = `${name}=${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: forged })).status, 401);
  // The developer sets a new password: the old cookie stops, the new password works.
  const dev = await s.developer();
  assert.equal((await s.call("POST", "/api/admin/platform/workshops/art-mebel/password", { cookie: dev, body: { password: "short" } })).body.error, "password_short");
  assert.equal((await s.call("POST", "/api/admin/platform/workshops/art-mebel/password", { cookie: dev, body: { password: "fictional-new-pass" } })).status, 200);
  assert.equal((await s.call("GET", "/api/admin/me", { cookie })).status, 401);
  const again = await s.call("POST", "/api/admin/login", { body: { login: "art-mebel", password: "fictional-new-pass" } });
  assert.equal(again.status, 200);
  // The owner changes it themself and stays logged in with the new cookie.
  const changed = await s.call("POST", "/api/admin/account/password", { cookie: again.cookie, body: { current: "fictional-new-pass", password: "fictional-own-pass" } });
  assert.equal(changed.status, 200);
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: changed.cookie })).status, 200);
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: again.cookie })).status, 401);
  s.clock.advance(31 * 86400_000);
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: changed.cookie })).status, 401, "expired after 30 days");
});

test("developer panel: only the developer sees every workshop; an owner gets 403 there and for backup and history", async () => {
  const s = setup();
  const owner = await s.register();
  for (const [method, path] of [["GET", "/api/admin/platform/workshops"], ["POST", "/api/admin/platform/workshops/usta/status"], ["GET", "/api/admin/backup/export"], ["GET", "/api/admin/audit"]]) {
    assert.equal((await s.call(method, path, { cookie: owner, body: method === "POST" ? { status: "active" } : undefined })).status, 403, path);
  }
  const dev = await s.developer();
  const list = (await s.call("GET", "/api/admin/platform/workshops", { cookie: dev })).body.workshops;
  assert.deepEqual(list.map((w: any) => [w.handle, w.status]), [["usta", "active"], ["art-mebel", "active"]]);
  assert.equal(list[1].phone, OWNER.phone);
  assert.equal((await s.call("POST", "/api/admin/account/password", { cookie: dev, body: { current: "x", password: "y" } })).status, 403);
});

test("developer can work as another workshop to help its owner (x-workshop)", async () => {
  const s = setup();
  await s.register();
  const dev = await s.developer();
  const as = { "x-workshop": "art-mebel" };
  const me = await s.call("GET", "/api/admin/me", { cookie: dev, headers: as });
  assert.deepEqual([me.body.role, me.body.workshop.handle], ["platform", "art-mebel"]);
  assert.equal((await s.call("GET", "/api/admin/categories", { cookie: dev, headers: as })).body.categories.length, 6);
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: dev, headers: { "x-workshop": "nobody-here" } })).status, 400);
  // Without the header the developer is USTA again.
  assert.equal((await s.call("GET", "/api/admin/categories", { cookie: dev })).body.categories[0].slug, "kitchens");
});

test("categories: add, rename, reorder; a category with works cannot be deleted, an empty one can", async () => {
  const s = setup();
  const cookie = await s.register();
  const list = async () => (await s.call("GET", "/api/admin/categories", { cookie })).body.categories;
  const added = await s.call("POST", "/api/admin/categories", { cookie, body: { names: { ru: "Лестницы" } } });
  assert.equal(added.status, 201);
  let cats = await list();
  const stairs = cats.find((c: any) => c.id === added.body.id);
  assert.deepEqual(stairs.names, { uz: "Лестницы", ru: "Лестницы" }, "one language is copied to the other");
  assert.equal((await s.call("PATCH", `/api/admin/categories/${stairs.id}`, { cookie, body: { names: { uz: "Zinapoyalar", ru: "Лестницы" } } })).status, 200);
  assert.equal((await s.call("POST", "/api/admin/categories", { cookie, body: { names: { uz: "", ru: " " } } })).body.error, "category_name_invalid");
  assert.equal((await s.call("POST", "/api/admin/categories", { cookie, body: { names: { uz: "<b>" } } })).status, 422);
  const reversed = cats.map((c: any) => c.id).reverse();
  assert.equal((await s.call("PUT", "/api/admin/categories/order", { cookie, body: { ids: reversed } })).status, 200);
  assert.deepEqual((await list()).map((c: any) => c.id), reversed);
  assert.equal((await s.call("PUT", "/api/admin/categories/order", { cookie, body: { ids: reversed.slice(1) } })).status, 422);
  await publishedWork(s, cookie, "work-a");
  cats = await list();
  const used = cats.find((c: any) => c.works === 1);
  assert.equal((await s.call("DELETE", `/api/admin/categories/${used.id}`, { cookie })).body.error, "category_in_use");
  const empty = cats.find((c: any) => c.works === 0);
  assert.equal((await s.call("DELETE", `/api/admin/categories/${empty.id}`, { cookie })).status, 200);
  assert.equal((await list()).length, 6);
});

test("logout ends both kinds of login", async () => {
  const s = setup();
  const cookie = await s.register();
  const res = await s.call("POST", "/api/admin/logout", { cookie });
  const all = res.headers.getSetCookie();
  assert.ok(all.some((c) => /^usta_account=;.*Max-Age=0/.test(c)) && all.some((c) => /^usta_admin=;.*Max-Age=0/.test(c)));
});

// ---------- platform safety (migrations/0009) ----------
test("a new page waits for the developer: not on the site or in the directory until approved", async () => {
  const s = setup();
  const cookie = await s.register(OWNER, false);
  await publishedWork(s, cookie, "p-wait");
  assert.equal((await s.call("GET", "/api/admin/me", { cookie })).body.approved, false);
  assert.equal((await s.call("GET", "/api/public/site?workshop=art-mebel")).status, 404);
  assert.deepEqual((await s.call("GET", "/api/public/workshops")).body.workshops.map((w: { handle: string }) => w.handle), []);
  const dev = await s.developer();
  assert.equal((await s.call("GET", "/api/admin/platform/workshops", { cookie: dev })).body.workshops[1].approved_at, null);
  assert.equal((await s.call("POST", "/api/admin/platform/workshops/art-mebel/approve", { cookie, body: {} })).status, 403, "an owner cannot approve itself");
  assert.equal((await s.call("POST", "/api/admin/platform/workshops/art-mebel/approve", { cookie: dev, body: {} })).status, 200);
  assert.equal((await s.call("GET", "/api/public/site?workshop=art-mebel")).status, 200);
  assert.deepEqual((await s.call("GET", "/api/public/workshops")).body.workshops.map((w: { handle: string }) => w.handle), ["art-mebel"]);
});

test("recovery code: shown once at registration, sets a new password, then is replaced; a wrong code changes nothing", async () => {
  const s = setup();
  const res = await s.call("POST", "/api/admin/register", { body: OWNER });
  const code: string = res.body.recoveryCode;
  assert.match(code, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  const wrong = await s.call("POST", "/api/admin/recover", { body: { login: "art-mebel", code: "AAAA-AAAA-AAAA-AAAA", password: "fictional-new-pass" } });
  assert.equal(wrong.status, 401);
  assert.equal((await s.call("POST", "/api/admin/recover", { body: { login: "nobody-here", code, password: "fictional-new-pass" } })).status, 401, "unknown name: same answer");
  // Typed in small letters with spaces: still accepted.
  const ok = await s.call("POST", "/api/admin/recover", { body: { login: "Art-Mebel", code: code.toLowerCase().replace(/-/g, " "), password: "fictional-new-pass" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.notEqual(ok.body.recoveryCode, code);
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: ok.cookie })).status, 200, "logged in after recovery");
  assert.equal((await s.call("GET", "/api/admin/me", { cookie: res.cookie })).status, 401, "old sessions end");
  assert.equal((await s.call("POST", "/api/admin/login", { body: { login: "art-mebel", password: "fictional-new-pass" } })).status, 200);
  assert.equal((await s.call("POST", "/api/admin/recover", { body: { login: "art-mebel", code, password: "fictional-other-pass" } })).status, 401, "a used code no longer works");
  // A new code on request (needs the password); the previous one stops working.
  const renewed = await s.call("POST", "/api/admin/account/recovery", { cookie: ok.cookie, body: { current: "fictional-new-pass" } });
  assert.equal(renewed.status, 200);
  assert.equal((await s.call("POST", "/api/admin/recover", { body: { login: "art-mebel", code: ok.body.recoveryCode, password: "fictional-x-pass" } })).status, 401);
  assert.equal((await s.call("POST", "/api/admin/account/recovery", { cookie: ok.cookie, body: { current: "wrong-password" } })).status, 401);
});

test("an owner closes the page: gone from the site, works in the trash, login deleted; the developer sees it", async () => {
  const s = setup();
  const cookie = await s.register();
  await publishedWork(s, cookie, "p-close");
  assert.equal((await s.call("POST", "/api/admin/account/delete", { cookie, body: { current: "wrong-password" } })).status, 401);
  assert.equal((await s.call("GET", "/api/public/site?workshop=art-mebel")).status, 200, "a wrong password changes nothing");
  const closed = await s.call("POST", "/api/admin/account/delete", { cookie, body: { current: OWNER.password } });
  assert.equal(closed.status, 200);
  assert.equal((await s.call("GET", "/api/public/site?workshop=art-mebel")).status, 404);
  assert.equal((await s.call("GET", "/api/admin/me", { cookie })).status, 401);
  assert.equal((await s.call("POST", "/api/admin/login", { body: { login: "art-mebel", password: OWNER.password } })).status, 401);
  assert.ok(s.db && (await s.call("GET", "/api/public/projects/slug-p-close?lang=uz&workshop=art-mebel")).status === 404);
  const row = (await s.call("GET", "/api/admin/platform/workshops", { cookie: await s.developer() })).body.workshops[1];
  assert.deepEqual([row.status, row.has_account], ["blocked", 0]);
  assert.equal((await s.call("POST", "/api/admin/account/delete", { cookie: await s.developer(), body: { current: "x" } })).status, 403, "the developer has no own page to close");
});

test("limits: at most 30 photos per work and 100 works per workshop (the main workshop has no work limit)", async () => {
  const s = setup();
  const cookie = await s.register();
  const cats = (await s.call("GET", "/api/admin/categories", { cookie })).body.categories;
  const make = (id: string, c = cookie) => s.call("POST", "/api/admin/projects", { cookie: c, body: { id, categoryId: cats[0].id, slug: `w-${id}`, translations: T_OK } });
  assert.equal((await make("first")).status, 201);
  const photo = (n: number) => s.call("POST", "/api/admin/images", { cookie, body: { projectId: "first", name: `p${n}.jpg`, size: 1000, sha256: n.toString(16).padStart(64, "0"), kind: "single" } });
  for (let n = 0; n < 30; n++) assert.equal((await photo(n)).status, 201, `photo ${n}`);
  const over = await photo(30);
  assert.equal(over.status, 409); assert.equal(over.body.error, "too_many_photos");
  for (let n = 1; n < 100; n++) assert.equal((await make(`w${n}`)).status, 201, `work ${n}`);
  const tooMany = await make("w100");
  assert.equal(tooMany.status, 409); assert.equal(tooMany.body.error, "too_many_works");
});

test("inquiries from a workshop's page go to its own inbox, never to the main workshop's Telegram or panel", async () => {
  const s = setup();
  const cookie = await s.register();
  const send = (path: string, id: string) => s.call("POST", path, { body: { clientRequestId: `req-${id}-0000`, name: "Fictional Client", phone: "+998 00 000 00 09", message: "Shkaf kerak", lang: "uz" } });
  assert.equal((await send("/api/public/inquiries?workshop=art-mebel", "a")).status, 201);
  assert.equal((await send("/api/public/inquiries?workshop=nobody-here", "b")).status, 404);
  const inbox = await s.call("GET", "/api/admin/inquiries", { cookie });
  assert.equal(inbox.body.inquiries.length, 1); assert.equal(inbox.body.unseen, 1);
  assert.equal(inbox.body.inquiries[0].name, "Fictional Client");
  assert.equal((await s.call("GET", "/api/admin/inquiries", { cookie: await s.developer() })).body.inquiries.length, 0, "the main workshop does not see it");
  const due = await s.db.all<{ n: number }>("SELECT COUNT(*) AS n FROM inquiries WHERE workshop_id = 1");
  assert.equal(due[0].n, 0);
  assert.equal((await s.call("POST", "/api/admin/inquiries/seen", { cookie, body: {} })).status, 200);
  assert.equal((await s.call("GET", "/api/admin/inquiries", { cookie })).body.unseen, 0);
});
