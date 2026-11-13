// Fails (exit 1) if anything that looks like a real secret is found in tracked-style files.
// Run automatically by `npm test` via tests/static/config.test.ts. Also run it before every commit.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
// fileURLToPath (not URL.pathname): handles Windows drive letters, spaces and Cyrillic folder names correctly.
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["node_modules", ".git", ".wrangler", ".cloudflare", ".next", "backups", "tests"]); // tests contain deliberately fake tokens
const PATTERNS = [
  ["Telegram bot token", /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/],
  ["Cloudflare API token", /\b[A-Za-z0-9_-]{40}\b(?=.*cloudflare)/i],
  ["private key block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["AWS-style access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["32-hex Cloudflare id", /(?:account_id|database_id|zone_id)["']?\s*[:=]\s*["']?[0-9a-f]{32}\b/i],
  ["bearer token", /\bBearer\s+[A-Za-z0-9._-]{30,}/],
  ["password assignment", /\b(?:password|passwd|secret)\s*[:=]\s*["'][^"'\s]{8,}["']/i],
];
const ALLOWED_FILES = new Set([".dev.vars.example", ".env.example"]);
// A Next.js .env file that holds only NEXT_PUBLIC_* values is not secret: those values are built into the public
// pages anyway (e.g. the contact phone and Telegram link in apps/web/.env.local). Any other line makes it a secret file.
const PUBLIC_ONLY_LINE = /^NEXT_PUBLIC_[A-Z0-9_]+=/;
function isPublicOnlyEnv(path) {
  const lines = readFileSync(path, "utf8").replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  return lines.every((l) => PUBLIC_ONLY_LINE.test(l));
}
export function scan(root = ROOT) {
  const hits = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue;
      const p = join(dir, name); const st = statSync(p);
      if (st.isDirectory()) { walk(p); continue; }
      if (st.size > 2_000_000 || /\.(png|jpe?g|webp|zip|ico)$/i.test(name)) continue;
      const rel = relative(root, p).replaceAll("\\", "/");
      if (name === ".dev.vars" || /^\.env(\.|$)/.test(name) && !ALLOWED_FILES.has(name) && !isPublicOnlyEnv(p)) hits.push([rel, "secret file present in project folder"]);
      if (ALLOWED_FILES.has(name)) continue;
      const text = readFileSync(p, "utf8");
      for (const [label, re] of PATTERNS) if (re.test(text)) hits.push([rel, label]);
    }
  };
  walk(root); return hits;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const hits = scan();
  if (hits.length) { console.error("Possible secrets found:"); for (const [f, l] of hits) console.error(`  ${f}: ${l}`); process.exit(1); }
  console.log("No secrets found.");
}
