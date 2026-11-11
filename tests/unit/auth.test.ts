import { test } from "node:test";
import assert from "node:assert/strict";
import { AuthError, assertSafeConfig, authenticate, verifyAccessJwt } from "../../apps/api/src/auth/access.ts";
import type { AccessConfig, AuthEnv, Jwk } from "../../apps/api/src/auth/access.ts";
import { createApp } from "../../apps/api/src/index.ts";
import { fakeClock } from "../support/fixtures.ts";
import { memoryStore } from "../support/memory-store.ts";
import { freshDb } from "../support/sqlite-db.ts";

const enc = (o: unknown) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
async function keypair() { const k = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]); return { k, jwk: { ...(await crypto.subtle.exportKey("jwk", k.publicKey)), kid: "k1" } as unknown as Jwk }; }
async function sign(priv: CryptoKey, payload: object, header: object = { alg: "RS256", kid: "k1" }) {
  const body = `${enc(header)}.${enc(payload)}`; const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", priv, new TextEncoder().encode(body)); return `${body}.${Buffer.from(sig).toString("base64url")}`;
}
const NOW = 1_800_000_000; const ISS = "https://example-team.cloudflareaccess.com"; const AUD = "aud-fictional-123";
const good = { iss: ISS, aud: [AUD], exp: NOW + 600, nbf: NOW - 10, email: "Father@Example.test" };
const code = (c: string) => (e: unknown) => e instanceof AuthError && e.code === c;
async function setup() { const { k, jwk } = await keypair(); const cfg: AccessConfig = { issuer: ISS, audience: AUD, allowedEmails: ["father@example.test"], jwks: [jwk] }; return { k, jwk, cfg }; }

test("a valid Access token is accepted (e-mail compared case-insensitively)", async () => { const s = await setup(); assert.deepEqual(await verifyAccessJwt(await sign(s.k.privateKey, good), s.cfg, NOW), { email: "father@example.test" }); });
test("expired, not-yet-valid, wrong issuer, wrong audience and missing e-mail are all rejected", async () => {
  const s = await setup(); const v = async (p: object) => verifyAccessJwt(await sign(s.k.privateKey, p), s.cfg, NOW);
  await assert.rejects(() => v({ ...good, exp: NOW - 1 }), code("expired")); await assert.rejects(() => v({ ...good, nbf: NOW + 60 }), code("not_yet_valid"));
  await assert.rejects(() => v({ ...good, iss: "https://evil.example" }), code("bad_issuer")); await assert.rejects(() => v({ ...good, aud: ["other"] }), code("bad_audience"));
  await assert.rejects(() => v({ ...good, email: undefined }), code("no_email"));
});
test("malformed required and optional claim types are rejected", async () => {
  const s = await setup(); const v = async (p: object) => verifyAccessJwt(await sign(s.k.privateKey, p), s.cfg, NOW);
  await assert.rejects(() => v({ ...good, exp: "future" }), code("expired"));
  await assert.rejects(() => v({ ...good, nbf: "now" }), code("malformed_token"));
  await assert.rejects(() => v({ ...good, iss: 42 }), code("bad_issuer"));
  await assert.rejects(() => v({ ...good, aud: [AUD, 1] }), code("bad_audience"));
  await assert.rejects(() => v({ ...good, aud: 42 }), code("bad_audience"));
  await assert.rejects(() => v({ ...good, email: ["father@example.test"] }), code("no_email"));
  await assert.rejects(() => v({ ...good, email: " father@example.test " }), code("no_email"));
});
test("an e-mail not on the allow-list is rejected even with a valid signature", async () => { const s = await setup(); await assert.rejects(async () => verifyAccessJwt(await sign(s.k.privateKey, { ...good, email: "stranger@example.test" }), s.cfg, NOW), code("not_allowed")); });
test("tampered payloads, foreign keys, unknown key ids and malformed tokens are rejected", async () => {
  const s = await setup(); const other = await keypair(); const t = await sign(s.k.privateKey, good); const [h, , sig] = t.split(".");
  await assert.rejects(() => verifyAccessJwt(`${h}.${enc({ ...good, email: "stranger@example.test" })}.${sig}`, s.cfg, NOW), code("bad_signature"));
  await assert.rejects(async () => verifyAccessJwt(await sign(other.k.privateKey, good), s.cfg, NOW), code("bad_signature"));
  await assert.rejects(async () => verifyAccessJwt(await sign(s.k.privateKey, good, { alg: "RS256", kid: "zzz" }), s.cfg, NOW), code("unknown_key"));
  await assert.rejects(() => verifyAccessJwt("not-a-jwt", s.cfg, NOW), code("malformed_token")); await assert.rejects(() => verifyAccessJwt("a.b.c", s.cfg, NOW), code("malformed_token"));
});
test("algorithm downgrade attempts ('none', HS256) are rejected", async () => {
  const s = await setup();
  await assert.rejects(() => verifyAccessJwt(`${enc({ alg: "none", kid: "k1" })}.${enc(good)}.`, s.cfg, NOW), code("bad_algorithm"));
  await assert.rejects(async () => verifyAccessJwt(await sign(s.k.privateKey, good, { alg: "HS256", kid: "k1" }), s.cfg, NOW), code("bad_algorithm"));
});
const prodEnv: AuthEnv = { ENVIRONMENT: "production", AUTH_MODE: "access", ACCESS_TEAM_DOMAIN: "example-team.cloudflareaccess.com", ACCESS_AUD: AUD, ADMIN_EMAILS: "father@example.test" };
test("authenticate (access mode): reads the Access header; a missing header is rejected", async () => {
  const s = await setup(); const jwks = async () => [s.jwk]; const tok = await sign(s.k.privateKey, good);
  assert.deepEqual(await authenticate({ headers: new Headers({ "cf-access-jwt-assertion": tok }) }, prodEnv, { jwks, nowSec: NOW }), { email: "father@example.test" });
  await assert.rejects(() => authenticate({ headers: new Headers() }, prodEnv, { jwks, nowSec: NOW }), code("missing_token"));
});
test("Access allow-list entries are trimmed and case-insensitive", async () => {
  const s = await setup(); const env = { ...prodEnv, ADMIN_EMAILS: "  Father@Example.test , another@example.test " };
  assert.deepEqual(await authenticate({ headers: new Headers({ "cf-access-jwt-assertion": await sign(s.k.privateKey, good) }) }, env, { jwks: async () => [s.jwk], nowSec: NOW }), { email: "father@example.test" });
});
test("production ignores the dev header completely", async () => {
  const s = await setup(); await assert.rejects(() => authenticate({ headers: new Headers({ "x-dev-token": "0123456789abcdef0123" }) }, prodEnv, { jwks: async () => [s.jwk], nowSec: NOW }), code("missing_token"));
});
const devEnv: AuthEnv = { ENVIRONMENT: "development", AUTH_MODE: "dev", DEV_ADMIN_TOKEN: "fictional-dev-token-0123456789" };
test("dev mode: correct token accepted; wrong, missing and different-length tokens rejected", async () => {
  const deps = { jwks: async () => [], nowSec: NOW };
  assert.deepEqual(await authenticate({ headers: new Headers({ "x-dev-token": devEnv.DEV_ADMIN_TOKEN! }) }, devEnv, deps), { email: "dev-admin@example.test" });
  await assert.rejects(() => authenticate({ headers: new Headers({ "x-dev-token": "wrong-wrong-wrong-wrong-1" }) }, devEnv, deps), code("bad_token"));
  await assert.rejects(() => authenticate({ headers: new Headers({ "x-dev-token": "x" }) }, devEnv, deps), code("bad_token"));
  await assert.rejects(() => authenticate({ headers: new Headers() }, devEnv, deps), code("missing_token"));
});
test("development admin email is normalized before it becomes the authenticated actor", async () => {
  const env = { ...devEnv, DEV_ADMIN_EMAIL: "  Father@Example.test  " };
  const actor = await authenticate({ headers: new Headers({ "x-dev-token": devEnv.DEV_ADMIN_TOKEN! }) }, env, { jwks: async () => [], nowSec: NOW });
  assert.deepEqual(actor, { email: "father@example.test" });
});
test("invalid development admin emails are rejected before authentication returns an actor", async () => {
  const deps = { jwks: async () => [], nowSec: NOW };
  for (const email of ["", "not-an-email", "admin@bad..example.test", "admin@-bad.example.test", "admin@example-.test"]) {
    await assert.rejects(
      () => authenticate({ headers: new Headers({ "x-dev-token": devEnv.DEV_ADMIN_TOKEN! }) }, { ...devEnv, DEV_ADMIN_EMAIL: email }, deps),
      /DEV_ADMIN_EMAIL must be a valid e-mail address/,
      email || "empty email",
    );
  }
});
test("startup safety: dev mode is refused in production; incomplete or contradictory config is refused", () => {
  assert.throws(() => assertSafeConfig({ ...devEnv, ENVIRONMENT: "production" }), /production requires Access/);
  assert.throws(() => assertSafeConfig({ ...prodEnv, DEV_ADMIN_TOKEN: "0123456789abcdef0123" }), /must not be set in Access mode/);
  assert.throws(() => assertSafeConfig({ ENVIRONMENT: "production", AUTH_MODE: "access" }), /ACCESS_TEAM_DOMAIN must be a hostname/);
  assert.throws(() => assertSafeConfig({ ...devEnv, DEV_ADMIN_TOKEN: "short" }), /at least 16/);
  assert.throws(() => assertSafeConfig({ ENVIRONMENT: "production" }), /AUTH_MODE/);
  assert.doesNotThrow(() => assertSafeConfig(prodEnv)); assert.doesNotThrow(() => assertSafeConfig(devEnv));
});

test("unknown or missing environments and production dev-mode are refused", () => {
  for (const environment of ["prod", "Production", "", undefined]) {
    assert.throws(() => assertSafeConfig({ ...devEnv, ENVIRONMENT: environment }), /ENVIRONMENT must be/);
    assert.throws(() => assertSafeConfig({ ...prodEnv, ENVIRONMENT: environment }), /ENVIRONMENT must be/);
  }
  assert.throws(() => assertSafeConfig({ ...devEnv, ENVIRONMENT: "production" }), /production requires Access/);
  assert.throws(() => assertSafeConfig({ ...devEnv, ENVIRONMENT: "development", AUTH_MODE: "unknown" }), /AUTH_MODE must be/);
});

test("environment and authentication mode matrix is explicit and fail-closed", () => {
  const developmentAccess: AuthEnv = { ...prodEnv, ENVIRONMENT: "development" };
  const cases: { name: string; env: AuthEnv; allowed: boolean }[] = [
    { name: "development + dev", env: devEnv, allowed: true },
    { name: "development + access", env: developmentAccess, allowed: true },
    { name: "production + access", env: prodEnv, allowed: true },
    { name: "production + dev", env: { ...devEnv, ENVIRONMENT: "production" }, allowed: false },
    { name: "missing ENVIRONMENT + dev", env: { ...devEnv, ENVIRONMENT: undefined }, allowed: false },
    { name: "missing ENVIRONMENT + access", env: { ...prodEnv, ENVIRONMENT: undefined }, allowed: false },
    { name: "unknown ENVIRONMENT + dev", env: { ...devEnv, ENVIRONMENT: "prod" }, allowed: false },
    { name: "unknown ENVIRONMENT + access", env: { ...prodEnv, ENVIRONMENT: "prod" }, allowed: false },
    { name: "development + missing AUTH_MODE", env: { ...devEnv, AUTH_MODE: undefined }, allowed: false },
    { name: "production + missing AUTH_MODE", env: { ...prodEnv, AUTH_MODE: undefined }, allowed: false },
    { name: "development + unknown AUTH_MODE", env: { ...devEnv, AUTH_MODE: "unknown" }, allowed: false },
    { name: "production + unknown AUTH_MODE", env: { ...prodEnv, AUTH_MODE: "unknown" }, allowed: false },
  ];
  for (const scenario of cases) {
    if (scenario.allowed) assert.doesNotThrow(() => assertSafeConfig(scenario.env), scenario.name);
    else assert.throws(() => assertSafeConfig(scenario.env), undefined, scenario.name);
  }
});

test("Access configuration rejects blank, malformed, or partially populated values", () => {
  for (const patch of [
    { ACCESS_TEAM_DOMAIN: "" }, { ACCESS_TEAM_DOMAIN: "https://example.test" }, { ACCESS_TEAM_DOMAIN: "bad..example.test" }, { ACCESS_TEAM_DOMAIN: "." },
    { ACCESS_AUD: "" }, { ACCESS_AUD: "has whitespace" }, { ADMIN_EMAILS: "" }, { ADMIN_EMAILS: "admin@example.test, " },
    { ADMIN_EMAILS: "not-an-email" },
  ]) assert.throws(() => assertSafeConfig({ ...prodEnv, ...patch }));
});

test("admin HTTP responses use one generic authentication error without leaking verification details", async () => {
  const { db } = freshDb(); const clock = fakeClock();
  const app = createApp({
    db, originals: memoryStore("originals"), publicStore: memoryStore("public"), clock, newId: () => "id",
    env: prodEnv, jwks: async () => [], requireNoGps: true,
  });
  const missing = await app.fetch(new Request("https://example.test/api/admin/audit"));
  const malformed = await app.fetch(new Request("https://example.test/api/admin/audit", { headers: { "cf-access-jwt-assertion": "not-a-jwt" } }));
  const a = await missing.json() as { error: string; message: string };
  const b = await malformed.json() as { error: string; message: string };
  assert.equal(missing.status, 401); assert.equal(malformed.status, 401);
  assert.deepEqual(a, b); assert.equal(a.error, "auth_denied");
  assert.doesNotMatch(JSON.stringify(a), /missing_token|malformed_token|not-a-jwt|example\.test/);
});

test("JWT verification failures return the same generic HTTP 401 as a missing token", async () => {
  const s = await setup(); const other = await keypair(); const { db } = freshDb(); const clock = fakeClock();
  const app = createApp({
    db, originals: memoryStore("originals"), publicStore: memoryStore("public"), clock, newId: () => "id",
    env: prodEnv, jwks: async () => [s.jwk], requireNoGps: true,
  });
  const tokens = [
    ["bad signature", await sign(other.k.privateKey, good)],
    ["expired", await sign(s.k.privateKey, { ...good, exp: NOW - 1 })],
    ["bad issuer", await sign(s.k.privateKey, { ...good, iss: "https://wrong.example.test" })],
    ["bad audience", await sign(s.k.privateKey, { ...good, aud: ["wrong-audience"] })],
    ["not allowed", await sign(s.k.privateKey, { ...good, email: "other@example.test" })],
  ] as const;
  const missing = await app.fetch(new Request("https://example.test/api/admin/audit"));
  const missingBody = await missing.json() as { error: string; message: string };
  assert.equal(missing.status, 401);
  assert.equal(missingBody.error, "auth_denied");
  for (const [scenario, token] of tokens) {
    const response = await app.fetch(new Request("https://example.test/api/admin/audit", { headers: { "cf-access-jwt-assertion": token } }));
    const body = await response.json() as { error: string; message: string };
    assert.equal(response.status, 401, scenario);
    assert.deepEqual(body, missingBody, scenario);
    assert.equal(body.error, "auth_denied", scenario);
    assert.doesNotMatch(JSON.stringify(body), /bad_signature|expired|bad_issuer|bad_audience|not_allowed|other@example\.test|wrong\.example\.test|wrong-audience/);
  }
});

test("malformed JWK import failure stays an internal HTTP error without exposing key details", async () => {
  const s = await setup(); const { db } = freshDb(); const clock = fakeClock();
  const malformedJwk = { ...s.jwk, kty: "EC" as const };
  const app = createApp({
    db, originals: memoryStore("originals"), publicStore: memoryStore("public"), clock, newId: () => "id",
    env: prodEnv, jwks: async () => [malformedJwk], requireNoGps: true,
  });
  const token = await sign(s.k.privateKey, good);
  const response = await app.fetch(new Request("https://example.test/api/admin/audit", { headers: { "cf-access-jwt-assertion": token } }));
  const body = await response.json() as { error: string; message: string };
  assert.equal(response.status, 500);
  assert.equal(body.error, "internal");
  assert.doesNotMatch(JSON.stringify(body), /DataError|JWK|invalid|key|not-a-base64|!/i);
  assert.notEqual(body.error, "auth_denied");
});

test("invalid environment fails closed on admin routes without exposing configuration details", async () => {
  const { db } = freshDb(); const clock = fakeClock();
  const app = createApp({
    db, originals: memoryStore("originals"), publicStore: memoryStore("public"), clock, newId: () => "id",
    env: { ...devEnv, ENVIRONMENT: "prod" }, jwks: async () => [], requireNoGps: true,
  });
  const response = await app.fetch(new Request("https://example.test/api/admin/audit", { headers: { "x-dev-token": devEnv.DEV_ADMIN_TOKEN! } }));
  const body = await response.json() as { error: string; message: string };
  assert.equal(response.status, 500); assert.deepEqual(body, { error: "internal", message: "Xatolik yuz berdi" });
  assert.doesNotMatch(JSON.stringify(body), /ENVIRONMENT|prod|fictional-dev-token/);
});
