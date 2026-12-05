import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "../support/sqlite-db.ts";
import { fakeClock } from "../support/fixtures.ts";
import { backoffMs, createInquiry, formatInquiryMessage, formatWorkshopNotice, processOutbox, processWorkshopNotices } from "../../apps/api/src/telegram/notify.ts";
import { registerWorkshop } from "../../apps/api/src/workshops/workshops.ts";
import type { TelegramConfig } from "../../apps/api/src/telegram/notify.ts";

const TOKEN = "0000000000:FICTIONAL-TOKEN-NOT-REAL";
const good = { clientRequestId: "req-00000001", name: "Test Mijoz", phone: "+998 00 000 00 00", message: "Oshxona kerak <b>tez</b> & arzon", lang: "uz" };
let seq = 0; const newId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
type Call = { url: string; body: { chat_id: string; text: string } };
function fakeFetch(script: Array<"ok" | 429 | 500 | 401 | "net" | "timeout">, delayMs = 0) {
  const calls: Call[] = []; let i = 0;
  const f = (async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) }); const step = script[Math.min(i++, script.length - 1)];
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (step === "net") throw Object.assign(new Error(`fetch failed for ${url}`), { name: "TypeError" });
    if (step === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    if (step === "ok") return new Response(JSON.stringify({ ok: true, result: { message_id: 4242 } }), { status: 200 });
    return new Response(JSON.stringify({ ok: false, parameters: step === 429 ? { retry_after: 17 } : undefined }), { status: step });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const cfg = (f: typeof fetch): TelegramConfig => ({ token: TOKEN, chatId: "-100fictional", fetch: f, apiBase: "http://localhost:0" });
async function env() { const { db, raw } = freshDb(); const clock = fakeClock(); const r = await createInquiry(db, clock, good, newId); assert.ok(r.ok); return { db, raw, clock, id: (r as { id: string }).id }; }
const row = (e: { db: ReturnType<typeof freshDb>["db"]; id: string }) => e.db.first<Record<string, unknown>>("SELECT * FROM inquiries WHERE id = ?", [e.id]);

test("inquiry is validated: errors are returned as codes the UI can translate", async () => {
  const { db } = freshDb(); const clock = fakeClock();
  assert.deepEqual(await createInquiry(db, clock, { ...good, name: " ", phone: "12", message: "", lang: "en", clientRequestId: "x" }, newId), { ok: false, errors: ["request_id_invalid", "name_required", "phone_invalid", "message_required", "lang_invalid"] });
});
test("a double-submit with the same request id returns the same inquiry (no duplicate row)", async () => {
  const { db } = freshDb(); const clock = fakeClock(); const a = await createInquiry(db, clock, good, newId); const b = await createInquiry(db, clock, good, newId);
  assert.ok(a.ok && b.ok && a.id === b.id && b.duplicate && !a.duplicate); assert.equal((await db.all("SELECT 1 FROM inquiries")).length, 1);
});
test("honeypot: a filled hidden field is silently discarded and stores nothing", async () => {
  const { db } = freshDb(); const r = await createInquiry(db, fakeClock(), { ...good, website: "http://spam.example" }, newId);
  assert.deepEqual(r, { ok: true, id: "discarded", duplicate: false, discarded: true }); assert.equal((await db.all("SELECT 1 FROM inquiries")).length, 0);
});
test("success: one Telegram call with name, phone, message and Tashkent date; HTML escaped; token only in the URL", async () => {
  const e = await env(); const { f, calls } = fakeFetch(["ok"]);
  assert.deepEqual(await processOutbox(e.db, e.clock, cfg(f)), { sent: 1, retry: 0, blocked: 0, skipped: 0 });
  const t = calls[0].body.text; assert.match(t, /Test Mijoz/); assert.match(t, /\+998 00 000 00 00/); assert.match(t, /01\.03\.2026, 15:00/);
  assert.match(t, /Oshxona kerak &lt;b&gt;tez&lt;\/b&gt; &amp; arzon/); assert.ok(!t.includes(TOKEN)); assert.ok(calls[0].url.includes(`/bot${TOKEN}/sendMessage`));
  const r = (await row(e))!; assert.deepEqual([r.notify_status, r.telegram_message_id, r.notify_last_error], ["sent", 4242, null]);
});
test("duplicate prevention: once sent, later runs never send the same inquiry again", async () => {
  const e = await env(); const { f, calls } = fakeFetch(["ok"]); await processOutbox(e.db, e.clock, cfg(f)); e.clock.advance(3_600_000);
  assert.deepEqual(await processOutbox(e.db, e.clock, cfg(f)), { sent: 0, retry: 0, blocked: 0, skipped: 0 }); assert.equal(calls.length, 1);
});
test("Telegram down (500): the inquiry stays saved, is retried with exponential backoff, and is delivered when Telegram returns", async () => {
  const e = await env(); const { f, calls } = fakeFetch([500, 500, 500, "ok"]);
  await processOutbox(e.db, e.clock, cfg(f)); let r = (await row(e))!; assert.deepEqual([r.notify_status, r.notify_attempts, r.notify_last_error], ["pending", 1, "telegram_500"]);
  assert.deepEqual(await processOutbox(e.db, e.clock, cfg(f)), { sent: 0, retry: 0, blocked: 0, skipped: 0 }, "not retried before its time");
  e.clock.advance(30_000); await processOutbox(e.db, e.clock, cfg(f)); e.clock.advance(60_000); await processOutbox(e.db, e.clock, cfg(f));
  e.clock.advance(120_000); assert.deepEqual(await processOutbox(e.db, e.clock, cfg(f)), { sent: 1, retry: 0, blocked: 0, skipped: 0 });
  assert.equal(calls.length, 4); assert.equal((await row(e))!.notify_status, "sent");
});
test("backoff doubles and is capped at one hour", () => { assert.deepEqual([1, 2, 3, 4].map(backoffMs), [30_000, 60_000, 120_000, 240_000]); assert.equal(backoffMs(50), 3_600_000); });
test("rate limit (429): waits for Telegram's retry_after before trying again", async () => {
  const e = await env(); const { f, calls } = fakeFetch([429, "ok"]); await processOutbox(e.db, e.clock, cfg(f));
  e.clock.advance(10_000); await processOutbox(e.db, e.clock, cfg(f)); assert.equal(calls.length, 1);
  e.clock.advance(9_000); await processOutbox(e.db, e.clock, cfg(f)); assert.equal(calls.length, 2); assert.equal((await row(e))!.notify_status, "sent");
});
test("bad token (401): marked blocked for a human, retried hourly, and delivered after the token is fixed", async () => {
  const e = await env(); const bad = fakeFetch([401]); assert.deepEqual(await processOutbox(e.db, e.clock, cfg(bad.f)), { sent: 0, retry: 0, blocked: 1, skipped: 0 });
  assert.deepEqual([(await row(e))!.notify_status, (await row(e))!.notify_last_error], ["blocked", "telegram_401"]);
  e.clock.advance(3_600_000); const fixed = fakeFetch(["ok"]); await processOutbox(e.db, e.clock, cfg(fixed.f)); assert.equal((await row(e))!.notify_status, "sent");
});
test("a lost reply (timeout) is flagged as a possible duplicate and the retry says so", async () => {
  const e = await env(); const { f, calls } = fakeFetch(["timeout", "ok"]); await processOutbox(e.db, e.clock, cfg(f)); assert.equal((await row(e))!.notify_ambiguous, 1);
  e.clock.advance(30_000); await processOutbox(e.db, e.clock, cfg(f)); assert.match(calls[1].body.text, /Takror bo‘lishi mumkin/); assert.doesNotMatch(calls[0].body.text, /Takror/);
});
test("a plain network failure is NOT flagged ambiguous", async () => { const e = await env(); await processOutbox(e.db, e.clock, cfg(fakeFetch(["net"]).f)); assert.equal((await row(e))!.notify_ambiguous, 0); });
test("two workers at the same moment send exactly once (lease claim)", async () => {
  const e = await env(); const { f, calls } = fakeFetch(["ok"], 25);
  const [a, b] = await Promise.all([processOutbox(e.db, e.clock, cfg(f)), processOutbox(e.db, e.clock, cfg(f))]);
  assert.equal(calls.length, 1); assert.equal(a.sent + b.sent, 1);
});
test("a worker that died mid-send: the lease blocks others until it expires, then the retry is flagged ambiguous", async () => {
  const e = await env(); const lease = new Date(e.clock.now().getTime() + 60_000).toISOString();
  await e.db.run("UPDATE inquiries SET notify_lease_until = ?, notify_attempts = 1 WHERE id = ?", [lease, e.id]);
  const { f, calls } = fakeFetch(["ok"]); await processOutbox(e.db, e.clock, cfg(f)); assert.equal(calls.length, 0);
  e.clock.advance(61_000); await processOutbox(e.db, e.clock, cfg(f)); assert.equal(calls.length, 1); assert.match(calls[0].body.text, /Takror/);
});
test("never lost: 30 consecutive failures leave the inquiry saved and still pending", async () => {
  const e = await env(); const { f } = fakeFetch([500]);
  for (let i = 0; i < 30; i++) { await processOutbox(e.db, e.clock, cfg(f)); e.clock.advance(3_600_000); }
  const r = (await row(e))!; assert.equal(r.notify_status, "pending"); assert.equal(r.name, "Test Mijoz");
});
test("the bot token is never written to the database, even when the network error message contains it", async () => {
  const e = await env(); await processOutbox(e.db, e.clock, cfg(fakeFetch(["net"]).f));
  const dump = JSON.stringify(e.raw.prepare("SELECT * FROM inquiries").all()) + JSON.stringify(e.raw.prepare("SELECT * FROM audit_log").all());
  assert.ok(!dump.includes(TOKEN)); assert.ok(!dump.includes("FICTIONAL-TOKEN"));
});
test("message formatting escapes HTML in every customer-controlled field", () => {
  const m = formatInquiryMessage({ id: "abcdef12-0000", name: "<i>x</i>", phone: "<b>1</b>", message: "&", created_at: "2026-03-01T10:00:00.000Z" }, false);
  assert.ok(!/<i>x|<b>1/.test(m)); assert.match(m, /#ABCDEF12/);
});

// ---------- The developer's own chat: other workshops' inquiries and new workshops ----------
const PLATFORM = "6000000001";
const both = (f: typeof fetch): TelegramConfig => ({ ...cfg(f), platformChatId: PLATFORM });
async function newWorkshop(db: ReturnType<typeof freshDb>["db"], clock: ReturnType<typeof fakeClock>, handle = "oq-mebel") {
  const r = await registerWorkshop(db, clock, newId, { name: "Oq Mebel", handle, phone: "+998 90 111 22 33", password: "longpassword1" });
  assert.ok(r.ok); return (r as { workshopId: number }).workshopId;
}

test("another workshop's inquiry goes to the developer's chat, names the workshop; the main site's stays in its own chat", async () => {
  const { db } = freshDb(); const clock = fakeClock(); const ws = await newWorkshop(db, clock);
  await createInquiry(db, clock, good, newId);
  await createInquiry(db, clock, { ...good, clientRequestId: "req-00000002", workshopId: ws }, newId);
  const { f, calls } = fakeFetch(["ok"]);
  assert.equal((await processOutbox(db, clock, both(f))).sent, 2);
  const main = calls.find((c) => c.body.chat_id === "-100fictional")!, other = calls.find((c) => c.body.chat_id === PLATFORM)!;
  assert.doesNotMatch(main.body.text, /Мастерская/);
  assert.match(other.body.text, /Мастерская: Oq Mebel \(oq-mebel\)/);
});
test("without the developer's chat, other workshops' inquiries are not sent (only kept in their panel)", async () => {
  const { db } = freshDb(); const clock = fakeClock(); const ws = await newWorkshop(db, clock);
  await createInquiry(db, clock, { ...good, workshopId: ws }, newId);
  const { f, calls } = fakeFetch(["ok"]);
  assert.equal((await processOutbox(db, clock, cfg(f))).sent, 0); assert.equal(calls.length, 0);
});
test("only the developer's chat set: the main site's inquiries wait, other workshops' are sent", async () => {
  const { db } = freshDb(); const clock = fakeClock(); const ws = await newWorkshop(db, clock);
  await createInquiry(db, clock, good, newId);
  await createInquiry(db, clock, { ...good, clientRequestId: "req-00000002", workshopId: ws }, newId);
  const { f, calls } = fakeFetch(["ok"]);
  await processOutbox(db, clock, { ...cfg(f), chatId: "", platformChatId: PLATFORM });
  assert.deepEqual(calls.map((c) => c.body.chat_id), [PLATFORM]);
});
test("a new workshop is announced to the developer once, with name, page and phone; a failed send is retried", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await newWorkshop(db, clock);
  const failing = fakeFetch([500]);
  assert.equal(await processWorkshopNotices(db, clock, both(failing.f)), 0); assert.equal(failing.calls.length, 1);
  const { f, calls } = fakeFetch(["ok"]);
  assert.equal(await processWorkshopNotices(db, clock, both(f)), 1);
  assert.equal(await processWorkshopNotices(db, clock, both(f)), 0);
  assert.equal(calls.length, 1); assert.equal(calls[0].body.chat_id, PLATFORM);
  assert.match(calls[0].body.text, /ждёт одобрения/); assert.match(calls[0].body.text, /oq-mebel/); assert.match(calls[0].body.text, /\+998 90 111 22 33/);
  assert.match(calls[0].body.text, /Oq Mebel/);
});
test("workshop notices: nothing without the developer's chat; approved or old workshops are not announced", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await newWorkshop(db, clock, "bir-mebel"); await newWorkshop(db, clock, "ikki-mebel");
  const { f, calls } = fakeFetch(["ok"]);
  assert.equal(await processWorkshopNotices(db, clock, cfg(f)), 0);
  await db.run("UPDATE workshops SET approved_at = ? WHERE handle = 'bir-mebel'", [clock.now().toISOString()]);
  assert.equal(await processWorkshopNotices(db, clock, both(f)), 1);
  assert.match(calls[0].body.text, /ikki-mebel/);
  // The main workshop (USTA) is never announced.
  assert.equal((await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM workshops WHERE id = 1 AND notified_at IS NULL"))!.n, 0);
});
test("two runs at the same moment announce a new workshop exactly once", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await newWorkshop(db, clock);
  const { f, calls } = fakeFetch(["ok"], 25);
  const [a, b] = await Promise.all([processWorkshopNotices(db, clock, both(f)), processWorkshopNotices(db, clock, both(f))]);
  assert.equal(calls.length, 1); assert.equal(a + b, 1);
});
test("the new-workshop notice escapes HTML in what the owner typed", () => {
  const m = formatWorkshopNotice({ name: "<b>x</b>", handle: "a-b", phone: "<i>1</i>", created_at: "2026-03-01T10:00:00.000Z" });
  assert.ok(!/<b>x|<i>1/.test(m)); assert.match(m, /&lt;b&gt;x/);
});
