// Ports: the domain code depends only on these interfaces. Adapters implement them for
// Cloudflare D1/R2 (apps/api/src/adapters) and for local test stand-ins (tests/support).
export interface Stmt { sql: string; params?: unknown[] }
export interface Db {
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  first<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  /** Atomic: all statements succeed or none do (D1 batch semantics). */
  batch(stmts: Stmt[]): Promise<void>;
}
export interface ObjectInfo { size: number; etag: string; sha256: string | null }
export interface ObjectStore {
  put(key: string, bytes: Uint8Array, opts?: { sha256?: string }): Promise<ObjectInfo>;
  head(key: string): Promise<ObjectInfo | null>;
  get(key: string): Promise<Uint8Array | null>;
  list(prefix: string): Promise<{ key: string; size: number }[]>;
  delete(key: string): Promise<void>;
  /**
   * Optional: SHA-256 of a stored object computed while streaming it, without holding the whole file in memory.
   * The R2 adapter implements it (Workers have 128 MB per isolate); callers fall back to get() + hash when absent.
   */
  sha256?(key: string): Promise<string | null>;
}
export interface MultipartStore {
  create(key: string): Promise<{ uploadId: string }>;
  uploadPart(key: string, uploadId: string, partNumber: number, bytes: Uint8Array): Promise<{ etag: string }>;
  complete(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<{ size: number; etag: string }>;
  abort(key: string, uploadId: string): Promise<void>;
}
export interface Clock { now(): Date }
export const systemClock: Clock = { now: () => new Date() };
export const iso = (c: Clock): string => c.now().toISOString();
export type Actor = string; // admin e-mail, or "system"
