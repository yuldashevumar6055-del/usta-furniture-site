// One shared admin password (AUTH_MODE=password).
//
// * The password itself is never stored. The Worker secret ADMIN_PASSWORD_HASH holds
//   "pbkdf2-sha256:<iterations>:<salt hex>:<hash hex>", made by scripts/set-admin-password.mjs.
// * After a correct password the browser gets a signed session cookie (HttpOnly, Secure, SameSite=Strict, 30 days).
//   Its signing key is derived from ADMIN_PASSWORD_HASH, so changing the password ends every existing session at once.
// * Login attempts are rate limited by the caller (index.ts), and every state-changing admin request still needs an
//   allowed Origin, which together with SameSite=Strict protects against requests sent by other sites.
// Iterations are kept modest because Workers Free allows about 10 ms CPU per request; the format records the count,
// so it can be raised later (new hash) without a code change.

export const SESSION_COOKIE = "usta_admin";
export const SESSION_SECONDS = 30 * 86400;
export const MIN_PASSWORD_LENGTH = 10;
export const DEFAULT_ITERATIONS = 10_000;
const MAX_ITERATIONS = 1_000_000;
const HASH_FORMAT = /^pbkdf2-sha256:(\d{4,7}):([0-9a-f]{32,128}):([0-9a-f]{64})$/;

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
const safeEqual = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export function isValidPasswordHash(value: string | undefined): boolean {
  const m = value?.match(HASH_FORMAT);
  return !!m && Number(m[1]) >= 1000 && Number(m[1]) <= MAX_ITERATIONS;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as Uint8Array<ArrayBuffer>, iterations }, key, 256));
}

/** Makes the value for ADMIN_PASSWORD_HASH. */
export async function hashPassword(password: string, iterations = DEFAULT_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256:${iterations}:${hex(salt)}:${await pbkdf2(password, salt, iterations)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const m = stored.match(HASH_FORMAT);
  if (!m || password.length === 0 || password.length > 256) return false;
  return safeEqual(await pbkdf2(password, fromHex(m[2]), Number(m[1])), m[3]);
}

async function sessionKey(stored: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest("SHA-256", enc.encode(`usta-admin-session|${stored}`));
  return crypto.subtle.importKey("raw", material, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
async function signature(stored: string, payload: string): Promise<string> {
  return hex(await crypto.subtle.sign("HMAC", await sessionKey(stored), enc.encode(payload)));
}

/** Session token "v1.<expiry seconds>.<HMAC>". */
export async function createSession(stored: string, nowSec: number): Promise<string> {
  const payload = `v1.${nowSec + SESSION_SECONDS}`;
  return `${payload}.${await signature(stored, payload)}`;
}

export async function verifySession(token: string, stored: string, nowSec: number): Promise<boolean> {
  const m = token.match(/^(v1\.(\d{1,12}))\.([0-9a-f]{64})$/);
  if (!m || Number(m[2]) <= nowSec || Number(m[2]) > nowSec + SESSION_SECONDS) return false;
  return safeEqual(await signature(stored, m[1]), m[3]);
}

export function sessionFromCookie(header: string | null): string | null {
  for (const part of (header ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=");
  }
  return null;
}

export const sessionCookie = (token: string) => `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`;
export const clearedSessionCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
