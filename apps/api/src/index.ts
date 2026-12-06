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
import { createInquiry, findInquiryByRequestId, processOutbox, processWorkshopNotices, validateInquiry } from "./telegram/notify.ts";
import type { TelegramConfig } from "./telegram/notify.ts";
import { consumeInquiryRateLimit, consumeRateLimit, INQUIRY_RATE_WINDOW_MS } from "./telegram/rate-limit.ts";
import { listAudit } from "./audit.ts";
import { readSiteSettings, saveSiteSettings, settingsFromJson } from "./site-settings.ts";
import { MAIN_WORKSHOP_ID, approveWorkshop, deleteOwnWorkshop, listWorkshopInquiries, markInquiriesSeen, photosLimitReached, recoverAccount, renewRecoveryCode, worksLimitReached, accountCookie, accountFromSession, accountTokenFromCookie, addCategory, categoryNames, changeOwnPassword, clearedAccountCookie, createAccountSession, deleteCategory, listAllWorkshops, listPublicWorkshops, listWorkshopCategories, loginAccount, ownsImage, ownsProject, ownsUploadSession, registerWorkshop, renameCategory, reorderCategories, resetAccountPassword, setWorkshopStatus, visibleWorkshop, workshopByHandle, workshopById } from "./workshops/workshops.ts";
import type { Scope } from "./workshops/workshops.ts";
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
const STATUS: Record<string, number> = { bad_recovery_code: 401, too_many_works: 409, too_many_photos: 409, handle_taken: 409, account_blocked: 403, category_in_use: 409, main_workshop: 409, forbidden: 403, bad_password: 401, not_found: 404, no_session: 404, already_queued: 409, already_stored: 409, publish_blocked: 409, slug_taken: 409, in_trash: 409, already_done: 409, origin_denied: 403 };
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
/** New workshops per 10-minute window: from one address, and from all addresses together. */
const REGISTER_MAX_PER_IP = 3;
const REGISTER_MAX_TOTAL = 30;

/** Key for the login cookies of workshop accounts (see AuthEnv). null: workshop accounts are switched off. */
function accountSecret(env: AuthEnv): string | null {
  const s = env.SESSION_SECRET?.trim() || (env.AUTH_MODE === "password" ? env.ADMIN_PASSWORD_HASH : "") || (env.AUTH_MODE === "dev" ? env.DEV_ADMIN_TOKEN : "") || "";
  return s.length >= 16 ? s : null;
}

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
          return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE", "access-control-allow-headers": "content-type, x-lang, x-sha256, x-part-md5, x-dev-token, x-workshop", "access-control-max-age": "600" } });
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
        // The workshop a public request is about: ?workshop=<handle>, or the main workshop (1) when none is given, so the
        // main site works exactly as before. A blocked or unknown workshop answers 404 everywhere.
        const publicWorkshop = () => {
          const handle = singleParameter(url.searchParams, "workshop");
          return handle === undefined ? workshopById(d.db, MAIN_WORKSHOP_ID) : visibleWorkshop(d.db, handle);
        };
        if (m === "GET" && p === "/api/public/categories") {
          onlyParameters(url.searchParams, ["workshop"]);
          const w = await publicWorkshop();
          if (!w) return out(404, { error: "not_found" });
          return out(200, { categories: await listCategories(d.db, w.id) }, { "cache-control": "public, max-age=60" });
        }
        if (m === "GET" && p === "/api/public/site") {
          onlyParameters(url.searchParams, ["workshop"]);
          const w = await publicWorkshop();
          if (!w) return out(404, { error: "not_found" });
          return out(200, { settings: settingsFromJson(w.settings), workshop: { handle: w.handle, name: w.name } }, { "cache-control": "public, max-age=30" });
        }
        if (m === "GET" && p === "/api/public/workshops") {
          // The directory: every workshop with at least one work on the site, with the cover of its best work.
          onlyParameters(url.searchParams, []);
          const rows = await listPublicWorkshops(d.db);
          // One pass over the published works. (A per-work subquery here read every work once per work: with 165 works
          // that was ~560 000 database rows per request and used up the whole D1 free daily limit.)
          const tops = await d.db.all<{ workshop_id: number; id: string }>(
            `SELECT workshop_id, id FROM (
               SELECT p.workshop_id, p.id,
                      ROW_NUMBER() OVER (PARTITION BY p.workshop_id ORDER BY p.is_featured DESC, p.published_at DESC, p.id DESC) AS n
                 FROM public_projects p)
              WHERE n = 1`);
          const withCovers = await listPublicWithCovers(d.db, base, tops.map((t) => ({ id: t.id, slug: "", title: "", description: "", category: "", published_at: "" })));
          const coverOf = new Map(tops.map((t, i) => [t.workshop_id, withCovers[i].cover]));
          const workshops = rows.map((w) => {
            const s = settingsFromJson(w.settings);
            // The city or address the owner wrote for the bottom of their page, so visitors can look for workshops nearby.
            const location = s.texts?.ru?.location || s.texts?.uz?.location || "";
            return { handle: w.handle, name: s.logo || w.name, works: w.works, palette: s.palette ?? null, location, cover: coverOf.get(w.id) ?? [] };
          });
          return out(200, { workshops }, { "cache-control": "public, max-age=60" });
        }
        if (m === "POST" && p === "/api/public/inquiries") {
          // ?workshop=<handle>: an inquiry from a workshop's profile goes to that workshop's own inbox in its admin panel.
          onlyParameters(url.searchParams, ["workshop"]);
          const target = await publicWorkshop();
          if (!target) return out(404, { error: "not_found" });
          const body = { ...inquiryBody(await readJsonObject(req, INQUIRY_JSON_LIMIT)), workshopId: target.id };
          if (body.projectId && !(await ownsProject(d.db, target.id, body.projectId))) body.projectId = null;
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
          onlyParameters(url.searchParams, ["lang", "category", "limit", "workshop"]);
          const locale = localeParameter(url.searchParams);
          const category = singleParameter(url.searchParams, "category");
          if (category !== undefined) stringField(category, 1, 64, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
          const limit = parseLimit(url.searchParams, 24, 60);
          const w = await publicWorkshop();
          if (!w) return out(404, { error: "not_found" });
          const rows = await listPublic(d.db, { locale, categorySlug: category, limit, workshopId: w.id });
          return out(200, { projects: await listPublicWithCovers(d.db, base, rows) });
        }
        if (m === "GET" && (g0 = p.match(/^\/api\/public\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)$/))) {
          onlyParameters(url.searchParams, ["lang", "workshop"]);
          const locale = localeParameter(url.searchParams);
          const w = await publicWorkshop();
          if (!w) return out(404, { error: "not_found" });
          const project = await getPublicProject(d.db, { locale, slug: g0[1], base, workshopId: w.id });
          return project ? out(200, { project }) : out(404, { error: "not_found" });
        }
        if (!p.startsWith("/api/admin/")) return out(404, { error: "not_found" });

        // CSRF: with Access the browser sends the login cookie automatically, so every state-changing request must come
        // from an allowed origin. Browsers always send Origin on POST/PUT/PATCH/DELETE. Dev-token mode is exempt: its custom
        // x-dev-token header can never be attached by another site without a CORS preflight, which is refused above.
        if (d.env.AUTH_MODE !== "dev" && MUTATING.has(m) && !originAllowed) return fail("origin_denied", 403);
        const secret = accountSecret(d.env);
        const clientIdentity = () => req.headers.get("cf-connecting-ip")?.trim() || (d.env.ENVIRONMENT === "development" ? "local-development" : "");
        const rateLimited = (nowMs: number) => {
          const retryAfter = Math.max(1, Math.ceil((INQUIRY_RATE_WINDOW_MS - nowMs % INQUIRY_RATE_WINDOW_MS) / 1000));
          return out(429, { error: "rate_limited", message: messageForCode(lang, "rate_limited") }, { "retry-after": String(retryAfter) });
        };
        if (m === "POST" && p === "/api/admin/login" && (d.env.AUTH_MODE === "password" || secret)) {
          // { login, password }: a workshop owner (login = the profile's handle). { password } alone: the shared admin password.
          // Counted before checking: at most LOGIN_MAX_PER_IP attempts per 10 minutes from one address and LOGIN_MAX_TOTAL
          // from everywhere together, so guessing a password is impractical.
          assertSafeConfig(d.env);
          const body = await readJsonObject(req, SMALL_JSON_LIMIT);
          onlyFields(body, ["login", "password"]);
          const password = stringField(body.password, 1, 256);
          const login = body.login === undefined || body.login === "" ? "" : stringField(body.login, 1, 64);
          const identity = clientIdentity();
          if (!identity) return out(503, { error: "temporarily_unavailable", message: messageForCode(lang, "temporarily_unavailable") });
          const nowMs = d.clock.now().getTime();
          const allowed = await consumeRateLimit(d.db, `login:${identity}`, nowMs, LOGIN_MAX_PER_IP)
            && await consumeRateLimit(d.db, "login:all", nowMs, LOGIN_MAX_TOTAL);
          if (!allowed) return rateLimited(nowMs);
          if (login) {
            if (!secret) return fail("bad_password", 401);
            const r = await loginAccount(d.db, d.clock, login, password);
            if (!r.ok) return fail(r.reason, r.reason === "account_blocked" ? 403 : 401);
            const token = await createAccountSession(secret, r.account, Math.floor(nowMs / 1000));
            return out(200, { email: `account:${r.account.handle}` }, { "set-cookie": accountCookie(token) });
          }
          if (d.env.AUTH_MODE !== "password") return fail("bad_password", 401);
          if (!(await verifyPassword(password, d.env.ADMIN_PASSWORD_HASH!))) return fail("bad_password", 401);
          const token = await createSession(d.env.ADMIN_PASSWORD_HASH!, Math.floor(nowMs / 1000));
          await d.db.batch([auditStmtFor(d, PASSWORD_ACTOR, "auth.login", {})]);
          return out(200, { email: PASSWORD_ACTOR }, { "set-cookie": sessionCookie(token) });
        }
        if (m === "POST" && p === "/api/admin/logout" && (d.env.AUTH_MODE === "password" || secret)) {
          // Ends both kinds of login in this browser (two Set-Cookie headers, so a plain object of headers is not enough).
          const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store", ...cors });
          headers.append("set-cookie", clearedSessionCookie());
          headers.append("set-cookie", clearedAccountCookie());
          return new Response("{}", { status: 200, headers });
        }
        if (m === "POST" && p === "/api/admin/recover") {
          // Forgotten password: page name + recovery code -> new password (counted like login attempts).
          if (!secret) return out(404, { error: "not_found" });
          const body = await readJsonObject(req, SMALL_JSON_LIMIT);
          onlyFields(body, ["login", "code", "password"]);
          const login = stringField(body.login, 1, 64), code = stringField(body.code, 1, 64), password = stringField(body.password, 0, 256);
          const identity = clientIdentity();
          if (!identity) return out(503, { error: "temporarily_unavailable", message: messageForCode(lang, "temporarily_unavailable") });
          const nowMs = d.clock.now().getTime();
          const allowed = await consumeRateLimit(d.db, `login:${identity}`, nowMs, LOGIN_MAX_PER_IP)
            && await consumeRateLimit(d.db, "login:all", nowMs, LOGIN_MAX_TOTAL);
          if (!allowed) return rateLimited(nowMs);
          const r = await recoverAccount(d.db, d.clock, login, code, password);
          if (!r.ok) return fail(r.reason, r.reason === "password_short" ? 422 : r.reason === "account_blocked" ? 403 : 401);
          const token = await createAccountSession(secret, r.account, Math.floor(nowMs / 1000));
          return out(200, { recoveryCode: r.recoveryCode }, { "set-cookie": accountCookie(token) });
        }
        if (m === "POST" && p === "/api/admin/register") {
          // A new workshop opens its own profile. Limited per address and in total, so nobody can flood the site with profiles.
          if (!secret) return out(404, { error: "not_found" });
          const body = await readJsonObject(req, SMALL_JSON_LIMIT);
          onlyFields(body, ["handle", "name", "phone", "password"]);
          const registration = {
            handle: stringField(body.handle, 0, 64).trim().toLowerCase(), name: stringField(body.name, 0, 100),
            phone: stringField(body.phone, 0, 32), password: stringField(body.password, 0, 256),
          };
          const identity = clientIdentity();
          if (!identity) return out(503, { error: "temporarily_unavailable", message: messageForCode(lang, "temporarily_unavailable") });
          const nowMs = d.clock.now().getTime();
          const allowed = await consumeRateLimit(d.db, `register:${identity}`, nowMs, REGISTER_MAX_PER_IP)
            && await consumeRateLimit(d.db, "register:all", nowMs, REGISTER_MAX_TOTAL);
          if (!allowed) return rateLimited(nowMs);
          const r = await registerWorkshop(d.db, d.clock, d.newId, registration);
          if (!r.ok) {
            const first = r.reasons[0];
            return out(first === "handle_taken" ? 409 : 422, { error: first, message: messageForCode(lang, first), reasons: r.reasons.map((c) => ({ error: c, message: messageForCode(lang, c) })) });
          }
          const row = await d.db.first<{ password_hash: string }>("SELECT password_hash FROM accounts WHERE id = ?", [r.accountId]);
          const token = await createAccountSession(secret, { id: r.accountId, password_hash: row!.password_hash }, Math.floor(nowMs / 1000));
          if (d.telegram?.platformChatId) {
            const task = processWorkshopNotices(d.db, d.clock, d.telegram).catch((error: unknown) => {
              console.error("telegram_workshop_notice_failed", error instanceof Error ? error.name : "unknown");
            });
            await (d.background ? d.background(task) : task);
          }
          // The recovery code is shown to the owner once; only its hash is stored.
          return out(201, { handle: registration.handle, recoveryCode: r.recoveryCode }, { "set-cookie": accountCookie(token) });
        }

        // Who is asking, and which workshop the request may touch. A workshop owner's login cookie comes first; otherwise the
        // site's own login (password, Cloudflare Access or the local dev token) is the developer, working as USTA or, with the
        // x-workshop header, as the workshop they are helping.
        const nowSec = Math.floor(d.clock.now().getTime() / 1000);
        const resolveScope = async (): Promise<Scope> => {
          if (secret) {
            const token = accountTokenFromCookie(req.headers.get("cookie"));
            const account = token ? await accountFromSession(d.db, secret, token, nowSec) : null;
            if (account) {
              if (account.status !== "active") throw new AuthError("account_blocked");
              return { actor: `account:${account.handle}`, workshopId: account.workshop_id, handle: account.handle, name: account.name, platform: false };
            }
          }
          const { email } = await authenticate(req, d.env, { jwks: d.jwks, nowSec });
          const as = req.headers.get("x-workshop")?.trim().toLowerCase();
          const w = as ? await workshopByHandle(d.db, as) : await workshopById(d.db, MAIN_WORKSHOP_ID);
          if (!w) return invalidRequest();
          return { actor: email, workshopId: w.id, handle: w.handle, name: w.name, platform: true };
        };
        let scope: Scope;
        try { scope = await resolveScope(); }
        catch (e) {
          // `login` tells the panel which login screen to show (password form, or the Cloudflare Access button).
          if (e instanceof AuthError) {
            const code = e.code === "account_blocked" ? "account_blocked" : "auth_denied";
            return out(401, { error: code, message: messageForCode(lang, code), login: d.env.AUTH_MODE === "password" ? "password" : "access", accounts: Boolean(secret) });
          }
          throw e;
        }
        const actor: Actor = scope.actor;
        const ws = scope.workshopId;
        if (m === "GET" && p === "/api/admin/me") {
          const w = await workshopById(d.db, ws);
          return out(200, { email: actor, role: scope.platform ? "platform" : "workshop", workshop: { handle: scope.handle, name: scope.name }, main: ws === MAIN_WORKSHOP_ID, approved: Boolean(w?.approved_at), login: d.env.AUTH_MODE === "password" ? "password" : d.env.AUTH_MODE });
        }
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
          return out(200, await listAdminProjects(d.db, { status, limit: parseLimit(url.searchParams, 30, 100), offset: parseOffset(url.searchParams), base, workshopId: ws }));
        }
        if (m === "GET" && p === "/api/admin/backup/export") {
          if (!scope.platform) return fail("forbidden", 403); // the whole database: every workshop's data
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
        if (m === "POST" && p === "/api/admin/projects") { const b = createProjectBody(await json()); if (await worksLimitReached(d.db, ws)) return fail("too_many_works"); await knownLocales(b.translations); const id = b.id ?? d.newId(); return done(await createProject(d.db, d.clock, actor, { ...b, id, workshopId: ws }), 201, { id }); }
        if ((g = p.match(/^\/api\/admin\/projects\/([\w-]+)(?:\/(restore|publish|unpublish|image-order))?$/))) {
          const [, id, action] = g;
          // Another workshop's work answers exactly like one that does not exist.
          if (!(await ownsProject(d.db, ws, id))) return fail("not_found");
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
        if (m === "POST" && p === "/api/admin/images") { const b = registerImageBody(await json(SMALL_JSON_LIMIT)); if (!(await ownsProject(d.db, ws, b.projectId))) return fail("not_found"); if (await photosLimitReached(d.db, b.projectId)) return fail("too_many_photos"); const id = b.id ?? d.newId(); return done(await registerImage(d.db, d.clock, actor, { ...b, id }), 201, { id }); }
        if ((g = p.match(/^\/api\/admin\/images\/([\w-]+)(?:\/(original|multipart|complete|verify|cover|variants\/([^/]+)))?$/))) {
          const [, id, action, width] = g;
          // Another workshop's photo answers exactly like one that does not exist. A photo version is checked after its
          // size and body (as before), every other action right away.
          const mine = () => ownsImage(d.db, ws, id);
          if (!(m === "PUT" && width) && !(await mine())) return fail("not_found");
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
            const bytes = await readBinaryBody(req, MAX_VARIANT_BYTES);
            if (!(await mine())) return fail("not_found");
            const r = await uploadVariant({ db: d.db, clock: d.clock, publicStore: d.publicStore, actor, imageId: id, width: variantWidth, bytes, sha256: sha });
            return r.ok ? out(200, { ok: true }) : fail(r.reason);
          }
        }
        if ((g = p.match(/^\/api\/admin\/uploads\/([\w-]+)\/parts\/(\d+)$/)) && m === "PUT") {
          if (!(await ownsUploadSession(d.db, ws, g[1]))) return fail("no_session");
          const r = await putPart({ db: d.db, clock: d.clock, store: d.originals, sessionId: g[1], partNumber: Number(g[2]), bytes: await readBinaryBody(req, MAX_MULTIPART_PART_BYTES), clientMd5: req.headers.get("x-part-md5") ?? "", requireNoGps: d.requireNoGps });
          return r.ok ? out(200, { ok: true }) : fail(r.reason);
        }
        // ---------- Categories of this workshop ----------
        if (m === "GET" && p === "/api/admin/categories") return out(200, { categories: await listWorkshopCategories(d.db, ws) });
        if (m === "POST" && p === "/api/admin/categories") {
          const body = await json(SMALL_JSON_LIMIT);
          onlyFields(body, ["names"]);
          const names = categoryNames(body.names);
          if (!names) return fail("category_name_invalid", 422);
          const r = await addCategory(d.db, d.clock, scope, names);
          return r.ok ? out(201, { id: r.id }) : fail(r.reason);
        }
        if (m === "PUT" && p === "/api/admin/categories/order") {
          const body = await json(SMALL_JSON_LIMIT);
          onlyFields(body, ["ids"]);
          if (!Array.isArray(body.ids) || body.ids.length > 100) invalidRequest();
          return done(await reorderCategories(d.db, d.clock, scope, (body.ids as unknown[]).map((v) => integerField(v, 1, Number.MAX_SAFE_INTEGER))));
        }
        if ((g = p.match(/^\/api\/admin\/categories\/(\d{1,12})$/))) {
          const id = Number(g[1]);
          if (m === "PATCH") {
            const body = await json(SMALL_JSON_LIMIT);
            onlyFields(body, ["names"]);
            const names = categoryNames(body.names);
            if (!names) return fail("category_name_invalid", 422);
            return done(await renameCategory(d.db, d.clock, scope, id, names));
          }
          if (m === "DELETE") return done(await deleteCategory(d.db, d.clock, scope, id));
        }

        // ---------- The owner's own password ----------
        if (m === "POST" && p === "/api/admin/account/password") {
          if (scope.platform || !secret) return fail("forbidden", 403);
          const body = await json(SMALL_JSON_LIMIT);
          onlyFields(body, ["current", "password"]);
          const r = await changeOwnPassword(d.db, d.clock, scope, stringField(body.current, 1, 256), stringField(body.password, 0, 256));
          if (!r.ok) return fail(r.reason, r.reason === "bad_password" ? 401 : 422);
          // The old login cookie stopped working with the old password: hand out a new one, so the owner stays logged in.
          return out(200, { ok: true }, { "set-cookie": accountCookie(await createAccountSession(secret, r.account, nowSec)) });
        }

        if (m === "POST" && (p === "/api/admin/account/recovery" || p === "/api/admin/account/delete")) {
          if (scope.platform || !secret) return fail("forbidden", 403);
          const body = await json(SMALL_JSON_LIMIT);
          onlyFields(body, ["current"]);
          const current = stringField(body.current, 1, 256);
          if (p.endsWith("/recovery")) {
            const r = await renewRecoveryCode(d.db, d.clock, scope, current);
            return r.ok ? out(200, { recoveryCode: r.recoveryCode }) : fail(r.reason, 401);
          }
          const r = await deleteOwnWorkshop(d.db, d.clock, scope, current);
          if (!r.ok) return fail(r.reason, r.reason === "bad_password" ? 401 : undefined);
          return out(200, { ok: true }, { "set-cookie": clearedAccountCookie() });
        }

        // ---------- The workshop's own inquiries (from its profile's contact form) ----------
        if (m === "GET" && p === "/api/admin/inquiries") {
          const items = await listWorkshopInquiries(d.db, ws);
          return out(200, { inquiries: items, unseen: items.filter((i) => !i.seen_at).length });
        }
        if (m === "POST" && p === "/api/admin/inquiries/seen") { await markInquiriesSeen(d.db, d.clock, ws); return out(200, { ok: true }); }

        // ---------- Developer panel: every workshop ----------
        if (p.startsWith("/api/admin/platform/")) {
          if (!scope.platform) return fail("forbidden", 403);
          if (m === "GET" && p === "/api/admin/platform/workshops") return out(200, { workshops: await listAllWorkshops(d.db) });
          if (m === "POST" && (g = p.match(/^\/api\/admin\/platform\/workshops\/([a-z0-9-]{3,30})\/(status|password|approve)$/))) {
            const body = await json(SMALL_JSON_LIMIT);
            if (g[2] === "approve") { onlyFields(body, []); return done(await approveWorkshop(d.db, d.clock, actor, g[1])); }
            if (g[2] === "status") {
              onlyFields(body, ["status"]);
              if (body.status !== "active" && body.status !== "blocked") invalidRequest();
              return done(await setWorkshopStatus(d.db, d.clock, actor, g[1], body.status as "active" | "blocked"));
            }
            onlyFields(body, ["password"]);
            return done(await resetAccountPassword(d.db, d.clock, actor, g[1], stringField(body.password, 0, 256)));
          }
          return out(404, { error: "not_found" });
        }

        if (m === "GET" && p === "/api/admin/site") return out(200, { settings: await readSiteSettings(d.db, ws) });
        if (m === "PUT" && p === "/api/admin/site") {
          const body = await json(SMALL_JSON_LIMIT * 16);
          onlyFields(body, ["settings"]);
          const parsed = parseSiteSettings(body.settings);
          if (!parsed.ok) return out(422, { error: "request_invalid", message: messageForCode(lang, "request_invalid"), fields: parsed.fields });
          await saveSiteSettings(d.db, d.clock, actor, parsed.value, ws);
          return out(200, { settings: parsed.value });
        }
        if (m === "GET" && p === "/api/admin/audit") {
          if (!scope.platform) return fail("forbidden", 403);
          onlyParameters(url.searchParams, ["limit"]);
          return out(200, { entries: await listAudit(d.db, parseLimit(url.searchParams, 100, 200)) });
        }
        return out(404, { error: "not_found" });
      } catch (e) {
        if (e instanceof HttpInputError) return fail(e.code, e.status);
        // Details are never sent to the browser, but the server log keeps them (wrangler tail, Workers Logs), so a
        // failure that only happens on Cloudflare can be found. No request data is logged, only the error itself.
        console.error("api_internal_error", m, p, e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 500) : String(e).slice(0, 200));
        return out(500, { error: "internal", message: messageForCode(lang, "generic") });
      }
    },
  };
}

/** Scheduled housekeeping (cron). Safe to run often: every step is idempotent and lease-protected. */
export async function runScheduled(d: Deps) {
  const r = { sent: 0, expired: 0, audits: 0, purged: 0, dbExported: false };
  if (d.telegram) r.sent = (await processOutbox(d.db, d.clock, d.telegram)).sent + await processWorkshopNotices(d.db, d.clock, d.telegram);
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
interface Env extends AuthEnv { DB: D1Like; ORIGINALS: R2Like; PUBLIC_IMAGES: R2Like; BACKUP?: R2Like; TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_ID?: string; TELEGRAM_PLATFORM_CHAT_ID?: string; TELEGRAM_API_BASE?: string; ORIGINALS_STRIP_GPS?: string; PUBLIC_MEDIA_BASE?: string; ALLOWED_ORIGINS?: string; PUBLIC_ONLY?: string }
let jwksCache: { at: number; keys: Jwk[] } | null = null;
function build(env: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): Deps {
  return {
    db: d1Db(env.DB), originals: r2Store(env.ORIGINALS), publicStore: r2Store(env.PUBLIC_IMAGES), clock: systemClock, newId: () => crypto.randomUUID(), env,
    requireNoGps: env.ORIGINALS_STRIP_GPS !== "0",
    jwks: async () => { // ASSUMPTION to confirm against Cloudflare Access docs before production: certs URL shape
      if (jwksCache && Date.now() - jwksCache.at < 3_600_000) return jwksCache.keys;
      const r = await fetch(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`); const j = (await r.json()) as { keys: Jwk[] }; jwksCache = { at: Date.now(), keys: j.keys }; return j.keys;
    },
    telegram: env.TELEGRAM_BOT_TOKEN && (env.TELEGRAM_CHAT_ID || env.TELEGRAM_PLATFORM_CHAT_ID)
      ? { token: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID ?? "", platformChatId: env.TELEGRAM_PLATFORM_CHAT_ID, fetch: fetch.bind(globalThis), apiBase: env.TELEGRAM_API_BASE }
      : undefined,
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
