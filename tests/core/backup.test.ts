import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "../support/sqlite-db.ts";
import { memoryStore } from "../support/memory-store.ts";
import { ADMIN, fakeClock, seedCategory, seedImage, seedProject } from "../support/fixtures.ts";
import { backupAllObjects, buildManifest, checkConsistency, copyOriginalToBackup, exportDatabase, restoreDatabase, restoreObjects, verifyBackupCopy, TABLE_ORDER } from "../../apps/api/src/backup/backup.ts";
import { getImage, registerImage, rowToState } from "../../apps/api/src/uploads/images.ts";
import { isFullyBackedUp } from "../../packages/shared/src/status.ts";
import { listPublic, publishProject } from "../../apps/api/src/projects/service.ts";
import { createInquiry } from "../../apps/api/src/telegram/notify.ts";
import { listAudit } from "../../apps/api/src/audit.ts";

async function populated() {
  const { db, raw } = freshDb(); const clock = fakeClock(); const originals = memoryStore("originals"), publicStore = memoryStore("public"), backup = memoryStore("backup");
  await seedCategory(db, clock); await seedCategory(db, clock, 2, "wardrobes");
  const o = { db, clock, originals, publicStore };
  await seedProject(db, clock, "p1"); await seedImage(o, "p1", "i1", { seed: 1 }); await seedImage(o, "p1", "i2", { seed: 2 }); await publishProject(db, clock, ADMIN, "p1");
  await seedProject(db, clock, "p2"); await seedImage(o, "p2", "i3", { seed: 3 }); await publishProject(db, clock, ADMIN, "p2");
  await createInquiry(db, clock, { clientRequestId: "req-restore-01", name: "Test Mijoz", phone: "+998 00 000 00 00", message: "Fictional message", lang: "uz" }, () => "00000000-0000-4000-8000-0000000000aa");
  return { db, raw, clock, originals, publicStore, backup };
}
const dumpAll = (raw: ReturnType<typeof freshDb>["raw"]) => Object.fromEntries(TABLE_ORDER.map((t) => [t, raw.prepare(`SELECT * FROM ${t}`).all()]));

test("per-original backup status: none -> copied -> verified, and 'fully backed up' needs all of them", async () => {
  const e = await populated(); const a = { db: e.db, clock: e.clock, originals: e.originals, backup: e.backup, actor: ADMIN };
  assert.equal((await getImage(e.db, "i1"))!.backup_status, "none");
  assert.deepEqual(await copyOriginalToBackup({ ...a, imageId: "i1" }), { ok: true }); assert.equal((await getImage(e.db, "i1"))!.backup_status, "copied");
  assert.deepEqual(await verifyBackupCopy({ db: e.db, clock: e.clock, backup: e.backup, actor: ADMIN, imageId: "i1" }), { ok: true });
  assert.equal((await getImage(e.db, "i1"))!.backup_status, "verified");
  const all = async () => (await e.db.all<never>("SELECT * FROM images WHERE project_id = 'p1'")).map((r) => rowToState(r));
  assert.equal(isFullyBackedUp(await all()), false);
  await copyOriginalToBackup({ ...a, imageId: "i2" }); await verifyBackupCopy({ db: e.db, clock: e.clock, backup: e.backup, actor: ADMIN, imageId: "i2" });
  assert.equal(isFullyBackedUp(await all()), true);
});
test("a backup of an original whose integrity is not verified can be copied but never marked verified", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock); await seedProject(db, clock);
  await registerImage(db, clock, ADMIN, { id: "m1", projectId: "p1", name: "m.jpg", size: 10, sha256: "a".repeat(64), kind: "multipart" });
  await db.run("UPDATE images SET upload_status='stored', integrity_status='transport_checked', integrity_method='md5_parts_etag', original_key='originals/p1/m1/x' WHERE id='m1'");
  assert.deepEqual(await verifyBackupCopy({ db, clock, backup: memoryStore(), actor: ADMIN, imageId: "m1" }), { ok: false, reason: "integrity_required" });
});
test("a corrupted backup copy is detected: status becomes failed, with an audit entry", async () => {
  const e = await populated(); await copyOriginalToBackup({ db: e.db, clock: e.clock, originals: e.originals, backup: e.backup, actor: ADMIN, imageId: "i1" });
  [...e.backup.objects.values()][0].bytes[10] ^= 1;
  assert.deepEqual(await verifyBackupCopy({ db: e.db, clock: e.clock, backup: e.backup, actor: ADMIN, imageId: "i1" }), { ok: false, reason: "checksum_mismatch" });
  assert.equal((await getImage(e.db, "i1"))!.backup_status, "failed"); assert.ok((await listAudit(e.db)).some((a) => a.action === "backup.verify_failed"));
});
test("database export restores into a fresh database with identical contents and valid foreign keys", async () => {
  const e = await populated(); const exp = await exportDatabase(e.db, e.clock);
  const fresh = freshDb(); const r = await restoreDatabase(fresh.db, e.clock, exp.json);
  assert.equal(r.ok, true); if (r.ok) assert.deepEqual(r.counts, exp.counts);
  const before = dumpAll(e.raw), after = dumpAll(fresh.raw);
  for (const t of TABLE_ORDER) { const expected = t === "audit_log" ? before[t].length + 1 : before[t].length; assert.equal(after[t].length, expected, t); if (t !== "audit_log") assert.deepEqual(after[t], before[t], t); }
  assert.equal(fresh.raw.prepare("PRAGMA foreign_key_check").all().length, 0);
  assert.equal((await listAudit(fresh.db))[0].action, "backup.restore");
});
test("restore refuses a non-empty target, bad input, and incomplete exports", async () => {
  const e = await populated(); const exp = await exportDatabase(e.db, e.clock);
  assert.deepEqual(await restoreDatabase(e.db, e.clock, exp.json), { ok: false, reason: "target_not_empty" });
  assert.deepEqual(await restoreDatabase(freshDb().db, e.clock, "not json"), { ok: false, reason: "not_json" });
  assert.deepEqual(await restoreDatabase(freshDb().db, e.clock, JSON.stringify({ format: 2 })), { ok: false, reason: "bad_format" });
  const broken = JSON.parse(exp.json); delete broken.tables.images; assert.deepEqual(await restoreDatabase(freshDb().db, e.clock, JSON.stringify(broken)), { ok: false, reason: "missing_table_images" });
});
test("FULL RESTORE DRILL: database + originals + public variants rebuilt from backups into empty systems; public site identical; nothing missing", async () => {
  const e = await populated(); const before = await listPublic(e.db, { locale: "ru" }); const bytesBefore = new Map([...e.originals.objects].map(([k, v]) => [k, Buffer.from(v.bytes).toString("hex")]));
  assert.equal((await checkConsistency({ db: e.db, originals: e.originals, publicStore: e.publicStore, deep: true })).ok, true);
  const exp = await exportDatabase(e.db, e.clock); const copied = await backupAllObjects(e); assert.equal(copied, 3 + 9);
  // disaster: everything is gone
  const n = { ...freshDb(), originals: memoryStore("o2"), publicStore: memoryStore("p2") };
  assert.equal((await restoreDatabase(n.db, e.clock, exp.json)).ok, true);
  assert.equal((await checkConsistency({ ...n, deep: true })).missing.length, 12, "objects are still missing until restored");
  assert.deepEqual(await restoreObjects({ db: n.db, backup: e.backup, originals: n.originals, publicStore: n.publicStore }), { restored: 12, failed: [] });
  const rep = await checkConsistency({ db: n.db, originals: n.originals, publicStore: n.publicStore, backup: e.backup, deep: true });
  assert.deepEqual(rep, { missing: [], sizeMismatch: [], hashMismatch: [], backupMissing: [], orphaned: [], ok: true });
  assert.deepEqual(await listPublic(n.db, { locale: "ru" }), before);
  for (const [k, hex] of bytesBefore) assert.equal(Buffer.from(n.originals.objects.get(k)!.bytes).toString("hex"), hex, "original bytes are identical after restore");
});
test("restore never accepts a tampered backup object", async () => {
  const e = await populated(); const exp = await exportDatabase(e.db, e.clock); await backupAllObjects(e);
  [...e.backup.objects.values()][0].bytes[3] ^= 1;
  const n = { ...freshDb(), originals: memoryStore(), publicStore: memoryStore() }; await restoreDatabase(n.db, e.clock, exp.json);
  const r = await restoreObjects({ db: n.db, backup: e.backup, originals: n.originals, publicStore: n.publicStore }); assert.equal(r.failed.length, 1); assert.equal(r.restored, 11);
});
test("consistency check finds missing objects, size changes, flipped bits, missing backups; orphans are only informational", async () => {
  const e = await populated(); await backupAllObjects(e);
  const man = await buildManifest(e.db); const orig = man.filter((m) => m.store === "originals");
  e.originals.objects.delete(orig[0].key);
  e.originals.objects.get(orig[1].key)!.bytes = new Uint8Array(5);
  e.originals.objects.get(orig[2].key)!.bytes[0] ^= 1;
  e.backup.objects.delete(man.find((m) => m.store === "public")!.key);
  await e.originals.put("originals/stray/file", new Uint8Array([1]));
  const r = await checkConsistency({ ...e, backup: e.backup, deep: true });
  assert.deepEqual([r.missing.length, r.sizeMismatch.length, r.hashMismatch.length, r.backupMissing.length, r.orphaned], [1, 1, 1, 1, ["originals/stray/file"]]); assert.equal(r.ok, false);
});
test("an orphan alone does not fail the check", async () => { const e = await populated(); await e.originals.put("originals/stray/file", new Uint8Array([1])); const r = await checkConsistency({ db: e.db, originals: e.originals, publicStore: e.publicStore, deep: true }); assert.deepEqual([r.ok, r.orphaned.length], [true, 1]); });
