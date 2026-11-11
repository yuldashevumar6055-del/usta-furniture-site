// LOCAL admin backend: the real API code (createApp) on this computer, with SQLite instead of Cloudflare D1
// and folders instead of R2. Nothing here talks to Cloudflare. Data lives in .local/ (ignored by git).
//
//   npm run admin:api        then open the printed http://localhost:3000/admin#token=... link
//
// Authentication is the API's own development mode (AUTH_MODE=dev): a random token is generated on every start
// and is only valid for this local server. It is never used in production (production uses Cloudflare Access).
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { createApp, runScheduled } from "../apps/api/src/index.ts";
import type { Deps } from "../apps/api/src/index.ts";
import { assertSafeConfig } from "../apps/api/src/auth/access.ts";
import { MIGRATIONS_DIR, openRaw, sqliteDb } from "../tests/support/sqlite-db.ts";
import { fileStore } from "./file-store.ts";

const PORT = Number(process.env.ADMIN_API_PORT ?? 8787);
const SITE = process.env.ADMIN_SITE_ORIGIN ?? "http://localhost:3000";
const DATA = join(import.meta.dirname, "..", ".local");
mkdirSync(DATA, { recursive: true });

// Each migration file runs once; the names of applied files are remembered (like `wrangler d1 migrations apply`).
const raw = openRaw(join(DATA, "admin-dev.sqlite"));
raw.exec("CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY)");
const applied = new Set((raw.prepare("SELECT name FROM _local_migrations").all() as { name: string }[]).map((r) => r.name));
for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
  if (applied.has(file)) continue;
  raw.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  raw.prepare("INSERT INTO _local_migrations (name) VALUES (?)").run(file);
  console.log(`applied migration ${file}`);
}

const token = process.env.ADMIN_DEV_TOKEN ?? randomBytes(18).toString("base64url");
const env = { ENVIRONMENT: "development", AUTH_MODE: "dev", DEV_ADMIN_TOKEN: token, DEV_ADMIN_EMAIL: "local-admin@example.test" };
assertSafeConfig(env);

const originals = fileStore(join(DATA, "r2", "originals"));
const deps: Deps = {
  db: sqliteDb(raw), originals, publicStore: fileStore(join(DATA, "r2", "public")), backup: fileStore(join(DATA, "r2", "backup")),
  clock: { now: () => new Date() }, newId: () => randomUUID(), env, jwks: async () => [], requireNoGps: true,
  allowedOrigins: [SITE],
};
const app = createApp(deps);

createServer(async (req, res) => {
  try {
    const url = `http://localhost:${PORT}${req.url ?? "/"}`;
    const hasBody = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const request = new Request(url, { method: req.method, headers, body: hasBody ? (Readable.toWeb(req) as ReadableStream) : undefined, duplex: "half" } as RequestInit);
    const response = await app.fetch(request);
    const outHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => { outHeaders[key] = value; });
    res.writeHead(response.status, outHeaders);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error("local admin server error", error instanceof Error ? error.message : error);
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "internal" }));
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Local admin API: http://localhost:${PORT}  (data in .local/, nothing is sent to Cloudflare)`);
  console.log(`Open the admin panel: ${SITE}/admin#token=${token}`);
});

// Housekeeping the Worker's cron would do (expired uploads, trash older than 30 days), once an hour.
setInterval(() => { runScheduled(deps).catch(() => undefined); }, 3_600_000).unref();
