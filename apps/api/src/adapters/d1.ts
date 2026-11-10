// Thin adapter: Cloudflare D1 -> the Db port. Structural types, so no Cloudflare package is needed to read or test the domain code.
// EXERCISED ONLY by the Workers-runtime tests (Level 1b, tests/workers). Not executable in plain Node.
import type { Db, Stmt } from "../ports.ts";
interface D1Prepared { bind(...v: unknown[]): D1Prepared; run(): Promise<{ meta: { changes: number } }>; all<T>(): Promise<{ results: T[] }>; first<T>(): Promise<T | null> }
export interface D1Like { prepare(sql: string): D1Prepared; batch(s: D1Prepared[]): Promise<unknown[]> }

export function d1Db(d1: D1Like): Db {
  const bind = (sql: string, params: unknown[] = []) => d1.prepare(sql).bind(...params.map((p) => (p === undefined ? null : p)));
  return {
    async run(sql, params) { const r = await bind(sql, params).run(); return { changes: r.meta.changes }; },
    async all<T>(sql: string, params?: unknown[]) { return (await bind(sql, params).all<T>()).results; },
    async first<T>(sql: string, params?: unknown[]) { return bind(sql, params).first<T>(); },
    async batch(stmts: Stmt[]) { await d1.batch(stmts.map((s) => bind(s.sql, s.params))); }, // D1 batch is atomic
  };
}
