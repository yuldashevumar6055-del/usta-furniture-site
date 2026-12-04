import type { Actor, Clock, Db, MultipartStore, ObjectStore } from "./ports.ts";
import { systemClock } from "./ports.ts";
import brand from "../../web/brand/brand.json" with { type: "json" };
import { AuthError, PASSWORD_ACTOR, assertSafeConfig, authenticate } from "./auth/access.ts";
import { clearedSessionCookie, createSession, sessionCookie, verifyPassword } from "./auth/password.ts";
import type { AuthEnv, Jwk } from "./auth/access.ts";
import { createProject, deleteProject, listPublic, publishProject, restoreProject, unpublishProject, updateProject, purgeExpiredTrash } from "./projects/service.ts";
import { deleteImage, getImage, registerImage, reorderImages, setCover, uploadOriginalSingle, uploadVariant } from "./uploads/images.ts";
import { getAdminProject, getPublicProject, listAdminProjects, listCategories, listPublicWithCovers } from "./projects/queries.ts";
import type { AdminStatus } from "./projects/queries.ts";
import { exportDatabase } from "./backup/backup.ts";
import { completeMultipart, expireStaleSessions, initMultipart, putPart, sessionState } from "./uploads/multipart.ts";
import { enqueueScheduledAudits, requestVerification } from "./integrity/verifier.ts";
import type { VerificationDispatcher } from "./integrity/verifier.ts";
import { createInquiry, findInquiryByRequestId, processOutbox, validateInquiry } from "./telegram/notify.ts";
import type { TelegramConfig } from "./telegram/notify.ts";
import { consumeInquiryRateLimit, consumeRateLimit, INQUIRY_RATE_WINDOW_MS } from "./telegram/rate-limit.ts";
import { listAudit } from "./audit.ts";
import { readSiteSettings, saveSiteSettings } from "./site-settings.ts";
import { parseSiteSettings } from "../../web/lib/site-settings.ts";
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
  /** Absolute base URL for public photo links (e.g. a media domain). Default: the API's own origin. */
  publicMediaBase?: string;
  /** Other origins (e.g. the public site on Vercel) allowed to call this API from a browser. */
  allowedOrigins?: string[];
  /** Backup bucket for the weekly database export. Optional: without it the weekly export is skipped. */
  backup?: ObjectStore;
}
const STATUS: Record<string, number> = { bad_password: 401, not_found: 404, no_session: 404, already_queued: 409, already_stored: 409, publish_blocked: 409, slug_taken: 409, in_trash: 409, already_done: 409, origin_denied: 403 };
const ADMIN_STATUSES: AdminStatus[] = ["all", "draft", "published", "trash"];
const MEDIA_KEY = /^public\/img\/[a-f0-9]{64}-\d{1,4}\.(webp|jpg)$/;
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const WEEK_MS = 7 * 86400_000;
const INQUIRY_JSON_LIMIT = 16 * 1024;
const ADMIN_JSON_LIMIT = 256 * 1024;
const SMALL_JSON_LIMIT = 4 * 1024;
const MAX_TRANSLATIONS = 10;
/** Password login attempts per 10-minute window: from one address, and from all addresses together. */
const LOGIN_MAX_PER_IP = 5;
const LOGIN_MAX_TOTAL = 50;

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
  return { id, projectId, name, size, sha256, kind: body.kind as "single" | "multipart", position };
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
function parseOffset(params: URLSearchParams): number {
  const value = singleParameter(params, "offset");
  if (value === undefined) return 0;
  if (!/^\d{1,7}$/.test(value)) return invalidRequest();
  return Number(value);
}
function localeParameter(params: URLSearchParams): "uz" | "ru" {
  const locale = singleParameter(params, "lang") ?? "uz";
  if (locale !== "uz" && locale !== "ru") invalidRequest();
  return locale as "uz" | "ru";
}

/** The whole HTTP API as a function of its dependencies: the same code runs in tests (Node) and in the Worker. */
export function createApp(d: Deps) {
  return {
    async fetch(req: Request): Promise<Response> {
      const lang = req.headers.get("x-lang") === "ru" ? "ru" : "uz";
      const url = new URL(req.url); const p = url.pathname; const m = req.method;
      const isAdmin = p.startsWith("/api/admin/");
      const base = d.publicMediaBase ?? url.origin;
      // CORS: the browser may call this API from the API's own origin or from an explicitly allowed one (ALLOWED_ORIGINS).
      // Admin responses allow credentials (the Cloudflare Access cookie) only for those origins; public reads are open.
      const origin = req.headers.get("origin");
      const originAllowed = origin !== null && (origin === url.origin || (d.allowedOrigins ?? []).includes(origin));
      const cors: Record<string, string> = originAllowed
        ? { "access-control-allow-origin": origin!, vary: "Origin", ...(isAdmin ? { "access-control-allow-credentials": "true" } : {}) }
        : !isAdmin && m === "GET" ? { "access-control-allow-origin": "*" } : {};
      const out = (status: number, body: unknown, extraHeaders: Record<string, string> = {}) => new Response(JSON.stringify(body), {
        status, headers: { "content-type": "application/json", ...(isAdmin ? { "cache-control": "no-store" } : {}), ...cors, ...extraHeaders },
      });
      const fail = (code: string, status?: number) => out(status ?? STATUS[code] ?? (code.startsWith("already_") ? 409 : 422), { error: code, message: messageForCode(lang, code) });
      let g0: RegExpMatchArray | null;
      try {
        if (m === "OPTIONS") {
          if (!originAllowed) return new Response(null, { status: 403 });
          return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE", "access-control-allow-headers": "content-type, x-lang, x-sha256, x-part-md5, x-dev-token", "access-control-max-age": "600" } });
        }
        if (m === "GET" && p === "/health") return out(200, { ok: true, environment: d.env.ENVIRONMENT ?? "unknown" });
        if (m === "GET" && p.startsWith("/media/")) {
          // Public photo variants (already metadata-free and verified). Content-addressed keys never change, so they cache forever.
          const key = p.slice("/media/".length);
          if (!MEDIA_KEY.test(key)) return out(404, { error: "not_found" });
          const bytes = await d.publicStore.get(key);
          if (!bytes) return out(404, { error: "not_found" });
          return new Response(bytes as Uint8Array<ArrayBuffer>, { status: 200, headers: { "content-type": key.endsWith(".webp") ? "image/webp" : "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", ...cors } });
        }
        if (m === "GET" && p === "/api/public/categories") return out(200, { categories: await listCategories(d.db) }, { "cache-control": "public, max-age=300" });
        if (m === "GET" && p === "/api/public/site") return out(200, { settings: await readSiteSettings(d.db) }, { "cache-control": "public, max-age=30" });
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
          const locale = localeParameter(url.searchParams);
          const category = singleParameter(url.searchParams, "category");
          if (category !== undefined) stringField(category, 1, 64, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
          const rows = await listPublic(d.db, { locale, categorySlug: category, limit: parseLimit(url.searchParams, 24, 60) });
          return out(200, { projects: await listPublicWithCovers(d.db, base, rows) });
        }
        if (m === "GET" && (g0 = p.match(/^\/api\/public\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)$/))) {
          onlyParameters(url.searchParams, ["lang"]);
          const project = await getPublicProject(d.db, { locale: localeParameter(url.searchParams), slug: g0[1], base });
          return project ? out(200, { project }) : out(404, { error: "not_found" });
        }
        if (!p.startsWith("/api/admin/")) return out(404, { error: "not_found" });

        // CSRF: with Access the browser sends the login cookie automatically, so every state-changing request must come
        // from an allowed origin. Browsers always send Origin on POST/PUT/PATCH/DELETE. Dev-token mode is exempt: its custom
        // x-dev-token header can never be attached by another site without a CORS preflight, which is refused above.
        if (d.env.AUTH_MODE !== "dev" && MUTATING.has(m) && !originAllowed) return fail("origin_denied", 403);
        if (d.env.AUTH_MODE === "password" && m === "POST" && p === "/api/admin/login") {
          // Shared admin password. Counted before checking: at most LOGIN_MAX_PER_IP attempts per 10 minutes from one address
          // and LOGIN_MAX_TOTAL from everywhere together, so guessing the password is impractical.
          assertSafeConfig(d.env);
          const body = await readJsonObject(req, SMALL_JSON_LIMIT);
          onlyFields(body, ["password"]);
          const password = stringField(body.password, 1, 256);
          const identity = req.headers.get("cf-connecting-ip")?.trim() || (d.env.ENVIRONMENT === "development" ? "local-development" : "");
          if (!identity) return out(503, { error: "temporarily_unavailable", message: messageForCode(lang, "temporarily_unavailable") });
          const nowMs = d.clock.now().getTime();
          const allowed = await consumeRateLimit(d.db, `login:${identity}`, nowMs, LOGIN_MAX_PER_IP)
            && await consumeRateLimit(d.db, "login:all", nowMs, LOGIN_MAX_TOTAL);
          if (!allowed) {
            const retryAfter = Math.max(1, Math.ceil((INQUIRY_RATE_WINDOW_MS - nowMs % INQUIRY_RATE_WINDOW_MS) / 1000));
            return out(429, { error: "rate_limited", message: messageForCode(lang, "rate_limited") }, { "retry-after": String(retryAfter) });
          }
          if (!(await verifyPassword(password, d.env.ADMIN_PASSWORD_HASH!))) return fail("bad_password", 401);
          const token = await createSession(d.env.ADMIN_PASSWORD_HASH!, Math.floor(nowMs / 1000));
          await d.db.batch([auditStmtFor(d, PASSWORD_ACTOR, "auth.login", {})]);
          return out(200, { email: PASSWORD_ACTOR }, { "set-cookie": sessionCookie(token) });
        }
        if (d.env.AUTH_MODE === "password" && m === "POST" && p === "/api/admin/logout") {
          return out(200, {}, { "set-cookie": clearedSessionCookie() });
        }
        let actor: Actor;
        try { actor = (await authenticate(req, d.env, { jwks: d.jwks, nowSec: Math.floor(d.clock.now().getTime() / 1000) })).email; }
        catch (e) {
          // `login` tells the panel which login screen to show (password form, or the Cloudflare Access button).
          if (e instanceof AuthError) return out(401, { error: "auth_denied", message: messageForCode(lang, "auth_denied"), login: d.env.AUTH_MODE === "password" ? "password" : "access" });
          throw e;
        }
        if (m === "GET" && p === "/api/admin/me") return out(200, { email: actor });
        if (m === "GET" && p === "/api/admin/login") {
          // "Log in" button of the admin panel: Cloudflare Access asks for the e-mail code before this point; afterwards the
          // browser is sent back to the panel. Only the API's own origin or an allowed origin is accepted (no open redirect).
          onlyParameters(url.searchParams, ["to"]);
          const to = singleParameter(url.searchParams, "to") ?? "";
          let target: URL;
          try { target = new URL(to); } catch { return invalidRequest(); }
          if (target.origin !== url.origin && !(d.allowedOrigins ?? []).includes(target.origin)) return invalidRequest();
          return new Response(null, { status: 302, headers: { location: target.href, "cache-control": "no-store" } });
        }
        if (m === "GET" && p === "/api/admin/projects") {
          onlyParameters(url.searchParams, ["status", "limit", "offset"]);
          const status = (singleParameter(url.searchParams, "status") ?? "all") as AdminStatus;
          if (!ADMIN_STATUSES.includes(status)) invalidRequest();
          return out(200, await listAdminProjects(d.db, { status, limit: parseLimit(url.searchParams, 30, 100), offset: parseOffset(url.searchParams), base }));
        }
        if (m === "GET" && p === "/api/admin/backup/export") {
          // Manual "Download backup": the whole database as JSON. Contains customer inquiries, so it is never cached.
          const exp = await exportDatabase(d.db, d.clock);
          await d.db.batch([auditStmtFor(d, actor, "backup.manual_export", { sha256: exp.sha256 })]);
          const day = d.clock.now().toISOString().slice(0, 10);
          return new Response(exp.json, { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", "content-disposition": `attachment; filename="${brand.id}-backup-${day}.json"`, "x-backup-sha256": exp.sha256, ...cors } });
        }

        const json = (maxBytes = ADMIN_JSON_LIMIT) => readJsonObject(req, maxBytes);
        // Languages are data (table locales): a translation for an unknown language is a client error, not a crash.
        const knownLocales = async (t?: Translations) => {
          if (!t) return;
          const codes = new Set((await d.db.all<{ code: string }>("SELECT code FROM locales")).map((r) => r.code));
          if (Object.keys(t).some((l) => !codes.has(l))) invalidRequest();
        };
        let g: RegExpMatchArray | null;
        const done = (r: { ok: true } | { ok: false; reason: string }, okStatus = 200, body: unknown = { ok: true }) => (r.ok ? out(okStatus, body) : fail(r.reason));
        if (m === "POST" && p === "/api/admin/projects") { const b = createProjectBody(await json()); await knownLocales(b.translations); const id = b.id ?? d.newId(); return done(await createProject(d.db, d.clock, actor, { ...b, id }), 201, { id }); }
        if ((g = p.match(/^\/api\/admin\/projects\/([\w-]+)(?:\/(restore|publish|unpublish|image-order))?$/))) {
          const [, id, action] = g;
          if (m === "GET" && !action) { const r = await getAdminProject(d.db, id, base); return r ? out(200, { project: r }) : fail("not_found"); }
          if (m === "PATCH" && !action) { const patch = patchProjectBody(await json()); await knownLocales(patch.translations); return done(await updateProject(d.db, d.clock, actor, id, patch)); }
          if (m === "DELETE" && !action) return done(await deleteProject(d.db, d.clock, actor, id));
          if (m === "POST" && action === "restore") return done(await restoreProject(d.db, d.clock, actor, id));
          if (m === "POST" && action === "unpublish") return done(await unpublishProject(d.db, d.clock, actor, id));
          if (m === "POST" && action === "publish") {
            const r = await publishProject(d.db, d.clock, actor, id);
            if (r.ok) return out(200, { ok: true });
            if (r.reasons[0] === "not_found" || r.reasons[0] === "in_trash") return fail(r.reasons[0]);
            return out(409, { error: "publish_blocked", reasons: r.reasons.map((c) => ({ error: c, message: messageForCode(lang, c) })) });
          }
          if (m === "PUT" && action === "image-order") {
            const body = await json(SMALL_JSON_LIMIT * 16);
            onlyFields(body, ["imageIds"]);
            if (!Array.isArray(body.imageIds) || body.imageIds.length > 500) invalidRequest();
            const ids = (body.imageIds as unknown[]).map((v) => stringField(v, 1, 64, /^[\w-]+$/));
            return done(await reorderImages(d.db, d.clock, actor, id, ids));
          }
        }
        if (m === "POST" && p === "/api/admin/images") { const b = registerImageBody(await json(SMALL_JSON_LIMIT)); const id = b.id ?? d.newId(); return done(await registerImage(d.db, d.clock, actor, { ...b, id }), 201, { id }); }
        if ((g = p.match(/^\/api\/admin\/images\/([\w-]+)(?:\/(original|multipart|complete|verify|cover|variants\/([^/]+)))?$/))) {
          const [, id, action, width] = g;
          if (m === "DELETE" && !action) return done(await deleteImage(d.db, d.clock, actor, d.publicStore, id));
          if (m === "POST" && action === "cover") return done(await setCover(d.db, d.clock, actor, id));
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
        if (m === "GET" && p === "/api/admin/site") return out(200, { settings: await readSiteSettings(d.db) });
        if (m === "PUT" && p === "/api/admin/site") {
          const body = await json(SMALL_JSON_LIMIT * 16);
          onlyFields(body, ["settings"]);
          const parsed = parseSiteSettings(body.settings);
          if (!parsed.ok) return out(422, { error: "request_invalid", message: messageForCode(lang, "request_invalid"), fields: parsed.fields });
          await saveSiteSettings(d.db, d.clock, actor, parsed.value);
          return out(200, { settings: parsed.value });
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
  const r = { sent: 0, expired: 0, audits: 0, purged: 0, dbExported: false };
  if (d.telegram) r.sent = (await processOutbox(d.db, d.clock, d.telegram)).sent;
  r.expired = await expireStaleSessions({ db: d.db, clock: d.clock, store: d.originals });
  // Weekly jobs. The cron fires every 5 minutes (for Telegram), so these are gated by a timestamp in `settings`.
  // A small batch per run keeps one cron invocation well under the Workers Free limit of 1000 Cloudflare-service calls.
  if (await weeklyDue(d, "audits.last_enqueued_at")) {
    r.audits = await enqueueScheduledAudits(d.db, d.clock, d.newId, 7, 100);
    if (r.audits < 100) await markRun(d, "audits.last_enqueued_at"); // more left: continue on the next cron run
  }
  if (d.backup && (await weeklyDue(d, "backup.last_db_export_at"))) {
    await weeklyDatabaseExport(d, d.backup);
    await markRun(d, "backup.last_db_export_at");
    r.dbExported = true;
  }
  r.purged = (await purgeExpiredTrash(d.db, d.clock, d.publicStore)).length;
  return r;
}

async function weeklyDue(d: Deps, key: string): Promise<boolean> {
  const row = await d.db.first<{ value: string }>("SELECT value FROM settings WHERE key = ?", [key]);
  return !row || d.clock.now().getTime() - new Date(row.value).getTime() >= WEEK_MS;
}
async function markRun(d: Deps, key: string) {
  const now = d.clock.now().toISOString();
  await d.db.run("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [key, now, now]);
}
function auditStmtFor(d: Deps, actor: Actor, action: string, details: Record<string, unknown>) {
  return { sql: "INSERT INTO audit_log (at, actor, action, entity_type, entity_id, details) VALUES (?, ?, ?, 'database', NULL, ?)", params: [d.clock.now().toISOString(), actor, action, JSON.stringify(details)] };
}
/** Weekly JSON export of the database into the BACKUP bucket, recorded in backup_runs. The bucket is in the same Cloudflare account: a second, off-Cloudflare copy is still an owner decision. */
export async function weeklyDatabaseExport(d: Deps, backup: ObjectStore) {
  const runId = d.newId(); const started = d.clock.now().toISOString();
  await d.db.run("INSERT INTO backup_runs (id, kind, started_at) VALUES (?, 'database', ?)", [runId, started]);
  try {
    const exp = await exportDatabase(d.db, d.clock);
    const key = `backups/db/${started.slice(0, 10)}-${exp.sha256.slice(0, 12)}.json`;
    await backup.put(key, new TextEncoder().encode(exp.json), { sha256: exp.sha256 });
    await d.db.batch([
      { sql: "UPDATE backup_runs SET status = 'succeeded', finished_at = ?, detail = ? WHERE id = ?", params: [d.clock.now().toISOString(), JSON.stringify({ key, sha256: exp.sha256, counts: exp.counts }), runId] },
      auditStmtFor(d, "system", "backup.db_export", { key }),
    ]);
    return { ok: true as const, key };
  } catch (e) {
    await d.db.run("UPDATE backup_runs SET status = 'failed', finished_at = ?, detail = ? WHERE id = ?", [d.clock.now().toISOString(), e instanceof Error ? e.name : "unknown", runId]);
    return { ok: false as const };
  }
}

// ---------- Cloudflare Worker entry (needs the Workers runtime; covered by Level 1b tests) ----------
interface Env extends AuthEnv { DB: D1Like; ORIGINALS: R2Like; PUBLIC_IMAGES: R2Like; BACKUP?: R2Like; TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_ID?: string; TELEGRAM_API_BASE?: string; ORIGINALS_STRIP_GPS?: string; PUBLIC_MEDIA_BASE?: string; ALLOWED_ORIGINS?: string; PUBLIC_ONLY?: string }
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
    publicMediaBase: env.PUBLIC_MEDIA_BASE || undefined,
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean),
    backup: env.BACKUP ? r2Store(env.BACKUP) : undefined,
  };
}
export default {
  fetch: (req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    // The public Worker (PUBLIC_ONLY=1) has no Cloudflare Access in front of it, so it does not offer the admin API at all.
    // Admin requests go only to the separate, Access-protected admin Worker.
    if (env.PUBLIC_ONLY === "1" && new URL(req.url).pathname.startsWith("/api/admin/")) {
      return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });
    }
    return createApp(build(env, ctx)).fetch(req);
  },
  scheduled: (_e: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => ctx.waitUntil(runScheduled(build(env, ctx))),
};
