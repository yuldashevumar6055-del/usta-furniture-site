import type { Actor, Clock, Db, Stmt } from "./ports.ts";
import { iso } from "./ports.ts";

const SECRET_KEY = /token|secret|password|authorization|cookie|api[_-]?key/i;
/** Never write secrets or free-text customer content into the audit log. */
export function safeDetails(d: Record<string, unknown> = {}): string {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) out[k] = SECRET_KEY.test(k) ? "[redacted]" : v;
  return JSON.stringify(out);
}
/** Returns a statement so callers can put it in the SAME atomic batch as the change it describes. */
export function auditStmt(clock: Clock, actor: Actor, action: string, entityType: string, entityId: string | null, details?: Record<string, unknown>): Stmt {
  return {
    sql: "INSERT INTO audit_log (at, actor, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)",
    params: [iso(clock), actor, action, entityType, entityId, safeDetails(details)],
  };
}
export async function listAudit(db: Db, limit = 100) {
  return db.all<{ id: number; at: string; actor: string; action: string; entity_type: string; entity_id: string | null; details: string }>(
    "SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", [Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, 200) : 100]);
}
