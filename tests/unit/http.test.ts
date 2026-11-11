import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../apps/api/src/index.ts";
import { fakeClock } from "../support/fixtures.ts";
import { memoryStore } from "../support/memory-store.ts";
import { freshDb } from "../support/sqlite-db.ts";
import type { AuthEnv } from "../../apps/api/src/auth/access.ts";
import type { TelegramConfig } from "../../apps/api/src/telegram/notify.ts";

const DEV = { ENVIRONMENT: "development", AUTH_MODE: "dev", DEV_ADMIN_TOKEN: "fictional-test-admin-token" };
const requestId = "request-0001";
const validInquiry = {
  clientRequestId: requestId, name: "Test", phone: "+998901234567", message: "Hello", lang: "uz",
};

function app(options: { env?: AuthEnv; newId?: () => string; telegram?: TelegramConfig } = {}) {
  const { db } = freshDb();
  let nextId = 0;
  const api = createApp({
    db, originals: memoryStore("originals"), publicStore: memoryStore("public"), clock: fakeClock(),
    newId: options.newId ?? (() => `generated-id-${++nextId}`), env: options.env ?? DEV, jwks: async () => [], requireNoGps: true,
    telegram: options.telegram,
  });
  return { api, db };
}
function jsonRequest(url: string, value: unknown, headers: Record<string, string> = {}) {
  return new Request(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(value) });
}
function adminHeaders() { return { "x-dev-token": DEV.DEV_ADMIN_TOKEN }; }

test("public inquiry rejects malformed JSON, unsupported content type, and non-object JSON", async () => {
  const { api, db } = app();
  const url = "https://example.test/api/public/inquiries";
  const malformed = await api.fetch(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }));
  const unsupported = await api.fetch(new Request(url, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(validInquiry) }));
  const nonObjects = await Promise.all([null, [], "text", 3].map((body) => api.fetch(jsonRequest(url, body))));
  assert.equal(malformed.status, 400);
  assert.equal(unsupported.status, 415);
  assert.deepEqual(nonObjects.map((response) => response.status), [400, 400, 400, 400]);
  assert.equal(await db.first("SELECT id FROM inquiries"), null);
});

test("JSON size is bounded from actual bytes even when no content length is supplied", async () => {
  const { api, db } = app();
  const url = "https://example.test/api/public/inquiries";
  const body = JSON.stringify({ ...validInquiry, message: "x".repeat(20 * 1024) });
  const response = await api.fetch(new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  }));
  assert.equal(response.status, 413);
  assert.equal(await db.first("SELECT id FROM inquiries"), null);

  const declaredTooLarge = await api.fetch(new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(17 * 1024) },
    body: "{}",
  }));
  assert.equal(declaredTooLarge.status, 413, "oversized Content-Length is rejected before reading");

  const dishonestLength = await api.fetch(new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "1" },
    body,
  }));
  assert.equal(dishonestLength.status, 413, "actual bytes take precedence over a falsely small Content-Length");

  const mismatchedLength = await api.fetch(new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "1" },
    body: "{}",
  }));
  assert.equal(mismatchedLength.status, 400, "under-limit Content-Length mismatch is rejected");
});

test("admin JSON schemas reject malformed fields and too many translations before database work", async () => {
  const { api, db } = app();
  const url = "https://example.test/api/admin/projects";
  const malformed = await api.fetch(new Request(url, {
    method: "POST", headers: { ...adminHeaders(), "content-type": "application/json" }, body: JSON.stringify({ categoryId: "1" }),
  }));
  const translations = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`l${String(i).padStart(2, "0")}`, { title: "title", description: "description" }]));
  const excessive = await api.fetch(new Request(url, {
    method: "POST", headers: { ...adminHeaders(), "content-type": "application/json" },
    body: JSON.stringify({ categoryId: 1, slug: "project-one", translations }),
  }));
  assert.equal(malformed.status, 400);
  assert.equal(excessive.status, 400);
  assert.equal(await db.first("SELECT id FROM projects"), null);
});

test("binary upload is rejected when actual streamed bytes exceed the variant limit", async () => {
  const { api } = app();
  const response = await api.fetch(new Request("https://example.test/api/admin/images/missing/variants/480", {
    method: "PUT", headers: adminHeaders(), body: new Uint8Array(3 * 1024 * 1024 + 1),
  }));
  assert.equal(response.status, 413);
});

test("admin error responses do not disclose internal exceptions", async () => {
  const { api, db } = app();
  await db.run("DROP TABLE audit_log");
  const response = await api.fetch(new Request("https://example.test/api/admin/audit", { headers: adminHeaders() }));
  const body = await response.text();
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(body, /no such table|SQLITE|audit_log/);
});

test("admin responses are never cacheable", async () => {
  const { api } = app();
  const success = await api.fetch(new Request("https://example.test/api/admin/audit", { headers: adminHeaders() }));
  const denied = await api.fetch(new Request("https://example.test/api/admin/audit"));
  assert.equal(success.status, 200);
  assert.equal(denied.status, 401);
  assert.equal(success.headers.get("cache-control"), "no-store");
  assert.equal(denied.headers.get("cache-control"), "no-store");
});

test("public project and admin audit limits reject every unsafe pagination value", async () => {
  const { api } = app();
  const publicBase = "https://example.test/api/public/projects";
  const auditBase = "https://example.test/api/admin/audit";
  for (const base of [publicBase, auditBase]) {
    const headers = base === auditBase ? adminHeaders() : {};
    assert.equal((await api.fetch(new Request(base, { headers }))).status, 200, "missing limit uses its bounded default");
    for (const value of ["0", "-1", "1.5", "NaN", "Infinity", "999999999", ""]) {
      const response = await api.fetch(new Request(`${base}?limit=${value}`, { headers }));
      assert.equal(response.status, 400, `${base} limit=${value}`);
    }
    const duplicate = await api.fetch(new Request(`${base}?limit=1&limit=2`, { headers }));
    assert.equal(duplicate.status, 400, `${base} repeated limit`);
  }
  assert.equal((await api.fetch(new Request(`${publicBase}?limit=60`))).status, 200);
  assert.equal((await api.fetch(new Request(`${auditBase}?limit=200`, { headers: adminHeaders() }))).status, 200);
  for (const query of ["lang=uz&lang=ru", "category=one&category=two", "category=", "lang=en", "unused=value"]) {
    assert.equal((await api.fetch(new Request(`${publicBase}?${query}`))).status, 400, `public query ${query}`);
  }
  assert.equal((await api.fetch(new Request(`${auditBase}?offset=0`, { headers: adminHeaders() }))).status, 400);
});

test("variant dimensions are finite bounded integers", async () => {
  const { api } = app();
  for (const width of ["0", "1.5", "9000", "999999999999999999999"]) {
    const response = await api.fetch(new Request(`https://example.test/api/admin/images/missing/variants/${width}`, {
      method: "PUT", headers: adminHeaders(),
    }));
    assert.equal(response.status, 400, `width=${width}`);
  }
});

test("public inquiries use a persisted per-client rate limit and preserve idempotent retries", async () => {
  let sends = 0;
  const { api, db } = app({
    telegram: {
      token: "fictional-test-token", chatId: "fictional-chat",
      fetch: (async () => { sends++; return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } })); }) as typeof fetch,
      apiBase: "http://localhost:8788",
    },
  });
  const url = "https://example.test/api/public/inquiries";
  const headers = { "cf-connecting-ip": "203.0.113.41" };
  const first = await api.fetch(jsonRequest(url, validInquiry, headers));
  const duplicate = await api.fetch(jsonRequest(url, validInquiry, headers));
  assert.equal(first.status, 201);
  assert.equal(duplicate.status, 200);
  assert.equal(sends, 1, "an idempotent retry must not run Telegram side effects again");
  assert.equal((await db.all("SELECT id FROM inquiries")).length, 1);
  assert.equal((await db.first<{ hits: number }>("SELECT hits FROM inquiry_rate_limits"))?.hits, 1);

  for (let i = 0; i < 10; i++) {
    const response = await api.fetch(jsonRequest(url, { ...validInquiry, clientRequestId: `request-${String(i + 2).padStart(8, "0")}` }, headers));
    assert.equal(response.status, i < 9 ? 201 : 429);
    if (response.status === 429) assert.ok(Number(response.headers.get("retry-after")) > 0);
  }
  assert.equal((await db.all("SELECT id FROM inquiries")).length, 10);
  assert.equal((await db.first<{ hits: number }>("SELECT hits FROM inquiry_rate_limits"))?.hits, 10);
});

test("production inquiry requests without Cloudflare client identity fail closed", async () => {
  const { api, db } = app({ env: { ENVIRONMENT: "production", AUTH_MODE: "access" } });
  const response = await api.fetch(jsonRequest("https://example.test/api/public/inquiries", validInquiry));
  assert.equal(response.status, 503);
  assert.equal(await db.first("SELECT id FROM inquiries"), null);
});
