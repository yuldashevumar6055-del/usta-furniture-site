import { isValidPasswordHash, sessionFromCookie, verifySession } from "./password.ts";

export class AuthError extends Error {
  code: string;
  constructor(code: string) { super(code); this.name = "AuthError"; this.code = code; }
}
export interface Jwk { kty: string; kid: string; n: string; e: string; alg?: string }
export interface AccessConfig { issuer: string; audience: string; allowedEmails: string[]; jwks: Jwk[] }

const EMAIL = /^[^\s@.]+(?:\.[^\s@.]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/i;
const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const normalizedEmails = (value: string): string[] => value.split(",").map((email) => email.trim().toLowerCase());
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const normalizedDevEmail = (value?: string): string => {
  const email = (value ?? "dev-admin@example.test").trim().toLowerCase();
  if (!EMAIL.test(email)) throw new Error("config: DEV_ADMIN_EMAIL must be a valid e-mail address");
  return email;
};

const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64u(s)));

/** Verifies a Cloudflare Access JWT: RS256 signature, key id, issuer, audience, expiry, not-before, and the e-mail allow-list. */
export async function verifyAccessJwt(token: string, cfg: AccessConfig, nowSec: number): Promise<{ email: string }> {
  const parts = token.split("."); if (parts.length !== 3) throw new AuthError("malformed_token");
  let header: { alg?: string; kid?: string }; let payload: { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string };
  try {
    const parsedHeader: unknown = json(parts[0]); const parsedPayload: unknown = json(parts[1]);
    if (!isRecord(parsedHeader) || !isRecord(parsedPayload)) throw new Error("JWT header and payload must be objects");
    header = parsedHeader; payload = parsedPayload;
  } catch { throw new AuthError("malformed_token"); }
  if (header.alg !== "RS256") throw new AuthError("bad_algorithm"); // rejects "none" and HMAC downgrade tricks
  if (!nonEmpty(header.kid)) throw new AuthError("unknown_key");
  const jwk = cfg.jwks.find((k) => k.kid === header.kid); if (!jwk) throw new AuthError("unknown_key");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  let ok: boolean;
  try { ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`)); }
  catch { throw new AuthError("bad_signature"); }
  if (!ok) throw new AuthError("bad_signature");
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= nowSec) throw new AuthError("expired");
  if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf))) throw new AuthError("malformed_token");
  if (typeof payload.nbf === "number" && payload.nbf > nowSec) throw new AuthError("not_yet_valid");
  if (payload.iss !== cfg.issuer) throw new AuthError("bad_issuer");
  if (!nonEmpty(payload.iss)) throw new AuthError("bad_issuer");
  const aud = Array.isArray(payload.aud) ? payload.aud : typeof payload.aud === "string" ? [payload.aud] : [];
  if (!aud.length || aud.some((item) => typeof item !== "string" || !item.trim())) throw new AuthError("bad_audience");
  if (!aud.includes(cfg.audience)) throw new AuthError("bad_audience");
  if (typeof payload.email !== "string" || !payload.email.trim()) throw new AuthError("no_email");
  const email = payload.email.toLowerCase();
  if (payload.email !== payload.email.trim() || !EMAIL.test(email)) throw new AuthError("no_email");
  if (!cfg.allowedEmails.map((e) => e.trim().toLowerCase()).includes(email)) throw new AuthError("not_allowed");
  return { email };
}

/** SESSION_SECRET (optional, 16+ characters): key for the login cookies of workshop accounts. Without it the key is
 * ADMIN_PASSWORD_HASH (password mode) or DEV_ADMIN_TOKEN (dev mode); then a new admin password also logs every workshop out. */
export interface AuthEnv { ENVIRONMENT?: string; AUTH_MODE?: string; ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string; ADMIN_EMAILS?: string; DEV_ADMIN_TOKEN?: string; DEV_ADMIN_EMAIL?: string; ADMIN_PASSWORD_HASH?: string; SESSION_SECRET?: string }

/** The name recorded in the audit log for actions made with the shared password. */
export const PASSWORD_ACTOR = "admin";

/** Called before authenticating requests. Only explicitly supported environment/mode pairs are accepted. */
export function assertSafeConfig(env: AuthEnv): void {
  if (env.ENVIRONMENT !== "development" && env.ENVIRONMENT !== "production") {
    throw new Error("config: ENVIRONMENT must be 'development' or 'production'");
  }
  if (env.AUTH_MODE !== "access" && env.AUTH_MODE !== "dev" && env.AUTH_MODE !== "password") {
    throw new Error("config: AUTH_MODE must be 'access', 'password' or 'dev'");
  }
  if (env.ENVIRONMENT === "production" && env.AUTH_MODE === "dev") {
    throw new Error("config: production requires Access or password authentication");
  }
  if (env.AUTH_MODE === "dev") {
    if (env.ENVIRONMENT !== "development") throw new Error("config: dev authentication is only allowed in development");
    if (!nonEmpty(env.DEV_ADMIN_TOKEN) || env.DEV_ADMIN_TOKEN.trim().length < 16) throw new Error("config: DEV_ADMIN_TOKEN must be at least 16 characters");
    normalizedDevEmail(env.DEV_ADMIN_EMAIL);
    return;
  }
  if (env.DEV_ADMIN_TOKEN !== undefined) throw new Error(`config: DEV_ADMIN_TOKEN must not be set in ${env.AUTH_MODE === "password" ? "password" : "Access"} mode`);
  if (env.AUTH_MODE === "password") {
    if (!isValidPasswordHash(env.ADMIN_PASSWORD_HASH)) throw new Error("config: ADMIN_PASSWORD_HASH is missing or malformed (run npm run admin:password)");
    return;
  }
  if (!nonEmpty(env.ACCESS_TEAM_DOMAIN) || env.ACCESS_TEAM_DOMAIN !== env.ACCESS_TEAM_DOMAIN.trim() || !HOSTNAME.test(env.ACCESS_TEAM_DOMAIN)) {
    throw new Error("config: ACCESS_TEAM_DOMAIN must be a hostname");
  }
  if (!nonEmpty(env.ACCESS_AUD) || env.ACCESS_AUD !== env.ACCESS_AUD.trim() || /\s/.test(env.ACCESS_AUD)) {
    throw new Error("config: ACCESS_AUD must be a non-empty audience");
  }
  if (!nonEmpty(env.ADMIN_EMAILS)) throw new Error("config: ADMIN_EMAILS must contain at least one e-mail");
  const emails = normalizedEmails(env.ADMIN_EMAILS);
  if (emails.some((email) => !EMAIL.test(email))) throw new Error("config: ADMIN_EMAILS contains an invalid e-mail");
}

const safeEqual = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function authenticate(req: { headers: { get(n: string): string | null } }, env: AuthEnv, deps: { jwks: () => Promise<Jwk[]>; nowSec: number }): Promise<{ email: string }> {
  assertSafeConfig(env);
  if (env.AUTH_MODE === "dev") {
    const t = req.headers.get("x-dev-token"); if (!t) throw new AuthError("missing_token");
    if (!safeEqual(t, env.DEV_ADMIN_TOKEN!)) throw new AuthError("bad_token");
    return { email: normalizedDevEmail(env.DEV_ADMIN_EMAIL) };
  }
  if (env.AUTH_MODE === "password") {
    const session = sessionFromCookie(req.headers.get("cookie"));
    if (!session) throw new AuthError("missing_token");
    if (!(await verifySession(session, env.ADMIN_PASSWORD_HASH!, deps.nowSec))) throw new AuthError("bad_token");
    return { email: PASSWORD_ACTOR };
  }
  const token = req.headers.get("cf-access-jwt-assertion"); if (!token) throw new AuthError("missing_token"); // x-dev-token is ignored in access mode
  return verifyAccessJwt(token, {
    issuer: `https://${env.ACCESS_TEAM_DOMAIN!.toLowerCase()}`,
    audience: env.ACCESS_AUD!,
    allowedEmails: normalizedEmails(env.ADMIN_EMAILS!),
    jwks: await deps.jwks(),
  }, deps.nowSec);
}
