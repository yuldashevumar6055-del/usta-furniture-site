// Shared admin password (AUTH_MODE=password). The password and all data are fictional.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../apps/api/src/index.ts";
import type { Deps } from "../../apps/api/src/index.ts";
import { assertSafeConfig } from "../../apps/api/src/auth/access.ts";
import { SESSION_SECONDS, createSession, hashPassword, isValidPasswordHash, sessionFromCookie, verifyPassword, verifySession } from "../../apps/api/src/auth/password.ts";
import { fakeClock } from "../support/fixtures.ts";
import { memoryStore } from "../support/memory-store.ts";
import { freshDb } from "../support/sqlite-db.ts";

const PASSWORD = "fictional-correct-password";
const B = "https://admin.example.test";
const HASH = await hashPassword(PASSWORD, 1000); // low count keeps the tests fast; production uses DEFAULT_ITERATIONS

function setup(hash = HASH) {
  const { db } = freshDb(); const clock = fakeClock();
  const env = { ENVIRONMENT: "production", AUTH_MODE: "password", ADMIN_PASSWORD_HASH: hash };
  const deps: Deps = { db, originals: memoryStore("o"), publicStore: memoryStore("p"), clock, newId: () => crypto.randomUUID(), env, jwks: async () => [], requireNoGps: true };
  return { api: createApp(deps), db, clock };
}
const req = (method: string, path: string, opts: { body?: unknown; cookie?: string; origin?: string | null; ip?: string } = {}) => {
  const headers: Record<string, string> = { "cf-connecting-ip": opts.ip ?? "198.51.100.7" };
  if (opts.origin !== null) headers.origin = opts.origin ?? B;
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  return new Request(B + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
};
const login = (api: ReturnType<typeof createApp>, password: string, ip?: string) => api.fetch(req("POST", "/api/admin/login", { body: { password }, ip }));
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];

test("password hash: right password matches, wrong or empty does not, malformed hashes are refused", async () => {
  assert.ok(isValidPasswordHash(HASH));
  assert.equal(await verifyPassword(PASSWORD, HASH), true);
  assert.equal(await verifyPassword("fictional-wrong-password", HASH), false);
  assert.equal(await verifyPassword("", HASH), false);
  for (const bad of [undefined, "", "plain-text-password", "pbkdf2-sha256:10:aa:bb", HASH.replace(/.$/, "")]) assert.equal(isValidPasswordHash(bad), false, String(bad));
  assert.notEqual(await hashPassword(PASSWORD, 1000), HASH, "every hash has its own random salt");
});

test("sessions: valid until expiry, rejected when tampered, expired, or after the password changes", async () => {
  const now = 1_800_000_000; const token = await createSession(HASH, now);
  assert.equal(await verifySession(token, HASH, now + 60), true);
  assert.equal(await verifySession(token, HASH, now + SESSION_SECONDS + 1), false);
  assert.equal(await verifySession(token.replace(/^v1\.\d+/, `v1.${now + SESSION_SECONDS * 10}`), HASH, now), false);
  assert.equal(await verifySession(token.slice(0, -1) + (token.endsWith("0") ? "1" : "0"), HASH, now), false);
  assert.equal(await verifySession(token, await hashPassword("fictional-new-password", 1000), now), false, "a new password ends old sessions");
  assert.equal(sessionFromCookie(`a=1; usta_admin=${token}; b=2`), token);
  assert.equal(sessionFromCookie("a=1"), null);
});

test("config: password mode needs a valid hash, is allowed in production, and never together with a dev token", () => {
  assert.doesNotThrow(() => assertSafeConfig({ ENVIRONMENT: "production", AUTH_MODE: "password", ADMIN_PASSWORD_HASH: HASH }));
  assert.throws(() => assertSafeConfig({ ENVIRONMENT: "production", AUTH_MODE: "password" }), /ADMIN_PASSWORD_HASH/);
  assert.throws(() => assertSafeConfig({ ENVIRONMENT: "production", AUTH_MODE: "password", ADMIN_PASSWORD_HASH: "secret123" }), /ADMIN_PASSWORD_HASH/);
  assert.throws(() => assertSafeConfig({ ENVIRONMENT: "production", AUTH_MODE: "password", ADMIN_PASSWORD_HASH: HASH, DEV_ADMIN_TOKEN: "fictional-dev-token-123" }), /DEV_ADMIN_TOKEN/);
  assert.throws(() => assertSafeConfig({ ENVIRONMENT: "production", AUTH_MODE: "dev", DEV_ADMIN_TOKEN: "fictional-dev-token-123" }), /production/);
});

test("HTTP: without a session the API answers 401 and tells the panel to show the password form", async () => {
  const { api } = setup();
  const res = await api.fetch(req("GET", "/api/admin/me"));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).login, "password");
  assert.equal((await api.fetch(req("GET", "/api/admin/me", { cookie: "usta_admin=v1.9999999999.00" }))).status, 401);
});

test("HTTP: correct password sets a secure session cookie that opens the admin API; logout clears it", async () => {
  const { api, db } = setup();
  const res = await login(api, PASSWORD);
  assert.equal(res.status, 200);
  const setCookie = res.headers.get("set-cookie") ?? "";
  for (const flag of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", `Max-Age=${SESSION_SECONDS}`]) assert.match(setCookie, new RegExp(flag));
  assert.equal(res.headers.get("cache-control"), "no-store");
  const me = await api.fetch(req("GET", "/api/admin/me", { cookie: cookieOf(res) }));
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), { email: "admin", role: "platform", workshop: { handle: "usta", name: "USTA" }, main: true, approved: true, login: "password" });
  assert.equal((await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.login'"))!.n, 1);
  const out = await api.fetch(req("POST", "/api/admin/logout", { cookie: cookieOf(res) }));
  assert.match(out.headers.get("set-cookie") ?? "", /usta_admin=;.*Max-Age=0/);
});

test("HTTP: wrong password gives 401 with a translated message and no cookie", async () => {
  const { api } = setup();
  const res = await api.fetch(new Request(B + "/api/admin/login", { method: "POST", headers: { origin: B, "cf-connecting-ip": "198.51.100.7", "content-type": "application/json", "x-lang": "ru" }, body: JSON.stringify({ password: "fictional-wrong" }) }));
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.deepEqual(await res.json(), { error: "bad_password", message: "Неверный пароль" });
});

test("HTTP: after 5 attempts from one address further attempts are refused (even the right password) for that address only", async () => {
  const { api } = setup();
  for (let i = 0; i < 5; i++) assert.equal((await login(api, "fictional-wrong")).status, 401);
  const blocked = await login(api, PASSWORD);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  assert.equal((await login(api, PASSWORD, "203.0.113.9")).status, 200, "another address is not affected");
});

test("HTTP: login and admin changes from another site (wrong or missing Origin) are refused before the password is checked", async () => {
  const { api } = setup();
  assert.equal((await api.fetch(req("POST", "/api/admin/login", { body: { password: PASSWORD }, origin: "https://evil.example" }))).status, 403);
  assert.equal((await api.fetch(req("POST", "/api/admin/login", { body: { password: PASSWORD }, origin: null }))).status, 403);
  const cookie = cookieOf(await login(api, PASSWORD));
  assert.equal((await api.fetch(req("POST", "/api/admin/projects", { body: {}, cookie, origin: "https://evil.example" }))).status, 403);
});

test("HTTP: malformed login bodies are rejected", async () => {
  const { api } = setup();
  assert.equal((await api.fetch(req("POST", "/api/admin/login", { body: { password: PASSWORD, extra: 1 } }))).status, 400);
  assert.equal((await api.fetch(req("POST", "/api/admin/login", { body: { password: 42 } }))).status, 400);
  assert.equal((await api.fetch(req("POST", "/api/admin/login", { body: { password: "x".repeat(300) } }))).status, 400);
});
