import type { Actor, Clock, Db, MultipartStore, ObjectStore } from "./ports.ts";
import { systemClock } from "./ports.ts";
import { AuthError, authenticate } from "./auth/access.ts";
import type { AuthEnv, Jwk } from "./auth/access.ts";
import { createProject, deleteProject, listPublic, publishProject, restoreProject, unpublishProject, updateProject, purgeExpiredTrash } from "./projects/service.ts";
import { getImage, registerImage, uploadOriginalSingle, uploadVariant } from "./uploads/images.ts";
import { completeMultipart, expireStaleSessions, initMultipart, putPart, sessionState } from "./uploads/multipart.ts";
import { enqueueScheduledAudits, requestVerification } from "./integrity/verifier.ts";
import type { VerificationDispatcher } from "./integrity/verifier.ts";
import { createInquiry, findInquiryByRequestId, processOutbox, validateInquiry } from "./telegram/notify.ts";
import type { TelegramConfig } from "./telegram/notify.ts";
import { consumeInquiryRateLimit, INQUIRY_RATE_WINDOW_MS } from "./telegram/rate-limit.ts";
import { listAudit } from "./audit.ts";
import { messageForCode } from "../../../packages/shared/src/admin-messages.ts";
import { d1Db } from "./adapters/d1.ts";
import type { D1Like } from "./adapters/d1.ts";
import { r2Store } from "./adapters/r2.ts";
import type { R2Like } from "./adapters/r2.ts";
import { HttpInputError, readBinaryBody, readJsonObject } from "./http/body.ts";
import { MAX_MULTIPART_PART_BYTES, MAX_ORIGINAL_BYTES, MAX_SINGLE_UPLOAD_BYTES, MAX_VARIANT_BYTES } from "./uploads/validate.ts";
import { MIN_PART_SIZE } from "./integrity/rules.ts";
import type { NewProject, Translations } from "./projects/service.ts";

export interface Deps {
  db: Db; originals: ObjectStore & MultipartStore; publicStore: ObjectStore; clock: Clock; newId: () => string;
  env: AuthEnv; jwks: () => Promise<Jwk[]>; telegram?: TelegramConfig; requireNoGps: boolean; dispatcher?: VerificationDispatcher;
  background?: (p: Promise<unknown>) => Promise<unknown> | void;
}
const STATUS: Record<string, number> = { not_found: 404, no_session: 404, already_queued: 409, already_stored: 409, publish_blocked: 409 };
const INQUIRY_JSON_LIMIT = 16 * 1024;
const ADMIN_JSON_LIMIT = 256 * 1024;
const SMALL_JSON_LIMIT = 4 * 1024;
const MAX_TRANSLATIONS = 10;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const invalidRequest = (): never => { throw new HttpInputError(400, "request_invalid"); };
function onlyFields(body: Record<string, unknown>, allowed: string[]): void {
  if (Object.keys(body).some((key) => !allowed.includes(key))) invalidRequest();
}
function stringField(value: unknown, min: number, max: number, pattern?: RegExp): string {
  if (typeof value !== "string" || value.trim().length < min || value.length > max || (pattern && !pattern.test(value))) return invalidRequest();
  return value;
}
function optionalString(value: unknown, max: number): string | undefined {
  if (value === undefined) return undefined;
  return stringField(value, 1, max);
}
function integerField(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) return invalidRequest();
  return value;
}
function translationsField(value: unknown): Translations {
  if (!isRecord(value)) return invalidRequest();
  const entries = Object.entries(value);
  if (entries.length < 1 || entries.length > MAX_TRANSLATIONS) return invalidRequest();
  const translations: Translations = {};
  for (const [locale, raw] of entries) {
    if (!/^[a-z]{2}(?:-[a-z]{2})?$/i.test(locale) || !isRecord(raw)) return invalidRequest();
    onlyFields(raw, ["title", "description"]);
    translations[locale] = {
      title: stringField(raw.title, 1, 200),
      description: stringField(raw.description, 1, 10_000),
    };
  }
  return translations;
}
function createProjectBody(body: Record<string, unknown>): Omit<NewProject, "id"> & { id?: string } {
  onlyFields(body, ["id", "categoryId", "slug", "year", "featured", "translations"]);
  const id = body.id === undefined ? undefined : stringField(body.id, 1, 64, /^[\w-]+$/);
  const categoryId = integerField(body.categoryId, 1, Number.MAX_SAFE_INTEGER);
  const slug = stringField(body.slug, 1, 120, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  const year = body.year === undefined ? undefined : body.year === null ? null : integerField(body.year, 1800, 2100);
  if (body.featured !== undefined && typeof body.featured !== "boolean") return invalidRequest();
  return { id, categoryId, slug, year, featured: body.featured, translations: translationsField(body.translations) };
}
function patchProjectBody(body: Record<string, unknown>): Parameters<typeof updateProject>[4] {
  onlyFields(body, ["categoryId", "slug", "year", "featured", "translations"]);
  if (!Object.keys(body).length) return invalidRequest();
  const patch: Parameters<typeof updateProject>[4] = {};
  if (body.categoryId !== undefined) patch.categoryId = integerField(body.categoryId, 1, Number.MAX_SAFE_INTEGER);
  if (body.slug !== undefined) patch.slug = stringField(body.slug, 1, 120, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  if (body.year !== undefined) patch.year = body.year === null ? null : integerField(body.year, 1800, 2100);
  if (body.featured !== undefined) {
    if (typeof body.featured !== "boolean") return invalidRequest();
    patch.featured = body.featured;
  }
  if (body.translations !== undefined) patch.translations = translationsField(body.translations);
  return patch;
}
function registerImageBody(body: Record<string, unknown>) {
  onlyFields(body, ["id", "projectId", "name", "size", "sha256", "kind", "position"]);
  const id = optionalString(body.id, 64);
  const projectId = stringField(body.projectId, 1, 64, /^[\w-]+$/);
  const name = stringField(body.name, 1, 255);
  const size = integerField(body.size, 1, MAX_ORIGINAL_BYTES);
  const sha256 = stringField(body.sha256, 64, 64, /^[a-f0-9]{64}$/i);
  if (body.kind !== "single" && body.kind !== "multipart") return invalidRequest();
  if (body.kind === "single" && size > MAX_SINGLE_UPLOAD_BYTES) return invalidRequest();
  const position = body.position === undefined ? undefined : integerField(body.position, 0, 10_000);
  return { id, projectId, name, size, sha256, kind: body.kind, position };
}
function inquiryBody(body: Record<string, unknown>) {
  onlyFields(body, ["clientRequestId", "name", "phone", "message", "lang", "projectId", "website"]);
  const clientRequestId = stringField(body.clientRequestId, 8, 64);
  const name = body.name === undefined ? undefined : stringField(body.name, 0, 100);
  const phone = body.phone === undefined ? undefined : stringField(body.phone, 0, 32);
  const message = body.message === undefined ? undefined : stringField(body.message, 0, 2000);
  const lang = body.lang === undefined ? undefined : stringField(body.lang, 1, 8);
  const projectId = body.projectId === undefined || body.projectId === null ? body.projectId : stringField(body.projectId, 1, 64, /^[\w-]+$/);
  const website = body.website === undefined ? undefined : stringField(body.website, 0, 200);
  return { clientRequestId, name, phone, message, lang, projectId, website };
}
function parseLimit(params: URLSearchParams, defaultValue: number, maximum: number): number {
  const values = params.getAll("limit");
  if (values.length > 1) return invalidRequest();
  if (!values.length) return defaultValue;
  const value = values[0];
  if (!/^\d+$/.test(value)) return invalidRequest();
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > maximum) return invalidRequest();
  return limit;
}
function singleParameter(params: URLSearchParams, name: string): string | undefined {
  const values = params.getAll(name);
  if (values.length > 1) return invalidRequest();
  return values[0];
}
function onlyParameters(params: URLSearchParams, allowed: string[]): void {
  for (const key of params.keys()) if (!allowed.includes(key)) invalidRequest();
}

/** The whole HTTP API as a function of its dependencies: the same code runs in tests (Node) and in the Worker. */
export function createApp(d: Deps) {
  return {
    async fetch(req: Request): Promise<Response> {
      const lang = req.headers.get("x-lang") === "ru" ? "ru" : "uz";
      const url = new URL(req.url); const p = url.pathname; const m = req.method;
      const isAdmin = p.startsWith("/api/admin/");
      const out = (status: number, body: unknown, extraHeaders: Record<string, string> = {}) => new Response(JSON.stringify(body), {
        status, headers: { "content-type": "application/json", ...(isAdmin ? { "cache-control": "no-store" } : {}), ...extraHeaders },
      });
      const fail = (code: string, status?: number) => out(status ?? STATUS[code] ?? (code.startsWith("already_") ? 409 : 422), { error: code, message: messageForCode(lang, code) });
      try {
        if (m === "GET" && p === "/health") return out(200, { ok: true, environment: d.env.ENVIRONMENT ?? "unknown" });
        if (m === "POST" && p === "/api/public/inquiries") {
          const body = inquiryBody(await readJsonObject(req, INQUIRY_JSON_LIMIT));
          if (body.website) {
            await createInquiry(d.db, d.clock, body, d.newId);
            return out(200, {});
          }
          const errors = validateInquiry(body);
          if (errors.length) return out(422, { errors: errors.map((code) => ({ error: code, message: messageForCode(lang, code) })) });
          const existing = await findInquiryByRequestId(d.db, body.clientRequestId);
          if (existing) return out(200, { id: existing });
          const identity = req.headers.get("cf-connecting-ip")?.trim() || (d.env.ENVIRONMENT === "development" ? "local-development" : "");
          if (!identity) return out(503, { error: "temporarily_unavailable", message: messageForCode(lang, "temporarily_unavailable") });
          const nowMs = d.clock.now().getTime();
          const allowed = await consumeInquiryRateLimit(d.db, identity, nowMs);
          if (!allowed) {
            const retryAfter = Math.max(1, Math.ceil((INQUIRY_RATE_WINDOW_MS - nowMs % INQUIRY_RATE_WINDOW_MS) / 1000));
            return out(429, { error: "rate_limited", message: messageForCode(lang, "rate_limited") }, { "retry-after": String(retryAfter) });
          }
          const r = await createInquiry(d.db, d.clock, body, d.newId);
          if (!r.ok) return out(422, { errors: r.errors.map((c) => ({ error: c, message: messageForCode(lang, c) })) });
          if (d.telegram && !r.discarded && !r.duplicate) {
            const task = processOutbox(d.db, d.clock, d.telegram).catch((error: unknown) => {
              console.error("telegram_outbox_failed", error instanceof Error ? error.name : "unknown");
            });
            await (d.background ? d.background(task) : task);
          }
          return out(r.duplicate ? 200 : 201, { id: r.discarded ? undefined : r.id });
        }
        if (m === "GET" && p === "/api/public/projects") {
          onlyParameters(url.searchParams, ["lang", "category", "limit"]);
          const requestedLocale = singleParameter(url.searchParams, "lang");
          const locale = requestedLocale ?? "uz";
          if (locale !== "uz" && locale !== "ru") invalidRequest();
          const category = singleParameter(url.searchParams, "category");
          if (category !== undefined) stringField(category, 1, 64, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
          const rows = await listPublic(d.db, { locale, categorySlug: category, limit: parseLimit(url.searchParams, 24, 60) });
          return out(200, { projects: rows });
        }
        if (!p.startsWith("/api/admin/")) return out(404, { error: "not_found" });

        let actor: Actor;
        try { actor = (await authenticate(req, d.env, { jwks: d.jwks, nowSec: Math.floor(d.clock.now().getTime() / 1000) })).email; }
        catch (e) { if (e instanceof AuthError) return fail("auth_denied", 401); throw e; }

        const json = (maxBytes = ADMIN_JSON_LIMIT) => readJsonObject(req, maxBytes);
        let g: RegExpMatchArray | null;
        if (m === "POST" && p === "/api/admin/projects") { const b = createProjectBody(await json()); const id = b.id ?? d.newId(); await createProject(d.db, d.clock, actor, { ...b, id }); return out(201, { id }); }
        if ((g = p.match(/^\/api\/admin\/projects\/([\w-]+)(?:\/(restore|publish|unpublish))?$/))) {
          const [, id, action] = g;
          if (m === "PATCH" && !action) { await updateProject(d.db, d.clock, actor, id, patchProjectBody(await json())); return out(200, { ok: true }); }
          if (m === "DELETE" && !action) { await deleteProject(d.db, d.clock, actor, id); return out(200, { ok: true }); }
          if (m === "POST" && action === "restore") { await restoreProject(d.db, d.clock, actor, id); return out(200, { ok: true }); }
          if (m === "POST" && action === "unpublish") { await unpublishProject(d.db, d.clock, actor, id); return out(200, { ok: true }); }
          if (m === "POST" && action === "publish") { const r = await publishProject(d.db, d.clock, actor, id); return r.ok ? out(200, { ok: true }) : out(409, { error: "publish_blocked", reasons: r.reasons.map((c) => ({ error: c, message: messageForCode(lang, c) })) }); }
        }
        if (m === "POST" && p === "/api/admin/images") { const b = registerImageBody(await json(SMALL_JSON_LIMIT)); const id = b.id ?? d.newId(); await registerImage(d.db, d.clock, actor, { ...b, id }); return out(201, { id }); }
        if ((g = p.match(/^\/api\/admin\/images\/([\w-]+)(?:\/(original|multipart|complete|verify|variants\/([^/]+)))?$/))) {
          const [, id, action, width] = g;
          if (m === "GET" && !action) { const r = await getImage(d.db, id); return r ? out(200, { id: r.id, upload: r.upload_status, integrity: r.integrity_status, integrityMethod: r.integrity_method, backup: r.backup_status }) : fail("not_found"); }
          if (m === "PUT" && action === "original") { const r = await uploadOriginalSingle({ db: d.db, clock: d.clock, originals: d.originals, actor, imageId: id, bytes: await readBinaryBody(req, MAX_SINGLE_UPLOAD_BYTES), requireNoGps: d.requireNoGps }); return r.ok ? out(200, { ok: true }) : fail(r.reason); }
          if (m === "POST" && action === "multipart") {
            const body = await json(SMALL_JSON_LIMIT);
            onlyFields(body, ["partSize"]);
            const partSize = body.partSize === undefined ? undefined : integerField(body.partSize, MIN_PART_SIZE, MAX_MULTIPART_PART_BYTES);
            const sessionId = d.newId(); const r = await initMultipart({ db: d.db, clock: d.clock, store: d.originals, actor, sessionId, imageId: id, partSize });
            return r.ok ? out(201, { sessionId, totalParts: r.totalParts, partSize: r.partSize }) : fail(r.reason);
          }
          if (m === "GET" && action === "multipart") { const s = await sessionState(d.db, id); return s ? out(200, { sessionId: s.session.id, state: s.session.state, done: s.done, missing: s.missing, expiresAt: s.session.expires_at }) : fail("no_session"); }
          if (m === "POST" && action === "complete") { const jobId = d.newId(); const r = await completeMultipart({ db: d.db, clock: d.clock, store: d.originals, actor, imageId: id, jobId }); if (!r.ok) return fail(r.reason); await d.dispatcher?.dispatch(jobId); return out(200, { ok: true, verificationJobId: jobId }); }
          if (m === "POST" && action === "verify") { const jobId = d.newId(); const r = await requestVerification(d.db, d.clock, actor, jobId, id, "verify_now"); if (!r.ok) return fail(r.reason); await d.dispatcher?.dispatch(jobId); return out(202, { jobId }); }
          if (m === "PUT" && width) {
            const variantWidth = Number(width);
            if (!Number.isSafeInteger(variantWidth) || variantWidth < 1 || variantWidth > 8192) invalidRequest();
            const sha = req.headers.get("x-sha256") ?? "";
            const r = await uploadVariant({ db: d.db, clock: d.clock, publicStore: d.publicStore, actor, imageId: id, width: variantWidth, bytes: await readBinaryBody(req, MAX_VARIANT_BYTES), sha256: sha });
            return r.ok ? out(200, { ok: true }) : fail(r.reason);
          }
        }
        if ((g = p.match(/^\/api\/admin\/uploads\/([\w-]+)\/parts\/(\d+)$/)) && m === "PUT") {
          const r = await putPart({ db: d.db, clock: d.clock, store: d.originals, sessionId: g[1], partNumber: Number(g[2]), bytes: await readBinaryBody(req, MAX_MULTIPART_PART_BYTES), clientMd5: req.headers.get("x-part-md5") ?? "", requireNoGps: d.requireNoGps });
          return r.ok ? out(200, { ok: true }) : fail(r.reason);
        }
        if (m === "GET" && p === "/api/admin/audit") {
          onlyParameters(url.searchParams, ["limit"]);
          return out(200, { entries: await listAudit(d.db, parseLimit(url.searchParams, 100, 200)) });
        }
        return out(404, { error: "not_found" });
      } catch (e) {
        if (e instanceof HttpInputError) return fail(e.code, e.status);
        return out(500, { error: "internal", message: messageForCode(lang, "generic") }); // details are never sent to the browser
      }
    },
  };
}

/** Scheduled housekeeping (cron). Safe to run often: every step is idempotent and lease-protected. */
export async function runScheduled(d: Deps) {
  const r = { sent: 0, expired: 0, audits: 0, purged: 0 };
  if (d.telegram) r.sent = (await processOutbox(d.db, d.clock, d.telegram)).sent;
  r.expired = await expireStaleSessions({ db: d.db, clock: d.clock, store: d.originals });
  r.audits = await enqueueScheduledAudits(d.db, d.clock, d.newId);
  r.purged = (await purgeExpiredTrash(d.db, d.clock, d.publicStore)).length;
  return r;
}

// ---------- Cloudflare Worker entry (needs the Workers runtime; covered by Level 1b tests) ----------
interface Env extends AuthEnv { DB: D1Like; ORIGINALS: R2Like; PUBLIC_IMAGES: R2Like; TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_ID?: string; TELEGRAM_API_BASE?: string; ORIGINALS_STRIP_GPS?: string }
let jwksCache: { at: number; keys: Jwk[] } | null = null;
function build(env: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): Deps {
  return {
    db: d1Db(env.DB), originals: r2Store(env.ORIGINALS), publicStore: r2Store(env.PUBLIC_IMAGES), clock: systemClock, newId: () => crypto.randomUUID(), env,
    requireNoGps: env.ORIGINALS_STRIP_GPS !== "0",
    jwks: async () => { // ASSUMPTION to confirm against Cloudflare Access docs before production: certs URL shape
      if (jwksCache && Date.now() - jwksCache.at < 3_600_000) return jwksCache.keys;
      const r = await fetch(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`); const j = (await r.json()) as { keys: Jwk[] }; jwksCache = { at: Date.now(), keys: j.keys }; return j.keys;
    },
    telegram: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? { token: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID, fetch: fetch.bind(globalThis), apiBase: env.TELEGRAM_API_BASE } : undefined,
    background: ctx ? (p) => ctx.waitUntil(p) : undefined,
  };
}
export default {
  fetch: (req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => createApp(build(env, ctx)).fetch(req),
  scheduled: (_e: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => ctx.waitUntil(runScheduled(build(env, ctx))),
};
