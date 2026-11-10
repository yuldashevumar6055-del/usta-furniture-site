import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { adminMessages, isKnownCode, messageForCode, normalizeCode, t } from "../../packages/shared/src/admin-messages.ts";

const API = join(import.meta.dirname, "../../apps/api/src");
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".ts") ? [join(d, e.name)] : []));

test("Uzbek and Russian dictionaries have exactly the same keys and no empty values", () => {
  const u = Object.keys(adminMessages.uz).sort(), r = Object.keys(adminMessages.ru).sort(); assert.deepEqual(u, r);
  for (const l of ["uz", "ru"] as const) for (const [k, v] of Object.entries(adminMessages[l])) assert.ok(v.trim().length > 0, `${l}:${k} is empty`);
});
test("Uzbek texts use Latin script with the correct letters: no Cyrillic, and oʻ/gʻ/eʼ written with ʻ (U+02BB) / ʼ (U+02BC), never ' ’ ‘", () => {
  for (const [k, v] of Object.entries(adminMessages.uz)) {
    assert.doesNotMatch(v, /[\u0400-\u04FF]/, `${k} contains Cyrillic`);
    assert.doesNotMatch(v, /[A-Za-z]['\u2018\u2019`][A-Za-z]/, `${k} uses a wrong apostrophe inside a word`);
  }
  assert.ok(Object.values(adminMessages.uz).some((v) => v.includes("\u02BB")) && Object.values(adminMessages.uz).some((v) => v.includes("\u02BC")));
});
test("Russian texts are Cyrillic", () => { for (const [k, v] of Object.entries(adminMessages.ru)) assert.match(v, /[\u0400-\u04FF]/, `${k} has no Cyrillic`); });
test("placeholders {n} are present in both languages and filled in", () => {
  assert.equal(t("uz", "project.originals_pending", { n: 3 }), "Kutilayotgan asl nusxalar: 3"); assert.equal(t("ru", "project.originals_pending", { n: 3 }), "Ожидают оригиналов: 3");
});
test("EVERY error code returned by the backend has a message in both languages", () => {
  // Exact syntactic patterns where the backend returns a code to the UI (not a loose scan, so unrelated strings are not flagged).
  const patterns = [/reason: "([a-z0-9_]+)"/g, /reasons: \["([a-z0-9_]+)"/g, /reasons\.push\("([a-z0-9_]+)"/g, /AuthError\("([a-z0-9_]+)"/g, /\bfail\([^"\n;]*"([a-z0-9_]+)"/g, /\babort\("([a-z0-9_]+)"/g, /\be\.push\("([a-z0-9_]+)"/g];
  const codes = new Set<string>();
  for (const f of walk(API)) { const src = readFileSync(f, "utf8"); for (const re of patterns) for (const m of src.matchAll(re)) codes.add(m[1]); }
  const notCodes = new Set(["pending", "blocked"]); // internal notification states passed to a local helper named fail()
  assert.ok(codes.size > 40, `expected to find many codes, found ${codes.size}`);
  const unknown = [...codes].filter((c) => !notCodes.has(c) && !isKnownCode(c)).sort();
  assert.deepEqual(unknown, [], `codes without messages: ${unknown.join(", ")}`);
  for (const c of ["checksum_mismatch", "part_7_md5_mismatch", "session_open", "already_stored", "job_running", "gps_present", "not_allowed"]) for (const l of ["uz", "ru"] as const) assert.ok(messageForCode(l, c).length > 3, `${l}:${c}`);
  assert.equal(normalizeCode("part_12_md5_mismatch"), "part_md5_mismatch");
});
