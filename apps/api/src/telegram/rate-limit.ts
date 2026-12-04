import type { Db } from "../ports.ts";

export const INQUIRY_RATE_WINDOW_MS = 10 * 60 * 1000;
export const INQUIRY_RATE_MAX = 10;

export async function consumeInquiryRateLimit(db: Db, clientIdentity: string, nowMs: number): Promise<boolean> {
  return consumeRateLimit(db, clientIdentity, nowMs, INQUIRY_RATE_MAX);
}

/** Fixed 10-minute window counter in D1 (hashed identity, rows kept at most 20 minutes). Returns false once `max` is used up.
 *  Give each purpose its own identity prefix (for example "login:<ip>"), so the counters never mix. */
export async function consumeRateLimit(db: Db, clientIdentity: string, nowMs: number, max: number): Promise<boolean> {
  const windowStart = Math.floor(nowMs / INQUIRY_RATE_WINDOW_MS) * INQUIRY_RATE_WINDOW_MS;
  const expiresAt = windowStart + INQUIRY_RATE_WINDOW_MS * 2;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientIdentity));
  const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const bucket = `${hash}:${windowStart}`;

  await db.run("DELETE FROM inquiry_rate_limits WHERE expires_at <= ?", [nowMs]);
  const result = await db.run(
    `INSERT INTO inquiry_rate_limits (bucket, expires_at, hits) VALUES (?, ?, 1)
     ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1
     WHERE inquiry_rate_limits.hits < ?`,
    [bucket, expiresAt, max],
  );
  return result.changes === 1;
}
