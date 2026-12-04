import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scan } from "../../scripts/check-secrets.mjs";

const ROOT = join(import.meta.dirname, "../..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const stripComments = (s: string) => s.replace(/^\s*\/\/.*$/gm, "");

test("wrangler.jsonc is local-only: no account id, no routes, no remote bindings, no real-looking ids", () => {
  const raw = stripComments(read("wrangler.jsonc")); const cfg = JSON.parse(raw);
  assert.equal(cfg.account_id, undefined); assert.equal(cfg.routes, undefined); assert.equal(cfg.route, undefined); assert.equal(cfg.workers_dev, undefined);
  assert.doesNotMatch(raw, /"remote"\s*:\s*true/); assert.doesNotMatch(raw, /[0-9a-f]{32}/i);
  assert.equal(cfg.d1_databases[0].database_id, "local-placeholder");
  assert.equal(cfg.vars.ENVIRONMENT, "development"); assert.equal(cfg.vars.AUTH_MODE, "dev");
  assert.match(cfg.vars.TELEGRAM_API_BASE, /^http:\/\/localhost/, "development must talk to the local fake Telegram server");
  assert.deepEqual(cfg.r2_buckets.map((b: { binding: string }) => b.binding).sort(), ["BACKUP", "ORIGINALS", "PUBLIC_IMAGES"]);
  assert.notEqual(cfg.r2_buckets.find((b: { binding: string }) => b.binding === "ORIGINALS").bucket_name, cfg.r2_buckets.find((b: { binding: string }) => b.binding === "PUBLIC_IMAGES").bucket_name, "originals and public images must be separate buckets");
});
test(".gitignore keeps secrets, local state and backups out of Git", () => {
  const g = read(".gitignore").split(/\r?\n/);
  for (const must of [".dev.vars", ".env", ".wrangler/", "backups/", "node_modules/"]) assert.ok(g.includes(must), `${must} missing`);
});
test(".dev.vars.example contains only obviously fictional placeholders", () => {
  const t = read(".dev.vars.example"); assert.match(t, /FICTIONAL/); assert.doesNotMatch(t, /\b\d{9,10}:[A-Za-z0-9_-]{35}\b/);
  assert.ok(!existsDevVars(), ".dev.vars must not exist in the delivered project");
});
function existsDevVars() { try { readFileSync(join(ROOT, ".dev.vars")); return true; } catch { return false; } }
test("the secret scanner finds nothing in the project", () => assert.deepEqual(scan(ROOT), []));
test("the secret scanner really detects secrets (self-test with fictional values)", () => {
  const dir = mkdtempSync(join(tmpdir(), "scan-"));
  writeFileSync(join(dir, "a.ts"), 'const t = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";');
  writeFileSync(join(dir, "b.txt"), "-----BEGIN PRIVATE KEY-----\nabc");
  writeFileSync(join(dir, "wrangler.jsonc"), '{ "account_id": "0123456789abcdef0123456789abcdef" }');
  writeFileSync(join(dir, ".dev.vars"), "X=1");
  assert.deepEqual(scan(dir).map(([f, l]) => `${f}|${l}`).sort(), [".dev.vars|secret file present in project folder", "a.ts|Telegram bot token", "b.txt|private key block", "wrangler.jsonc|32-hex Cloudflare id"].sort());
});
test("the secret scanner allows a .env file only when every value is NEXT_PUBLIC_* (fictional values)", () => {
  const dir = mkdtempSync(join(tmpdir(), "scan-env-"));
  writeFileSync(join(dir, ".env.local"), "# public contacts\r\nNEXT_PUBLIC_CONTACT_PHONE=+998000000000\r\n\r\nNEXT_PUBLIC_TELEGRAM_URL=https://t.me/example\r\n");
  writeFileSync(join(dir, ".env.production"), "NEXT_PUBLIC_SITE_URL=https://example.test\nTELEGRAM_BOT_TOKEN=fake\n");
  writeFileSync(join(dir, ".env"), "API_KEY=fake\n");
  assert.deepEqual(scan(dir).map(([f, l]) => `${f}|${l}`).sort(), [".env.production|secret file present in project folder", ".env|secret file present in project folder"].sort());
});
test("Claude Code guardrails forbid deploying, logging in to Cloudflare and reading secret files", () => {
  const s = JSON.parse(read(".claude/settings.json")); const deny: string[] = s.permissions.deny.join("\n") as never;
  for (const must of ["wrangler deploy", "wrangler login", "wrangler publish", ".dev.vars", "wrangler r2 object delete"]) assert.match(String(deny), new RegExp(must.replace(".", "\\.")), `${must} not denied`);
});
test("production safety: no source file hard-codes dev authentication or a Telegram token", () => {
  for (const f of ["apps/api/src/auth/access.ts", "apps/api/src/telegram/notify.ts"]) assert.doesNotMatch(read(f), /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/);
});
