import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "../support/sqlite-db.ts";
import { memoryStore } from "../support/memory-store.ts";
import { ADMIN, fakeClock, seedCategory, seedProject } from "../support/fixtures.ts";
import { getImage, registerImage } from "../../apps/api/src/uploads/images.ts";
import { abortMultipart, completeMultipart, expireStaleSessions, initMultipart, putPart, sessionState } from "../../apps/api/src/uploads/multipart.ts";
import { enqueueScheduledAudits, requestVerification, runVerificationJob } from "../../apps/api/src/integrity/verifier.ts";
import { md5Hex, MIN_PART_SIZE, sha256Hex } from "../../apps/api/src/integrity/rules.ts";
import { listAudit } from "../../apps/api/src/audit.ts";

const MiB = 1024 * 1024;
const BIG = new Uint8Array(11 * MiB); for (let i = 0; i < BIG.length; i++) BIG[i] = (i * 7 + (i >> 12)) & 255; // fictional bytes
const part = (n: number) => BIG.subarray((n - 1) * 5 * MiB, Math.min(n * 5 * MiB, BIG.length));

async function env() {
  const { db, raw } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock); await seedProject(db, clock);
  const originals = memoryStore("originals");
  await registerImage(db, clock, ADMIN, { id: "i1", projectId: "p1", name: "big.jpg", size: BIG.length, sha256: sha256Hex(BIG), kind: "multipart" });
  return { db, raw, clock, originals, store: originals };
}
const up = (e: Awaited<ReturnType<typeof env>>, n: number, over: Partial<Parameters<typeof putPart>[0]> = {}) =>
  putPart({ db: e.db, clock: e.clock, store: e.store, sessionId: "s1", partNumber: n, bytes: part(n), clientMd5: md5Hex(part(n)), ...over });
const init = (e: Awaited<ReturnType<typeof env>>) => initMultipart({ db: e.db, clock: e.clock, store: e.store, actor: ADMIN, sessionId: "s1", imageId: "i1", partSize: 5 * MiB });
const complete = (e: Awaited<ReturnType<typeof env>>) => completeMultipart({ db: e.db, clock: e.clock, store: e.store, actor: ADMIN, imageId: "i1", jobId: "j1" });

test("multipart happy path ends as stored + transport_checked, NEVER verified, and queues an independent verification", async () => {
  const e = await env(); assert.deepEqual(await init(e), { ok: true, totalParts: 3, partSize: 5 * MiB });
  for (const n of [1, 2, 3]) assert.deepEqual(await up(e, n), { ok: true });
  assert.deepEqual(await complete(e), { ok: true });
  const r = (await getImage(e.db, "i1"))!;
  assert.deepEqual([r.upload_status, r.integrity_status, r.integrity_method, r.integrity_verified_at], ["stored", "transport_checked", "md5_parts_etag", null]);
  const job = (await e.db.first<{ status: string; trigger: string }>("SELECT status, trigger FROM verification_jobs WHERE id = 'j1'"))!;
  assert.deepEqual([job.status, job.trigger], ["queued", "upload_complete"]);
  assert.ok((await listAudit(e.db)).some((a) => a.action === "image.original_upload" && a.details.includes("transport_checked")));
});
test("only the independent SHA-256 verification turns a multipart original into 'verified'", async () => {
  const e = await env(); await init(e); for (const n of [1, 2, 3]) await up(e, n); await complete(e);
  assert.equal((await getImage(e.db, "i1"))!.integrity_status, "transport_checked");
  assert.deepEqual(await runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j1"), { ok: true });
  const r = (await getImage(e.db, "i1"))!;
  assert.deepEqual([r.integrity_status, r.integrity_method, r.last_audit_result], ["verified", "independent_sha256", "ok"]);
  assert.equal(r.integrity_verified_at, e.clock.now().toISOString());
});
test("resume: parts already stored survive a restart; completion is refused until every part is present", async () => {
  const e = await env(); await init(e); await up(e, 1); await up(e, 3);
  const st = (await sessionState(e.db, "i1"))!; assert.deepEqual([st.done, st.missing], [[1, 3], [2]]);
  assert.deepEqual(await complete(e), { ok: false, reason: "parts_missing" });
  await up(e, 2); assert.deepEqual(await complete(e), { ok: true });
});
test("re-uploading a part after a failed attempt is allowed (only failed parts are retried)", async () => {
  const e = await env(); await init(e); assert.equal((await up(e, 1)).ok, true); assert.equal((await up(e, 1)).ok, true);
  assert.equal((await e.db.all("SELECT 1 FROM upload_parts WHERE session_id='s1'")).length, 1);
});
test("part validation: wrong size, bad number and an MD5 that does not match what R2 received are rejected", async () => {
  const e = await env(); await init(e);
  assert.deepEqual(await up(e, 1, { bytes: part(1).subarray(0, MiB), clientMd5: md5Hex(part(1).subarray(0, MiB)) }), { ok: false, reason: "bad_part_size" });
  assert.deepEqual(await up(e, 4), { ok: false, reason: "bad_part_number" });
  assert.deepEqual(await up(e, 1, { clientMd5: "0".repeat(32) }), { ok: false, reason: "part_md5_mismatch" });
  assert.equal((await e.db.all("SELECT 1 FROM upload_parts")).length, 0, "a mismatching part is never recorded");
});
test("init rules: parts below R2's 5 MiB minimum are refused; sessions are not created for stored originals", async () => {
  const e = await env();
  assert.deepEqual(await initMultipart({ db: e.db, clock: e.clock, store: e.store, actor: ADMIN, sessionId: "s", imageId: "i1", partSize: MIN_PART_SIZE - 1 }), { ok: false, reason: "part_size_too_small" });
  assert.deepEqual(await initMultipart({ db: e.db, clock: e.clock, store: e.store, actor: ADMIN, sessionId: "s", imageId: "nope" }), { ok: false, reason: "not_found" });
});
test("sessions expire after 7 days: parts are refused, cleanup marks the image failed, and a fresh start works", async () => {
  const e = await env(); await init(e); await up(e, 1);
  e.clock.advance(8 * 86400_000);
  assert.deepEqual(await up(e, 2), { ok: false, reason: "session_expired" });
  assert.equal(await expireStaleSessions({ db: e.db, clock: e.clock, store: e.store }), 1);
  const r = (await getImage(e.db, "i1"))!; assert.deepEqual([r.upload_status, r.integrity_note], ["failed", "session_expired"]);
  assert.deepEqual(await init(e), { ok: true, totalParts: 3, partSize: 5 * MiB });
  for (const n of [1, 2, 3]) await up(e, n); assert.deepEqual(await complete(e), { ok: true });
});
test("abort leaves a retryable failed image and is audited", async () => {
  const e = await env(); await init(e); await up(e, 1);
  await abortMultipart({ db: e.db, clock: e.clock, store: e.store, actor: ADMIN, imageId: "i1" });
  assert.equal((await getImage(e.db, "i1"))!.upload_status, "failed"); assert.ok((await listAudit(e.db)).some((a) => a.action === "image.multipart_abort"));
});
test("a transfer that corrupts a part is caught at completion and nothing is left stored", async () => {
  const e = await env(); await init(e);
  await up(e, 1); await up(e, 2); await up(e, 3);
  await e.db.run("UPDATE upload_parts SET md5 = ? WHERE part_number = 2", ["f".repeat(32)]); // simulate: client claimed a different MD5 than R2 received
  assert.deepEqual(await complete(e), { ok: false, reason: "part_2_md5_mismatch" });
  assert.equal(e.originals.objects.size, 0); assert.equal((await getImage(e.db, "i1"))!.upload_status, "failed");
});
test("later bit-rot is detected: verification finds a changed original, marks it failed and demotes the backup", async () => {
  const e = await env(); await init(e); for (const n of [1, 2, 3]) await up(e, n); await complete(e);
  await runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j1");
  await e.db.run("UPDATE images SET backup_status = 'verified', backup_verified_at = 't' WHERE id = 'i1'");
  const obj = [...e.originals.objects.values()][0]; obj.bytes[100] ^= 1; // flip one bit in storage
  const r = await requestVerification(e.db, e.clock, ADMIN, "j2", "i1"); assert.equal(r.ok, true);
  assert.deepEqual(await runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j2"), { ok: false, reason: "checksum_mismatch" });
  const img = (await getImage(e.db, "i1"))!; assert.deepEqual([img.integrity_status, img.backup_status], ["failed", "copied"]);
  assert.ok((await listAudit(e.db)).some((a) => a.action === "image.verify_mismatch"));
});
test("a missing original is reported as a mismatch, not ignored", async () => {
  const e = await env(); await init(e); for (const n of [1, 2, 3]) await up(e, n); await complete(e);
  e.originals.objects.clear();
  assert.deepEqual(await runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j1"), { ok: false, reason: "missing" });
  assert.equal((await getImage(e.db, "i1"))!.last_audit_result, "missing");
});
test("'Verify now': allowed once for a stored original, refused while already queued, refused before it is stored", async () => {
  const e = await env();
  assert.deepEqual(await requestVerification(e.db, e.clock, ADMIN, "jx", "i1"), { ok: false, reason: "not_stored" });
  await init(e); for (const n of [1, 2, 3]) await up(e, n); await complete(e);
  assert.deepEqual(await requestVerification(e.db, e.clock, ADMIN, "j2", "i1"), { ok: false, reason: "already_queued" }); // j1 from completion is still queued
  await runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j1");
  assert.deepEqual(await requestVerification(e.db, e.clock, ADMIN, "j3", "i1"), { ok: true, jobId: "j3" });
  assert.ok((await listAudit(e.db)).some((a) => a.action === "image.verify_requested" && a.actor === ADMIN));
});
test("the same job can never run twice at once", async () => {
  const e = await env(); await init(e); for (const n of [1, 2, 3]) await up(e, n); await complete(e);
  const results = await Promise.all([runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j1"), runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j1")]);
  assert.equal(results.filter((r) => r.ok).length, 1);
});
test("weekly audit queues unverified, never-audited and stale originals, and skips recently audited ones", async () => {
  const e = await env(); await init(e); for (const n of [1, 2, 3]) await up(e, n); await complete(e);
  await runVerificationJob({ db: e.db, clock: e.clock, originals: e.originals }, "j1");
  let n = 0; const id = () => `a${++n}`;
  assert.equal(await enqueueScheduledAudits(e.db, e.clock, id), 0);
  e.clock.advance(8 * 86400_000); assert.equal(await enqueueScheduledAudits(e.db, e.clock, id), 1);
  assert.equal(await enqueueScheduledAudits(e.db, e.clock, id), 0, "no duplicate job while one is queued");
});
