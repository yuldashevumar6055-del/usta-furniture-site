export class AuthError extends Error {
  code: string;
  constructor(code: string) { super(code); this.name = "AuthError"; this.code = code; }
}
export interface Jwk { kty: string; kid: string; n: string; e: string; alg?: string }
export interface AccessConfig { issuer: string; audience: string; allowedEmails: string[]; jwks: Jwk[] }

const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64u(s)));

/** Verifies a Cloudflare Access JWT: RS256 signature, key id, issuer, audience, expiry, not-before, and the e-mail allow-list. */
export async function verifyAccessJwt(token: string, cfg: AccessConfig, nowSec: number): Promise<{ email: string }> {
  const parts = token.split("."); if (parts.length !== 3) throw new AuthError("malformed_token");
  let header: { alg?: string; kid?: string }; let payload: { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string };
  try { header = json(parts[0]); payload = json(parts[1]); } catch { throw new AuthError("malformed_token"); }
  if (header.alg !== "RS256") throw new AuthError("bad_algorithm"); // rejects "none" and HMAC downgrade tricks
  const jwk = cfg.jwks.find((k) => k.kid === header.kid); if (!jwk) throw new AuthError("unknown_key");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new AuthError("bad_signature");
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) throw new AuthError("expired");
  if (typeof payload.nbf === "number" && payload.nbf > nowSec) throw new AuthError("not_yet_valid");
  if (payload.iss !== cfg.issuer) throw new AuthError("bad_issuer");
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(cfg.audience)) throw new AuthError("bad_audience");
  const email = payload.email?.toLowerCase(); if (!email) throw new AuthError("no_email");
  if (!cfg.allowedEmails.map((e) => e.toLowerCase()).includes(email)) throw new AuthError("not_allowed");
  return { email };
}

export interface AuthEnv { ENVIRONMENT?: string; AUTH_MODE?: string; ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string; ADMIN_EMAILS?: string; DEV_ADMIN_TOKEN?: string; DEV_ADMIN_EMAIL?: string }

/** Called at startup. Dev authentication can NEVER be active in production. */
export function assertSafeConfig(env: AuthEnv): void {
  const prod = env.ENVIRONMENT === "production";
  if (env.AUTH_MODE === "access") {
    if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.ADMIN_EMAILS) throw new Error("config: access mode needs ACCESS_TEAM_DOMAIN, ACCESS_AUD and ADMIN_EMAILS");
    if (prod && env.DEV_ADMIN_TOKEN) throw new Error("config: DEV_ADMIN_TOKEN must not be set in production");
  } else if (env.AUTH_MODE === "dev") {
    if (prod) throw new Error("config: dev authentication is forbidden in production");
    if (!env.DEV_ADMIN_TOKEN || env.DEV_ADMIN_TOKEN.length < 16) throw new Error("config: DEV_ADMIN_TOKEN must be at least 16 characters");
  } else throw new Error("config: AUTH_MODE must be 'access' or 'dev'");
}

const safeEqual = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function authenticate(req: { headers: { get(n: string): string | null } }, env: AuthEnv, deps: { jwks: () => Promise<Jwk[]>; nowSec: number }): Promise<{ email: string }> {
  assertSafeConfig(env);
  if (env.AUTH_MODE === "dev") {
    const t = req.headers.get("x-dev-token"); if (!t) throw new AuthError("missing_token");
    if (!safeEqual(t, env.DEV_ADMIN_TOKEN!)) throw new AuthError("bad_token");
    return { email: env.DEV_ADMIN_EMAIL ?? "dev-admin@example.test" };
  }
  const token = req.headers.get("cf-access-jwt-assertion"); if (!token) throw new AuthError("missing_token"); // x-dev-token is ignored in access mode
  return verifyAccessJwt(token, { issuer: `https://${env.ACCESS_TEAM_DOMAIN}`, audience: env.ACCESS_AUD!, allowedEmails: env.ADMIN_EMAILS!.split(","), jwks: await deps.jwks() }, deps.nowSec);
}
