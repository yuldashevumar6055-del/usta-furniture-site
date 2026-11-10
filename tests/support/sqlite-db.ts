// Local stand-in for D1: D1 is SQLite, so Node's built-in SQLite runs the real migrations.
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db, Stmt } from "../../apps/api/src/ports.ts";

export const MIGRATIONS_DIR = join(import.meta.dirname, "../../migrations");

export function openRaw(path = ":memory:"): DatabaseSync {
  const raw = new DatabaseSync(path);
  raw.exec("PRAGMA foreign_keys = ON");
  return raw;
}
export function applyMigrations(raw: DatabaseSync, dir = MIGRATIONS_DIR): string[] {
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) raw.exec(readFileSync(join(dir, f), "utf8"));
  return files;
}
export function sqliteDb(raw: DatabaseSync): Db {
  const p = (a?: unknown[]) => (a ?? []) as never[];
  return {
    async run(sql, params) { const r = raw.prepare(sql).run(...p(params)); return { changes: Number(r.changes) }; },
    async all(sql, params) { return raw.prepare(sql).all(...p(params)) as never; },
    async first(sql, params) { return (raw.prepare(sql).get(...p(params)) ?? null) as never; },
    async batch(stmts: Stmt[]) {
      raw.exec("BEGIN");
      try { for (const s of stmts) raw.prepare(s.sql).run(...p(s.params)); raw.exec("COMMIT"); }
      catch (e) { raw.exec("ROLLBACK"); throw e; }
    },
  };
}
export function freshDb() {
  const raw = openRaw();
  applyMigrations(raw);
  return { raw, db: sqliteDb(raw) };
}
