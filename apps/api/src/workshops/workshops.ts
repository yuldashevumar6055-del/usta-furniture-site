// Platform: many workshops on one site (migrations/0008_workshops.sql).
//  * Every workshop registers itself in the admin panel, gets a profile at /w/<handle> and its own login.
//  * Workshop 1 is USTA. The developer (shared admin password, Cloudflare Access or the local dev token) works as USTA
//    and also sees the developer panel with every workshop.
//  * Every admin request is limited to one workshop ("scope"): a workshop can never read or change another one's works,
//    photos, categories or settings. A foreign id answers "not found", exactly like an id that does not exist.
import type { Actor, Clock, Db, Stmt } from "../ports.ts";
import { iso } from "../ports.ts";
import { auditStmt } from "../audit.ts";
import { hashPassword, verifyPassword } from "../auth/password.ts";

export const MAIN_WORKSHOP_ID = 1;
export const ACCOUNT_PASSWORD_MIN = 8;
export const ACCOUNT_COOKIE = "usta_account";
export const ACCOUNT_SESSION_SECONDS = 30 * 86400;
/** Limits for one workshop (the main workshop has none), so nobody can fill the paid photo storage. */
export const MAX_WORKS_PER_WORKSHOP = 100;
export const MAX_PHOTOS_PER_WORK = 30;

/** Who is making an admin request, and which workshop the request may touch. */
export interface Scope {
  actor: Actor;
  workshopId: number;
  handle: string;
  name: string;
  /** The developer: may see every workshop, block them, reset passwords, export the database. */
  platform: boolean;
}
export interface WorkshopRow { id: number; handle: string; name: string; status: "active" | "blocked"; settings: string; created_at: string; updated_at: string; approved_at: string | null }

// ---------- Handle (the address of the profile) ----------
const HANDLE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
/** Words that are pages or services of the site itself, or that would look official. */
const RESERVED = new Set(["admin", "api", "app", "w", "www", "join", "login", "logout", "register", "media", "static", "public", "health",
  "uz", "ru", "en", "ar", "projects", "settings", "platform", "support", "help", "about", "contact", "official", "root", "system", "test"]);
export function handleProblem(handle: string): "handle_invalid" | "handle_reserved" | null {
  if (!HANDLE.test(handle) || handle.includes("--")) return "handle_invalid";
  if (RESERVED.has(handle)) return "handle_reserved";
  return null;
}
/** A suggestion for the handle from the workshop's name: "Art Mebel" -> "art-mebel", Cyrillic letters transliterated. */
export function handleFromName(name: string): string {
  const map: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h" };
  return name.toLowerCase().replace(/[‘’ʻʼ'`]/g, "").split("").map((ch) => map[ch] ?? ch).join("")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/g, "");
}

// ---------- Reading ----------
export const workshopById = (db: Db, id: number) => db.first<WorkshopRow>("SELECT * FROM workshops WHERE id = ?", [id]);
export const workshopByHandle = (db: Db, handle: string) => db.first<WorkshopRow>("SELECT * FROM workshops WHERE handle = ?", [handle]);
/** A workshop visitors may see: it exists, is not blocked, and the developer approved it (migrations/0009). */
export async function visibleWorkshop(db: Db, handle: string): Promise<WorkshopRow | null> {
  if (!HANDLE.test(handle)) return null;
  const w = await workshopByHandle(db, handle);
  return w && w.status === "active" && w.approved_at ? w : null;
}

/** Workshops that have at least one work on the site, for the public directory (newest work first). */
export async function listPublicWorkshops(db: Db, limit = 500) {
  return db.all<{ id: number; handle: string; name: string; settings: string; works: number; last_published: string }>(
    `SELECT w.id, w.handle, w.name, w.settings, COUNT(p.id) AS works, MAX(p.published_at) AS last_published
       FROM workshops w JOIN public_projects p ON p.workshop_id = w.id
      WHERE w.status = 'active' AND w.approved_at IS NOT NULL
      GROUP BY w.id ORDER BY last_published DESC, w.id LIMIT ?`, [limit]);
}

// ---------- Limits ----------
/** A new work would go over the workshop's limit (the main workshop has none). */
export async function worksLimitReached(db: Db, workshopId: number): Promise<boolean> {
  if (workshopId === MAIN_WORKSHOP_ID) return false;
  const r = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM projects WHERE workshop_id = ? AND deleted_at IS NULL", [workshopId]);
  return (r?.n ?? 0) >= MAX_WORKS_PER_WORKSHOP;
}
/** A new photo would go over the per-work limit. */
export async function photosLimitReached(db: Db, projectId: string): Promise<boolean> {
  const r = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM images WHERE project_id = ?", [projectId]);
  return (r?.n ?? 0) >= MAX_PHOTOS_PER_WORK;
}

// ---------- Ownership checks (used before every request that names an id) ----------
export async function ownsProject(db: Db, workshopId: number, projectId: string): Promise<boolean> {
  return (await db.first("SELECT 1 FROM projects WHERE id = ? AND workshop_id = ?", [projectId, workshopId])) !== null;
}
export async function ownsImage(db: Db, workshopId: number, imageId: string): Promise<boolean> {
  return (await db.first("SELECT 1 FROM images i JOIN projects p ON p.id = i.project_id WHERE i.id = ? AND p.workshop_id = ?", [imageId, workshopId])) !== null;
}
export async function ownsUploadSession(db: Db, workshopId: number, sessionId: string): Promise<boolean> {
  return (await db.first(
    "SELECT 1 FROM upload_sessions s JOIN images i ON i.id = s.image_id JOIN projects p ON p.id = i.project_id WHERE s.id = ? AND p.workshop_id = ?",
    [sessionId, workshopId])) !== null;
}
export async function ownsCategory(db: Db, workshopId: number, categoryId: number): Promise<boolean> {
  return (await db.first("SELECT 1 FROM categories WHERE id = ? AND workshop_id = ?", [categoryId, workshopId])) !== null;
}

// ---------- Categories (each workshop has its own) ----------
export const CATEGORY_NAME_MAX = 40;
/** What a new workshop starts with. The owner renames, deletes or adds categories in the panel. */
const STARTER_CATEGORIES: { key: string; uz: string; ru: string }[] = [
  { key: "kitchens", uz: "Oshxonalar", ru: "Кухни" },
  { key: "wardrobes", uz: "Shkaflar", ru: "Шкафы" },
  { key: "bedrooms", uz: "Yotoqxona", ru: "Спальни" },
  { key: "living", uz: "Mehmonxona", ru: "Гостиные" },
  { key: "kids", uz: "Bolalar xonasi", ru: "Детские" },
  { key: "office", uz: "Ofis mebeli", ru: "Офисная мебель" },
];

/** A slug no other category has: "<handle>-<word>", then "-2", "-3"… (slugs are shared by all workshops). */
async function freeCategorySlug(db: Db, handle: string, word: string): Promise<string> {
  const base = `${handle}-${handleFromName(word).slice(0, 30) || "group"}`.replace(/-+$/g, "");
  for (let n = 1; n < 1000; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await db.first("SELECT 1 FROM categories WHERE slug = ?", [slug]))) return slug;
  }
  throw new Error("no free category slug");
}

/** Category names: both languages, or the one given copied to the other. Returns null when nothing usable was given. */
export function categoryNames(raw: unknown): { uz: string; ru: string } | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some((k) => k !== "uz" && k !== "ru")) return null;
  const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : v === undefined ? "" : null);
  const uz = clean(r.uz), ru = clean(r.ru);
  if (uz === null || ru === null) return null;
  if (!uz && !ru) return null;
  const both = { uz: uz || ru, ru: ru || uz };
  if (both.uz.length > CATEGORY_NAME_MAX || both.ru.length > CATEGORY_NAME_MAX || /[\u0000-\u001f<>{}]/.test(both.uz + both.ru)) return null;
  return both;
}

export async function listWorkshopCategories(db: Db, workshopId: number) {
  const cats = await db.all<{ id: number; slug: string; sort_order: number; works: number }>(
    `SELECT c.id, c.slug, c.sort_order, (SELECT COUNT(*) FROM projects p WHERE p.category_id = c.id) AS works
       FROM categories c WHERE c.workshop_id = ? ORDER BY c.sort_order, c.id`, [workshopId]);
  const names = await db.all<{ category_id: number; locale: string; name: string }>(
    "SELECT t.category_id, t.locale, t.name FROM category_translations t JOIN categories c ON c.id = t.category_id WHERE c.workshop_id = ?", [workshopId]);
  return cats.map((c) => ({ id: c.id, slug: c.slug, works: c.works, names: Object.fromEntries(names.filter((n) => n.category_id === c.id).map((n) => [n.locale, n.name])) }));
}

async function categoryStmts(db: Db, clock: Clock, workshopId: number, handle: string, names: { uz: string; ru: string }, key?: string): Promise<{ stmts: Stmt[]; slug: string }> {
  const slug = await freeCategorySlug(db, handle, key ?? (names.ru || names.uz));
  const order = (await db.first<{ n: number | null }>("SELECT MAX(sort_order) + 1 AS n FROM categories WHERE workshop_id = ?", [workshopId]))?.n ?? 1;
  return {
    slug,
    stmts: [
      { sql: "INSERT INTO categories (slug, sort_order, created_at, workshop_id) VALUES (?, ?, ?, ?)", params: [slug, order, iso(clock), workshopId] },
      { sql: "INSERT INTO category_translations (category_id, locale, name) VALUES ((SELECT id FROM categories WHERE slug = ?), 'uz', ?), ((SELECT id FROM categories WHERE slug = ?), 'ru', ?)", params: [slug, names.uz, slug, names.ru] },
    ],
  };
}

export async function addCategory(db: Db, clock: Clock, scope: Scope, names: { uz: string; ru: string }) {
  const count = (await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM categories WHERE workshop_id = ?", [scope.workshopId]))?.n ?? 0;
  if (count >= 30) return { ok: false as const, reason: "too_many_categories" };
  const { stmts, slug } = await categoryStmts(db, clock, scope.workshopId, scope.handle, names);
  await db.batch([...stmts, auditStmt(clock, scope.actor, "category.create", "category", slug, { workshop: scope.handle })]);
  const row = await db.first<{ id: number }>("SELECT id FROM categories WHERE slug = ?", [slug]);
  return { ok: true as const, id: row!.id };
}
export async function renameCategory(db: Db, clock: Clock, scope: Scope, id: number, names: { uz: string; ru: string }) {
  if (!(await ownsCategory(db, scope.workshopId, id))) return { ok: false as const, reason: "not_found" };
  await db.batch([
    { sql: "INSERT INTO category_translations (category_id, locale, name) VALUES (?, 'uz', ?) ON CONFLICT(category_id, locale) DO UPDATE SET name = excluded.name", params: [id, names.uz] },
    { sql: "INSERT INTO category_translations (category_id, locale, name) VALUES (?, 'ru', ?) ON CONFLICT(category_id, locale) DO UPDATE SET name = excluded.name", params: [id, names.ru] },
    auditStmt(clock, scope.actor, "category.rename", "category", String(id)),
  ]);
  return { ok: true as const };
}
/** Only an empty category can be deleted (works in the trash count too), so no work ever loses its category. */
export async function deleteCategory(db: Db, clock: Clock, scope: Scope, id: number) {
  if (!(await ownsCategory(db, scope.workshopId, id))) return { ok: false as const, reason: "not_found" };
  if (await db.first("SELECT 1 FROM projects WHERE category_id = ?", [id])) return { ok: false as const, reason: "category_in_use" };
  await db.batch([
    { sql: "DELETE FROM category_translations WHERE category_id = ?", params: [id] },
    { sql: "DELETE FROM categories WHERE id = ? AND workshop_id = ?", params: [id, scope.workshopId] },
    auditStmt(clock, scope.actor, "category.delete", "category", String(id)),
  ]);
  return { ok: true as const };
}
export async function reorderCategories(db: Db, clock: Clock, scope: Scope, ids: number[]) {
  const own = new Set((await db.all<{ id: number }>("SELECT id FROM categories WHERE workshop_id = ?", [scope.workshopId])).map((r) => r.id));
  if (ids.length !== own.size || new Set(ids).size !== ids.length || ids.some((id) => !own.has(id))) return { ok: false as const, reason: "order_invalid" };
  await db.batch([
    ...ids.map((id, i) => ({ sql: "UPDATE categories SET sort_order = ? WHERE id = ? AND workshop_id = ?", params: [i + 1, id, scope.workshopId] })),
    auditStmt(clock, scope.actor, "category.reorder", "workshop", scope.handle),
  ]);
  return { ok: true as const };
}

// ---------- Registration and login ----------
export interface Registration { handle: string; name: string; phone: string; password: string }
const PHONE = /^\+?\d[\d ()-]{7,20}$/;

export function registrationProblems(r: Registration): string[] {
  const problems: string[] = [];
  const handle = handleProblem(r.handle);
  if (handle) problems.push(handle);
  const name = r.name.replace(/\s+/g, " ").trim();
  if (!name || name.length > 40 || /[\u0000-\u001f<>{}]/.test(name)) problems.push("name_invalid");
  if (!PHONE.test(r.phone.trim())) problems.push("phone_invalid");
  if (r.password.length < ACCOUNT_PASSWORD_MIN || r.password.length > 256) problems.push("password_short");
  return problems;
}

/** Creates the workshop, its owner's account and the starter categories in one step. */
// ---------- Recovery code ----------
// Shown to the owner once (at registration, or when they ask for a new one). With it the owner sets a new password
// without the developer. Only its hash is stored; using it replaces it with a new one.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return chars.match(/.{4}/g)!.join("-");
}
/** "abcd efgh-…" as typed -> "ABCD-EFGH-…" (spaces, dashes and case do not matter). */
export const normalizeRecoveryCode = (code: string) =>
  (code.toUpperCase().replace(/[^A-Z2-9]/g, "").match(/.{1,4}/g) ?? []).join("-");

export async function registerWorkshop(db: Db, clock: Clock, newId: () => string, r: Registration): Promise<{ ok: true; workshopId: number; accountId: string; recoveryCode: string } | { ok: false; reasons: string[] }> {
  const problems = registrationProblems(r);
  if (problems.length) return { ok: false, reasons: problems };
  if (await workshopByHandle(db, r.handle)) return { ok: false, reasons: ["handle_taken"] };
  const name = r.name.replace(/\s+/g, " ").trim();
  const now = iso(clock);
  // The name on the site and the phone are filled in already, so the profile is usable at once.
  const settings = JSON.stringify({ logo: name.slice(0, 20), contacts: { phone: r.phone.trim() } });
  try {
    await db.run("INSERT INTO workshops (handle, name, status, settings, created_at, updated_at) VALUES (?, ?, 'active', ?, ?, ?)", [r.handle, name, settings, now, now]);
  } catch (e) {
    if (/UNIQUE/i.test(e instanceof Error ? e.message : "")) return { ok: false, reasons: ["handle_taken"] };
    throw e;
  }
  const w = (await workshopByHandle(db, r.handle))!;
  const accountId = newId();
  const recoveryCode = newRecoveryCode();
  const stmts: Stmt[] = [
    { sql: "INSERT INTO accounts (id, workshop_id, password_hash, phone, created_at, recovery_hash) VALUES (?, ?, ?, ?, ?, ?)",
      params: [accountId, w.id, await hashPassword(r.password), r.phone.trim(), now, await hashPassword(recoveryCode)] },
  ];
  for (const [i, c] of STARTER_CATEGORIES.entries()) {
    const made = await categoryStmts(db, clock, w.id, w.handle, { uz: c.uz, ru: c.ru }, c.key);
    stmts.push(...made.stmts);
    // categoryStmts reads MAX(sort_order) before anything is inserted: give each starter category its own place.
    stmts.push({ sql: "UPDATE categories SET sort_order = ? WHERE slug = ?", params: [i + 1, made.slug] });
  }
  stmts.push(auditStmt(clock, `account:${w.handle}`, "workshop.register", "workshop", w.handle));
  try { await db.batch(stmts); }
  catch (e) { await db.run("DELETE FROM workshops WHERE id = ?", [w.id]); throw e; }
  return { ok: true, workshopId: w.id, accountId, recoveryCode };
}

export interface AccountRow { id: string; workshop_id: number; password_hash: string; recovery_hash: string; handle: string; name: string; status: string; approved_at: string | null }
const ACCOUNT_SQL = "SELECT a.id, a.workshop_id, a.password_hash, a.recovery_hash, w.handle, w.name, w.status, w.approved_at FROM accounts a JOIN workshops w ON w.id = a.workshop_id";
const accountByHandle = (db: Db, handle: string) => db.first<AccountRow>(`${ACCOUNT_SQL} WHERE w.handle = ?`, [handle]);
const accountById = (db: Db, id: string) => db.first<AccountRow>(`${ACCOUNT_SQL} WHERE a.id = ?`, [id]);

/** Checks the login. The same answer for an unknown name and a wrong password, so names cannot be probed. */
export async function loginAccount(db: Db, clock: Clock, login: string, password: string): Promise<{ ok: true; account: AccountRow } | { ok: false; reason: "bad_password" | "account_blocked" }> {
  const handle = login.trim().toLowerCase().replace(/^@/, "");
  const account = HANDLE.test(handle) ? await accountByHandle(db, handle) : null;
  if (!account || !(await verifyPassword(password, account.password_hash))) return { ok: false, reason: "bad_password" };
  if (account.status !== "active") return { ok: false, reason: "account_blocked" };
  await db.batch([
    { sql: "UPDATE accounts SET last_login_at = ? WHERE id = ?", params: [iso(clock), account.id] },
    auditStmt(clock, `account:${account.handle}`, "auth.login", "workshop", account.handle),
  ]);
  return { ok: true, account };
}

// ---------- Login cookie of a workshop ----------
// "a1.<account id>.<expiry seconds>.<HMAC>". The key is made from the server's secret AND the account's password hash,
// so a new password (also one set by the developer) ends every session of that account at once.
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const safeEqual = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
async function sign(secret: string, passwordHash: string, payload: string): Promise<string> {
  const material = await crypto.subtle.digest("SHA-256", enc.encode(`workshop-account-session|${secret}|${passwordHash}`));
  const key = await crypto.subtle.importKey("raw", material, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
}
export async function createAccountSession(secret: string, account: { id: string; password_hash: string }, nowSec: number): Promise<string> {
  const payload = `a1.${account.id}.${nowSec + ACCOUNT_SESSION_SECONDS}`;
  return `${payload}.${await sign(secret, account.password_hash, payload)}`;
}
/** The account behind a login cookie, or null (no cookie, expired, forged, password changed, account deleted). */
export async function accountFromSession(db: Db, secret: string, token: string, nowSec: number): Promise<AccountRow | null> {
  const m = token.match(/^(a1\.([\w-]{1,64})\.(\d{1,12}))\.([0-9a-f]{64})$/);
  if (!m || Number(m[3]) <= nowSec || Number(m[3]) > nowSec + ACCOUNT_SESSION_SECONDS) return null;
  const account = await accountById(db, m[2]);
  if (!account) return null;
  return safeEqual(await sign(secret, account.password_hash, m[1]), m[4]) ? account : null;
}
export function accountTokenFromCookie(header: string | null): string | null {
  for (const part of (header ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === ACCOUNT_COOKIE) return rest.join("=");
  }
  return null;
}
export const accountCookie = (token: string) => `${ACCOUNT_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ACCOUNT_SESSION_SECONDS}`;
export const clearedAccountCookie = () => `${ACCOUNT_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

// ---------- Developer panel ----------
export async function listAllWorkshops(db: Db) {
  return db.all<{ id: number; handle: string; name: string; status: string; created_at: string; approved_at: string | null; has_account: number; phone: string | null; last_login_at: string | null; works: number; published: number }>(
    `SELECT w.id, w.handle, w.name, w.status, w.created_at, w.approved_at, (a.id IS NOT NULL) AS has_account, a.phone, a.last_login_at,
            (SELECT COUNT(*) FROM projects p WHERE p.workshop_id = w.id AND p.deleted_at IS NULL) AS works,
            (SELECT COUNT(*) FROM public_projects p WHERE p.workshop_id = w.id) AS published
       FROM workshops w LEFT JOIN accounts a ON a.workshop_id = w.id
      ORDER BY w.id`);
}
export async function setWorkshopStatus(db: Db, clock: Clock, actor: Actor, handle: string, status: "active" | "blocked") {
  const w = await workshopByHandle(db, handle);
  if (!w) return { ok: false as const, reason: "not_found" };
  if (w.id === MAIN_WORKSHOP_ID) return { ok: false as const, reason: "main_workshop" };
  await db.batch([
    { sql: "UPDATE workshops SET status = ?, updated_at = ? WHERE id = ?", params: [status, iso(clock), w.id] },
    auditStmt(clock, actor, status === "blocked" ? "workshop.block" : "workshop.unblock", "workshop", handle),
  ]);
  return { ok: true as const };
}
/** The developer sets a new password when an owner forgot theirs (the owner's sessions end). */
export async function resetAccountPassword(db: Db, clock: Clock, actor: Actor, handle: string, password: string) {
  if (password.length < ACCOUNT_PASSWORD_MIN || password.length > 256) return { ok: false as const, reason: "password_short" };
  const account = await accountByHandle(db, handle);
  if (!account) return { ok: false as const, reason: "not_found" };
  await db.batch([
    { sql: "UPDATE accounts SET password_hash = ? WHERE id = ?", params: [await hashPassword(password), account.id] },
    auditStmt(clock, actor, "account.password_reset", "workshop", handle),
  ]);
  return { ok: true as const };
}
/** The owner changes their own password (needs the current one). */
export async function changeOwnPassword(db: Db, clock: Clock, scope: Scope, current: string, next: string) {
  const account = await accountByHandle(db, scope.handle);
  if (!account || !(await verifyPassword(current, account.password_hash))) return { ok: false as const, reason: "bad_password" };
  if (next.length < ACCOUNT_PASSWORD_MIN || next.length > 256) return { ok: false as const, reason: "password_short" };
  const hash = await hashPassword(next);
  await db.batch([
    { sql: "UPDATE accounts SET password_hash = ? WHERE id = ?", params: [hash, account.id] },
    auditStmt(clock, scope.actor, "account.password_change", "workshop", scope.handle),
  ]);
  return { ok: true as const, account: { id: account.id, password_hash: hash } };
}

/** The developer lets a new workshop's page be shown on the site. */
export async function approveWorkshop(db: Db, clock: Clock, actor: Actor, handle: string) {
  const w = await workshopByHandle(db, handle);
  if (!w) return { ok: false as const, reason: "not_found" };
  if (w.approved_at) return { ok: true as const };
  const now = iso(clock);
  await db.batch([
    { sql: "UPDATE workshops SET approved_at = ?, updated_at = ? WHERE id = ?", params: [now, now, w.id] },
    auditStmt(clock, actor, "workshop.approve", "workshop", handle),
  ]);
  return { ok: true as const };
}

/** A forgotten password: the owner's page name and recovery code set a new password. The used code is replaced by a new
 * one (returned, to show once). The same answer for an unknown name and a wrong code. */
export async function recoverAccount(db: Db, clock: Clock, login: string, code: string, password: string) {
  if (password.length < ACCOUNT_PASSWORD_MIN || password.length > 256) return { ok: false as const, reason: "password_short" };
  const handle = login.trim().toLowerCase().replace(/^@/, "");
  const account = HANDLE.test(handle) ? await accountByHandle(db, handle) : null;
  const normalized = normalizeRecoveryCode(code);
  if (!account || !account.recovery_hash || !(await verifyPassword(normalized, account.recovery_hash))) return { ok: false as const, reason: "bad_recovery_code" };
  if (account.status !== "active") return { ok: false as const, reason: "account_blocked" };
  const hash = await hashPassword(password);
  const recoveryCode = newRecoveryCode();
  await db.batch([
    { sql: "UPDATE accounts SET password_hash = ?, recovery_hash = ? WHERE id = ?", params: [hash, await hashPassword(recoveryCode), account.id] },
    auditStmt(clock, `account:${account.handle}`, "account.password_recover", "workshop", account.handle),
  ]);
  return { ok: true as const, account: { id: account.id, password_hash: hash }, recoveryCode };
}

/** The owner asks for a new recovery code (needs the current password); the old code stops working. */
export async function renewRecoveryCode(db: Db, clock: Clock, scope: Scope, current: string) {
  const account = await accountByHandle(db, scope.handle);
  if (!account || !(await verifyPassword(current, account.password_hash))) return { ok: false as const, reason: "bad_password" };
  const recoveryCode = newRecoveryCode();
  await db.batch([
    { sql: "UPDATE accounts SET recovery_hash = ? WHERE id = ?", params: [await hashPassword(recoveryCode), account.id] },
    auditStmt(clock, scope.actor, "account.recovery_renew", "workshop", scope.handle),
  ]);
  return { ok: true as const, recoveryCode };
}

/** The owner closes their page (needs the current password): it disappears from the site, its works go to the trash
 * (removed for good after 30 days, like any deleted work), and the login is deleted. The name stays taken. */
export async function deleteOwnWorkshop(db: Db, clock: Clock, scope: Scope, current: string) {
  if (scope.workshopId === MAIN_WORKSHOP_ID) return { ok: false as const, reason: "main_workshop" };
  const account = await accountByHandle(db, scope.handle);
  if (!account || !(await verifyPassword(current, account.password_hash))) return { ok: false as const, reason: "bad_password" };
  const now = iso(clock);
  await db.batch([
    { sql: "UPDATE projects SET deleted_at = ?, updated_at = ? WHERE workshop_id = ? AND deleted_at IS NULL", params: [now, now, scope.workshopId] },
    { sql: "UPDATE workshops SET status = 'blocked', settings = '{}', updated_at = ? WHERE id = ?", params: [now, scope.workshopId] },
    { sql: "DELETE FROM accounts WHERE id = ?", params: [account.id] },
    auditStmt(clock, scope.actor, "workshop.delete_own", "workshop", scope.handle),
  ]);
  return { ok: true as const };
}

// ---------- The workshop's own inbox ----------
export async function listWorkshopInquiries(db: Db, workshopId: number, limit = 100) {
  return db.all<{ id: string; created_at: string; name: string; phone: string; message: string; project_id: string | null; seen_at: string | null }>(
    "SELECT id, created_at, name, phone, message, project_id, seen_at FROM inquiries WHERE workshop_id = ? ORDER BY created_at DESC LIMIT ?", [workshopId, limit]);
}
export async function markInquiriesSeen(db: Db, clock: Clock, workshopId: number) {
  await db.run("UPDATE inquiries SET seen_at = ? WHERE workshop_id = ? AND seen_at IS NULL", [iso(clock), workshopId]);
}
