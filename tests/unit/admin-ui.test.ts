// Tests for the admin panel's pure helpers, the local admin server's folder store and the login redirect.
// All data is fictional.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { slugCandidates, slugFromTitle } from "../../apps/web/lib/admin/slug.ts";
import { completeTexts } from "../../apps/web/lib/admin/work-texts.ts";
import { stripJpegGpsInBrowser } from "../../apps/web/lib/admin/jpeg-gps.ts";
import { stripJpegGps } from "../../apps/api/src/uploads/validate.ts";
import { sha256Hex } from "../../apps/api/src/integrity/rules.ts";
import { createApp } from "../../apps/api/src/index.ts";
import type { Deps } from "../../apps/api/src/index.ts";
import { fileStore } from "../../scripts/file-store.ts";
import { ADMIN, fakeClock, jpeg } from "../support/fixtures.ts";
import { memoryStore } from "../support/memory-store.ts";
import { freshDb } from "../support/sqlite-db.ts";

// ---------- slug ----------
test("slug: made from the Uzbek title, apostrophes dropped, lowercase, hyphens", () => {
  assert.equal(slugFromTitle("Oq oshxona"), "oq-oshxona");
  assert.equal(slugFromTitle("Yog‘och shkafli yotoqxona"), "yogoch-shkafli-yotoqxona");
  assert.equal(slugFromTitle("Qora-oltin rangli panjarali zinapoya!"), "qora-oltin-rangli-panjarali-zinapoya");
  assert.equal(slugFromTitle("  O'zbekcha   nom  "), "ozbekcha-nom");
});
test("slug: Cyrillic is transliterated, empty or symbol-only titles still give a valid slug, max 60 chars", () => {
  assert.equal(slugFromTitle("Белая кухня"), "belaya-kuxnya");
  assert.equal(slugFromTitle("★★★"), "ish");
  assert.equal(slugFromTitle(""), "ish");
  const long = slugFromTitle("a ".repeat(100));
  assert.ok(long.length <= 60 && !long.endsWith("-"));
  for (const s of ["oq-oshxona", "belaya-kuxnya", "ish", long]) assert.match(s, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, "matches the API's slug rule");
});
test("slug: candidates for a taken slug are base, base-2, base-3, …", () => {
  assert.deepEqual(slugCandidates("oq-oshxona", 3), ["oq-oshxona", "oq-oshxona-2", "oq-oshxona-3"]);
});

// ---------- a work written in one language ----------
test("work texts: one language is enough, the other copies it, an empty description becomes the title", () => {
  const e = { title: "", description: "" };
  assert.deepEqual(completeTexts({ uz: e, ru: { title: " Белая кухня ", description: "" } }, "ru"),
    { uz: { title: "Белая кухня", description: "Белая кухня" }, ru: { title: "Белая кухня", description: "Белая кухня" } });
  assert.deepEqual(completeTexts({ uz: { title: "Oq oshxona", description: "Ramkali fasad." }, ru: e }, "uz"),
    { uz: { title: "Oq oshxona", description: "Ramkali fasad." }, ru: { title: "Oq oshxona", description: "Ramkali fasad." } });
  // A real translation is kept as it is.
  const both = { uz: { title: "Oq oshxona", description: "Oq." }, ru: { title: "Белая кухня", description: "Белая." } };
  assert.deepEqual(completeTexts(both, "uz"), both);
});

// ---------- GPS removal in the browser == GPS removal on the server ----------
test("browser GPS removal gives exactly the same bytes as the server's stripJpegGps", () => {
  for (const exif of ["gps", "nogps", "none"] as const) {
    const input = jpeg({ exif, seed: 7 });
    const browser = stripJpegGpsInBrowser(input);
    const server = stripJpegGps(input);
    assert.deepEqual(browser.bytes, server.bytes, `same bytes for exif=${exif}`);
    assert.equal(browser.gpsFound, server.gpsFound);
    assert.equal(browser.bytes.length, input.length, "lossless: same length");
  }
  assert.equal(stripJpegGpsInBrowser(jpeg({ exif: "gps" })).gpsFound, true);
  const original = jpeg({ exif: "gps", seed: 3 }); const copy = original.slice();
  stripJpegGpsInBrowser(original);
  assert.deepEqual(original, copy, "the input file is never modified");
});

// ---------- folder store used by `npm run admin:api` ----------
test("local folder store: verifies SHA-256 on put, reports size/sha on head, lists, deletes, refuses odd keys", async () => {
  const dir = mkdtempSync(join(tmpdir(), "usta-store-"));
  try {
    const store = fileStore(dir);
    const bytes = new TextEncoder().encode("fictional photo bytes");
    const sha = sha256Hex(bytes);
    await assert.rejects(store.put("public/img/a.webp", bytes, { sha256: "0".repeat(64) }), /checksum/);
    assert.equal(await store.head("public/img/a.webp"), null, "nothing stored after a checksum mismatch");
    const info = await store.put("public/img/a.webp", bytes, { sha256: sha });
    assert.deepEqual(await store.head("public/img/a.webp"), info);
    assert.equal(info.size, bytes.length); assert.equal(info.sha256, sha);
    assert.deepEqual(await store.get("public/img/a.webp"), bytes);
    assert.deepEqual(await store.list("public/"), [{ key: "public/img/a.webp", size: bytes.length }]);
    assert.deepEqual(await fileStore(dir).head("public/img/a.webp"), info, "survives a restart");
    await store.delete("public/img/a.webp");
    assert.equal(await store.get("public/img/a.webp"), null);
    await assert.rejects(store.put("../outside", bytes), /invalid key/);
    await assert.rejects(store.create("x"), /multipart/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- login redirect for the admin panel ----------
const SITE = "https://site.example.test";
function setupAccessLess() {
  const { db } = freshDb();
  const deps: Deps = {
    db, originals: memoryStore(), publicStore: memoryStore(), clock: fakeClock(), newId: () => "id-1",
    env: { ENVIRONMENT: "development", AUTH_MODE: "dev", DEV_ADMIN_TOKEN: "fictional-test-admin-token", DEV_ADMIN_EMAIL: ADMIN },
    jwks: async () => [], requireNoGps: true, allowedOrigins: [SITE],
  };
  return createApp(deps);
}
const login = (api: ReturnType<typeof createApp>, to: string, token = "fictional-test-admin-token") =>
  api.fetch(new Request(`https://api.example.test/api/admin/login?to=${encodeURIComponent(to)}`, { headers: token ? { "x-dev-token": token } : {} }));

test("login: after authentication the browser goes back to the admin panel on an allowed origin", async () => {
  const api = setupAccessLess();
  const r = await login(api, `${SITE}/admin?p=abc`);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), `${SITE}/admin?p=abc`);
  assert.equal((await login(api, "https://api.example.test/admin")).status, 302, "the API's own origin is allowed too");
});
test("login: no open redirect — foreign origins, junk and missing targets are refused; unauthenticated is 401", async () => {
  const api = setupAccessLess();
  for (const to of ["https://evil.example.test/admin", "javascript:alert(1)", "not a url", ""]) {
    const r = await login(api, to);
    assert.equal(r.status, 400, `refused: ${to}`);
    assert.equal(r.headers.get("location"), null);
  }
  assert.equal((await login(api, `${SITE}/admin`, "")).status, 401);
});
