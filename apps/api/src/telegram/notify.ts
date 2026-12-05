import type { Clock, Db } from "../ports.ts";
import { iso } from "../ports.ts";

// ---------- Inquiries ----------
export interface InquiryInput { clientRequestId?: string; name?: string; phone?: string; message?: string; lang?: string; projectId?: string | null; website?: string; workshopId?: number }
export type InquiryResult = { ok: true; id: string; duplicate: boolean; discarded?: boolean } | { ok: false; errors: string[] };

export function validateInquiry(i: InquiryInput): string[] {
  const e: string[] = [];
  if (!i.clientRequestId || i.clientRequestId.length < 8 || i.clientRequestId.length > 64) e.push("request_id_invalid");
  const name = (i.name ?? "").trim(); if (!name) e.push("name_required"); else if (name.length > 100) e.push("name_too_long");
  const digits = (i.phone ?? "").replace(/\D/g, ""); if (digits.length < 9 || digits.length > 15 || (i.phone ?? "").length > 32) e.push("phone_invalid");
  const msg = (i.message ?? "").trim(); if (!msg) e.push("message_required"); else if (msg.length > 2000) e.push("message_too_long");
  if (!["uz", "ru"].includes(i.lang ?? "")) e.push("lang_invalid");
  return e;
}

export async function findInquiryByRequestId(db: Db, clientRequestId: string): Promise<string | null> {
  const existing = await db.first<{ id: string }>("SELECT id FROM inquiries WHERE client_request_id = ?", [clientRequestId]);
  return existing?.id ?? null;
}

/** Saves FIRST. Telegram is never called from here, so a Telegram outage can never lose an inquiry. */
export async function createInquiry(db: Db, clock: Clock, input: InquiryInput, newId: () => string): Promise<InquiryResult> {
  if (input.website) return { ok: true, id: "discarded", duplicate: false, discarded: true }; // honeypot field filled by bots: pretend success, store nothing
  const errors = validateInquiry(input); if (errors.length) return { ok: false, errors };
  const existing = await findInquiryByRequestId(db, input.clientRequestId!);
  if (existing) return { ok: true, id: existing, duplicate: true };
  const id = newId(); const now = iso(clock);
  const inserted = await db.run("INSERT INTO inquiries (id, client_request_id, created_at, name, phone, message, lang, project_id, notify_next_at, workshop_id) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(client_request_id) DO NOTHING",
    [id, input.clientRequestId, now, input.name!.trim(), input.phone!.trim(), input.message!.trim(), input.lang, input.projectId ?? null, now, input.workshopId ?? 1]);
  if (inserted.changes === 0) {
    const duplicate = await findInquiryByRequestId(db, input.clientRequestId!);
    if (duplicate) return { ok: true, id: duplicate, duplicate: true };
    throw new Error("inquiry_idempotency_state_invalid");
  }
  return { ok: true, id, duplicate: false };
}

// ---------- Message ----------
export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const formatTashkent = (isoUtc: string) =>
  new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(isoUtc));

export function formatInquiryMessage(i: { id: string; name: string; phone: string; message: string; created_at: string }, ambiguous: boolean,
  workshop?: { name: string; handle: string }): string {
  return [
    ambiguous ? "⚠️ <i>Takror bo‘lishi mumkin / Возможный повтор</i>" : null,
    `<b>Yangi so‘rov / Новая заявка</b> #${i.id.slice(0, 8).toUpperCase()}`,
    workshop ? `Ustaxona / Мастерская: ${escapeHtml(workshop.name)} (${escapeHtml(workshop.handle)})` : null,
    `Ism / Имя: ${escapeHtml(i.name)}`,
    `Telefon / Телефон: ${escapeHtml(i.phone)}`,
    `Xabar / Сообщение: ${escapeHtml(i.message)}`,
    `Sana / Дата: ${formatTashkent(i.created_at)} (Tashkent)`,
  ].filter(Boolean).join("\n");
}

// ---------- Outbox ----------
/** `chatId`: where the main site's inquiries go. `platformChatId`: the developer's own chat, told about new workshops
 * waiting for approval and about inquiries sent to the other workshops' pages. Either may be empty (that part is off). */
export interface TelegramConfig { token: string; chatId: string; platformChatId?: string; fetch: typeof fetch; apiBase?: string; timeoutMs?: number; leaseMs?: number }
export const backoffMs = (attempts: number) => Math.min(30_000 * 2 ** Math.max(attempts - 1, 0), 3_600_000);
// The main workshop's inquiries go to its chat; the other workshops' to the developer's chat (the owners also read
// them in their own admin panel). A part whose chat is not set is not sent at all.
const DUE_STATE = "notify_status IN ('pending','blocked') AND notify_next_at <= ? AND (notify_lease_until IS NULL OR notify_lease_until <= ?)";
function dueSql(cfg: TelegramConfig): string | null {
  const main = Boolean(cfg.chatId), others = Boolean(cfg.platformChatId);
  if (!main && !others) return null;
  return `${main && others ? "1 = 1" : main ? "workshop_id = 1" : "workshop_id <> 1"} AND ${DUE_STATE}`;
}

type Row = { id: string; name: string; phone: string; message: string; created_at: string; notify_attempts: number; notify_ambiguous: number; workshop_id: number; w_name: string | null; w_handle: string | null };

/** Safe to run concurrently and repeatedly: each inquiry is claimed with a lease, so at most one sender works on it at a time. */
export async function processOutbox(db: Db, clock: Clock, cfg: TelegramConfig, batch = 10) {
  const summary = { sent: 0, retry: 0, blocked: 0, skipped: 0 };
  const now = iso(clock);
  const DUE = dueSql(cfg);
  if (!DUE) return summary;
  const due = await db.all<{ id: string }>(`SELECT id FROM inquiries WHERE ${DUE} ORDER BY notify_next_at LIMIT ?`, [now, now, batch]);
  for (const { id } of due) {
    const lease = new Date(clock.now().getTime() + (cfg.leaseMs ?? 60_000)).toISOString();
    // A lease that was never cleared means an earlier attempt may have been cut off after sending: flag as ambiguous.
    const claim = await db.run(
      `UPDATE inquiries SET notify_lease_until = ?, notify_attempts = notify_attempts + 1,
         notify_ambiguous = CASE WHEN notify_lease_until IS NOT NULL THEN 1 ELSE notify_ambiguous END
       WHERE id = ? AND ${DUE}`, [lease, id, now, now]);
    if (claim.changes !== 1) { summary.skipped++; continue; }
    const row = (await db.first<Row>(`SELECT i.id, i.name, i.phone, i.message, i.created_at, i.notify_attempts, i.notify_ambiguous, i.workshop_id,
        w.name AS w_name, w.handle AS w_handle FROM inquiries i LEFT JOIN workshops w ON w.id = i.workshop_id WHERE i.id = ?`, [id]))!;
    const main = row.workshop_id === 1;
    const text = formatInquiryMessage(row, row.notify_ambiguous === 1, main ? undefined : { name: row.w_name ?? "?", handle: row.w_handle ?? "?" });
    const fail = (status: "pending" | "blocked", delayMs: number, error: string, ambiguous = false) =>
      db.run("UPDATE inquiries SET notify_status = ?, notify_next_at = ?, notify_lease_until = NULL, notify_last_error = ?, notify_ambiguous = MAX(notify_ambiguous, ?) WHERE id = ?",
        [status, new Date(clock.now().getTime() + delayMs).toISOString(), error, ambiguous ? 1 : 0, id]);
    try {
      const res = await cfg.fetch(`${cfg.apiBase ?? "https://api.telegram.org"}/bot${cfg.token}/sendMessage`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: main ? cfg.chatId : cfg.platformChatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: { message_id?: number }; parameters?: { retry_after?: number } };
      if (res.ok && body.ok) {
        await db.run("UPDATE inquiries SET notify_status = 'sent', telegram_message_id = ?, notified_at = ?, notify_lease_until = NULL, notify_last_error = NULL WHERE id = ?", [body.result?.message_id ?? null, iso(clock), id]);
        summary.sent++;
      } else if (res.status === 429) { await fail("pending", ((body.parameters?.retry_after ?? 30) + 1) * 1000, "telegram_429"); summary.retry++; }
      else if (res.status >= 500) { await fail("pending", backoffMs(row.notify_attempts), `telegram_${res.status}`); summary.retry++; }
      else { await fail("blocked", 3_600_000, `telegram_${res.status}`); summary.blocked++; } // 400/401/403/404: needs a human (token, chat id); retried hourly
    } catch (e) {
      const name = (e as Error).name; const ambiguous = name === "TimeoutError" || name === "AbortError" || /ECONNRESET/.test(String((e as { cause?: { code?: string } }).cause?.code));
      // Only the error CLASS is stored: error messages can contain the request URL, which contains the bot token.
      await fail("pending", backoffMs(row.notify_attempts), `network_${name}`, ambiguous); summary.retry++;
    }
  }
  return summary;
}

// ---------- New workshops waiting for approval (to the developer) ----------
export function formatWorkshopNotice(w: { name: string; handle: string; phone: string; created_at: string }): string {
  return [
    "<b>Yangi ustaxona tasdiqlashni kutmoqda / Новая мастерская ждёт одобрения</b>",
    `Nomi / Название: ${escapeHtml(w.name)}`,
    `Sahifa / Страница: ${escapeHtml(w.handle)}`,
    `Telefon / Телефон: ${escapeHtml(w.phone)}`,
    `Sana / Дата: ${formatTashkent(w.created_at)} (Tashkent)`,
    "Admin → Ustaxonalar → Tasdiqlash / Админка → Мастерские → Одобрить",
  ].join("\n");
}

/** Tells the developer about each new workshop once. A failed send is retried by the next cron run. */
export async function processWorkshopNotices(db: Db, clock: Clock, cfg: TelegramConfig, batch = 10): Promise<number> {
  if (!cfg.platformChatId) return 0;
  const due = await db.all<{ id: number; name: string; handle: string; created_at: string; phone: string | null }>(
    `SELECT w.id, w.name, w.handle, w.created_at, a.phone FROM workshops w LEFT JOIN accounts a ON a.workshop_id = w.id
     WHERE w.id <> 1 AND w.notified_at IS NULL AND w.approved_at IS NULL AND w.status = 'active' ORDER BY w.id LIMIT ?`, [batch]);
  let sent = 0;
  for (const w of due) {
    // Claimed first, so two runs at once never send the same notice twice.
    const claim = await db.run("UPDATE workshops SET notified_at = ? WHERE id = ? AND notified_at IS NULL", [iso(clock), w.id]);
    if (claim.changes !== 1) continue;
    let ok = false;
    try {
      const res = await cfg.fetch(`${cfg.apiBase ?? "https://api.telegram.org"}/bot${cfg.token}/sendMessage`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: cfg.platformChatId, text: formatWorkshopNotice({ ...w, phone: w.phone ?? "" }), parse_mode: "HTML", disable_web_page_preview: true }),
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 10_000),
      });
      ok = res.ok && Boolean(((await res.json().catch(() => ({}))) as { ok?: boolean }).ok);
    } catch { ok = false; } // nothing of the error is kept: its message can contain the URL with the bot token
    if (ok) sent++;
    else await db.run("UPDATE workshops SET notified_at = NULL WHERE id = ?", [w.id]);
  }
  return sent;
}
