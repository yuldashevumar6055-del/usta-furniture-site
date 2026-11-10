import type { Actor, Clock, Db, MultipartStore, ObjectStore } from "./ports.ts";
import { systemClock } from "./ports.ts";
import { AuthError, authenticate } from "./auth/access.ts";
import type { AuthEnv, Jwk } from "./auth/access.ts";
import { createProject, deleteProject, listPublic, publishProject, restoreProject, unpublishProject, updateProject, purgeExpiredTrash } from "./projects/service.ts";
import { getImage, registerImage, uploadOriginalSingle, uploadVariant } from "./uploads/images.ts";
import { completeMultipart, expireStaleSessions, initMultipart, putPart, sessionState } from "./uploads/multipart.ts";
import { enqueueScheduledAudits, requestVerification } from "./integrity/verifier.ts";
import type { VerificationDispatcher } from "./integrity/verifier.ts";
import { createInquiry, processOutbox } from "./telegram/notify.ts";
import type { TelegramConfig } from "./telegram/notify.ts";
import { listAudit } from "./audit.ts";
import { messageForCode } from "../../../packages/shared/src/admin-messages.ts";
import { d1Db } from "./adapters/d1.ts";
import type { D1Like } from "./adapters/d1.ts";
import { r2Store } from "./adapters/r2.ts";
import type { R2Like } from "./adapters/r2.ts";

export interface Deps {
  db: Db; originals: ObjectStore & MultipartStore; publicStore: ObjectStore; clock: Clock; newId: () => string;
  env: AuthEnv; jwks: () => Promise<Jwk[]>; telegram?: TelegramConfig; requireNoGps: boolean; dispatcher?: VerificationDispatcher;
  background?: (p: Promise<unknown>) => Promise<unknown> | void;
}
const STATUS: Record<string, number> = { not_found: 404, no_session: 404, already_queued: 409, already_stored: 409, publish_blocked: 409 };

/** The whole HTTP API as a function of its dependencies: the same code runs in tests (Node) and in the Worker. */
export function createApp(d: Deps) {
  return {
    async fetch(req: Request): Promise<Response> {
      const lang = req.headers.get("x-lang") === "ru" ? "ru" : "uz";
      const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      const fail = (code: string, status?: number) => out(status ?? STATUS[code] ?? (code.startsWith("already_") ? 409 : 422), { error: code, message: messageForCode(lang, code) });
      const url = new URL(req.url); const p = url.pathname; const m = req.method;
      try {
        if (m === "GET" && p === "/health") return out(200, { ok: true, environment: d.env.ENVIRONMENT ?? "unknown" });
        if (m === "POST" && p === "/api/public/inquiries") {
          const body = (await req.json().catch(() => ({}))) as Record<string, string>;
          const r = await createInquiry(d.db, d.clock, { clientRequestId: body.clientRequestId, name: body.name, phone: body.phone, message: body.message, lang: body.lang, projectId: body.projectId, website: body.website }, d.newId);
          if (!r.ok) return out(422, { errors: r.errors.map((c) => ({ error: c, message: messageForCode(lang, c) })) });
          if (d.telegram && !r.discarded) { const task = processOutbox(d.db, d.clock, d.telegram).catch(() => undefined); await (d.background ? d.background(task) : task); }
          return out(r.duplicate ? 200 : 201, { id: r.discarded ? undefined : r.id });
        }
        if (m === "GET" && p === "/api/public/projects") {
          const rows = await listPublic(d.db, { locale: url.searchParams.get("lang") === "ru" ? "ru" : "uz", categorySlug: url.searchParams.get("category") ?? undefined, limit: Number(url.searchParams.get("limit") ?? 24) });
          return out(200, { projects: rows });
        }
        if (!p.startsWith("/api/admin/")) return out(404, { error: "not_found" });

        let actor: Actor;
        try { actor = (await authenticate(req, d.env, { jwks: d.jwks, nowSec: Math.floor(d.clock.now().getTime() / 1000) })).email; }
        catch (e) { if (e instanceof AuthError) return fail(e.code, 401); throw e; }

        const json = async () => (await req.json().catch(() => ({}))) as Record<string, any>;
        let g: RegExpMatchArray | null;
        if (m === "POST" && p === "/api/admin/projects") { const b = await json(); const id = b.id ?? d.newId(); await createProject(d.db, d.clock, actor, { id, categoryId: b.categoryId, slug: b.slug, year: b.year, featured: b.featured, translations: b.translations }); return out(201, { id }); }
        if ((g = p.match(/^\/api\/admin\/projects\/([\w-]+)(?:\/(restore|publish|unpublish))?$/))) {
          const [, id, action] = g;
          if (m === "PATCH" && !action) { await updateProject(d.db, d.clock, actor, id, await json() as never); return out(200, { ok: true }); }
          if (m === "DELETE" && !action) { await deleteProject(d.db, d.clock, actor, id); return out(200, { ok: true }); }
          if (m === "POST" && action === "restore") { await restoreProject(d.db, d.clock, actor, id); return out(200, { ok: true }); }
          if (m === "POST" && action === "unpublish") { await unpublishProject(d.db, d.clock, actor, id); return out(200, { ok: true }); }
          if (m === "POST" && action === "publish") { const r = await publishProject(d.db, d.clock, actor, id); return r.ok ? out(200, { ok: true }) : out(409, { error: "publish_blocked", reasons: r.reasons.map((c) => ({ error: c, message: messageForCode(lang, c) })) }); }
        }
        if (m === "POST" && p === "/api/admin/images") { const b = await json(); const id = b.id ?? d.newId(); await registerImage(d.db, d.clock, actor, { id, projectId: b.projectId, name: b.name, size: b.size, sha256: b.sha256, kind: b.kind, position: b.position }); return out(201, { id }); }
        if ((g = p.match(/^\/api\/admin\/images\/([\w-]+)(?:\/(original|multipart|complete|verify|variants\/(\d+)))?$/))) {
          const [, id, action, width] = g;
          if (m === "GET" && !action) { const r = await getImage(d.db, id); return r ? out(200, { id: r.id, upload: r.upload_status, integrity: r.integrity_status, integrityMethod: r.integrity_method, backup: r.backup_status }) : fail("not_found"); }
          if (m === "PUT" && action === "original") { const r = await uploadOriginalSingle({ db: d.db, clock: d.clock, originals: d.originals, actor, imageId: id, bytes: new Uint8Array(await req.arrayBuffer()), requireNoGps: d.requireNoGps }); return r.ok ? out(200, { ok: true }) : fail(r.reason); }
          if (m === "POST" && action === "multipart") { const b = await json(); const sessionId = d.newId(); const r = await initMultipart({ db: d.db, clock: d.clock, store: d.originals, actor, sessionId, imageId: id, partSize: b.partSize }); return r.ok ? out(201, { sessionId, totalParts: r.totalParts, partSize: r.partSize }) : fail(r.reason); }
          if (m === "GET" && action === "multipart") { const s = await sessionState(d.db, id); return s ? out(200, { sessionId: s.session.id, state: s.session.state, done: s.done, missing: s.missing, expiresAt: s.session.expires_at }) : fail("no_session"); }
          if (m === "POST" && action === "complete") { const jobId = d.newId(); const r = await completeMultipart({ db: d.db, clock: d.clock, store: d.originals, actor, imageId: id, jobId }); if (!r.ok) return fail(r.reason); await d.dispatcher?.dispatch(jobId); return out(200, { ok: true, verificationJobId: jobId }); }
          if (m === "POST" && action === "verify") { const jobId = d.newId(); const r = await requestVerification(d.db, d.clock, actor, jobId, id, "verify_now"); if (!r.ok) return fail(r.reason); await d.dispatcher?.dispatch(jobId); return out(202, { jobId }); }
          if (m === "PUT" && width) { const sha = req.headers.get("x-sha256") ?? ""; const r = await uploadVariant({ db: d.db, clock: d.clock, publicStore: d.publicStore, actor, imageId: id, width: Number(width), bytes: new Uint8Array(await req.arrayBuffer()), sha256: sha }); return r.ok ? out(200, { ok: true }) : fail(r.reason); }
        }
        if ((g = p.match(/^\/api\/admin\/uploads\/([\w-]+)\/parts\/(\d+)$/)) && m === "PUT") {
          const r = await putPart({ db: d.db, clock: d.clock, store: d.originals, sessionId: g[1], partNumber: Number(g[2]), bytes: new Uint8Array(await req.arrayBuffer()), clientMd5: req.headers.get("x-part-md5") ?? "", requireNoGps: d.requireNoGps });
          return r.ok ? out(200, { ok: true }) : fail(r.reason);
        }
        if (m === "GET" && p === "/api/admin/audit") return out(200, { entries: await listAudit(d.db, Number(url.searchParams.get("limit") ?? 100)) });
        return out(404, { error: "not_found" });
      } catch (e) {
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
