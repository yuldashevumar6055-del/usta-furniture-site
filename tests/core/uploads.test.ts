import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "../support/sqlite-db.ts";
import { memoryStore } from "../support/memory-store.ts";
import { ADMIN, fakeClock, jpeg, seedCategory, seedProject, webp } from "../support/fixtures.ts";
import { getImage, registerImage, uploadOriginalSingle, uploadVariant } from "../../apps/api/src/uploads/images.ts";
import { sha256Hex } from "../../apps/api/src/integrity/rules.ts";
import { checkPublicVariant, hasMetadata, stripJpegGps } from "../../apps/api/src/uploads/validate.ts";
import { listAudit } from "../../apps/api/src/audit.ts";

async function env() {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock); await seedProject(db, clock);
  return { db, clock, originals: memoryStore("originals"), publicStore: memoryStore("public") };
}
const reg = (e: Awaited<ReturnType<typeof env>>, id: string, bytes: Uint8Array, declared = bytes) =>
  registerImage(e.db, e.clock, ADMIN, { id, projectId: "p1", name: "f.jpg", size: declared.length, sha256: sha256Hex(declared), kind: "single" });

test("single upload: stored + verified via r2_put_sha256, with method, timestamp and audit entry", async () => {
  const e = await env(); const b = jpeg(); await reg(e, "i1", b);
  assert.deepEqual(await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: b }), { ok: true });
  const r = (await getImage(e.db, "i1"))!;
  assert.deepEqual([r.upload_status, r.integrity_status, r.integrity_method, r.backup_status], ["stored", "verified", "r2_put_sha256", "none"]);
  assert.equal(r.integrity_verified_at, e.clock.now().toISOString());
  assert.equal(r.original_key, `originals/p1/i1/${sha256Hex(b)}`);
  assert.ok((await listAudit(e.db)).some((a) => a.action === "image.original_upload" && a.entity_id === "i1"));
});
test("single upload: bytes that do not match the declared SHA-256 are rejected and NOT stored", async () => {
  const e = await env(); const declared = jpeg({ seed: 1 }); const actual = jpeg({ seed: 2 }); await reg(e, "i1", actual, declared);
  const res = await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: actual });
  assert.deepEqual(res, { ok: false, reason: "storage_rejected_checksum" });
  const r = (await getImage(e.db, "i1"))!; assert.deepEqual([r.upload_status, r.integrity_status], ["failed", "unverified"]);
  assert.equal(e.originals.objects.size, 0);
  assert.ok((await listAudit(e.db)).some((a) => a.action === "image.original_upload_failed"));
});
test("single upload: wrong size is rejected before storing; a failed upload can be retried", async () => {
  const e = await env(); const b = jpeg(); await reg(e, "i1", b);
  assert.equal((await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: b.slice(0, 20) })).ok, false);
  assert.equal((await getImage(e.db, "i1"))!.upload_status, "failed");
  assert.deepEqual(await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: b }), { ok: true });
});
test("single upload: a stored original cannot be uploaded again", async () => {
  const e = await env(); const b = jpeg(); await reg(e, "i1", b); await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: b });
  assert.deepEqual(await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: b }), { ok: false, reason: "already_stored" });
});
test("unknown image id is reported, not thrown", async () => {
  const e = await env(); assert.deepEqual(await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "nope", bytes: jpeg() }), { ok: false, reason: "not_found" });
});
test("originals go ONLY to the private store; public store keys never use the originals prefix", async () => {
  const e = await env(); const b = jpeg(); await reg(e, "i1", b); await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: b });
  const v = webp(); await uploadVariant({ ...e, actor: ADMIN, imageId: "i1", width: 480, bytes: v, sha256: sha256Hex(v) });
  assert.ok([...e.originals.objects.keys()].every((k) => k.startsWith("originals/")));
  assert.ok([...e.publicStore.objects.keys()].every((k) => k.startsWith("public/img/")));
});
test("GPS policy: an original still containing GPS is rejected when 'remove location' is on", async () => {
  const e = await env(); const b = jpeg({ exif: "gps" }); await reg(e, "i1", b);
  assert.deepEqual(await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i1", bytes: b, requireNoGps: true }), { ok: false, reason: "gps_present" });
  const clean = stripJpegGps(b).bytes; await reg(e, "i2", clean);
  assert.deepEqual(await uploadOriginalSingle({ ...e, actor: ADMIN, imageId: "i2", bytes: clean, requireNoGps: true }), { ok: true });
});
test("stripJpegGps removes GPS losslessly: same length, same pixel data, no GPS left", () => {
  const b = jpeg({ exif: "gps", size: 200 }); const r = stripJpegGps(b);
  assert.equal(r.gpsFound, true); assert.equal(r.bytes.length, b.length);
  assert.equal(stripJpegGps(r.bytes).gpsFound, false);
  const scan = (x: Uint8Array) => Buffer.from(x).indexOf(Buffer.from([0xff, 0xda]));
  assert.deepEqual(Buffer.from(r.bytes).subarray(scan(r.bytes)), Buffer.from(b).subarray(scan(b)), "everything from the scan data onward is byte-identical");
  assert.equal(stripJpegGps(jpeg({ exif: "nogps" })).gpsFound, false);
});
test("public variants: valid WebP and JPEG accepted; metadata, junk, empty and oversize rejected", () => {
  assert.deepEqual(checkPublicVariant(webp()), { ok: true, format: "webp" }); assert.deepEqual(checkPublicVariant(jpeg()), { ok: true, format: "jpeg" });
  assert.deepEqual(checkPublicVariant(jpeg({ exif: "gps" })), { ok: false, reason: "metadata_present" });
  assert.deepEqual(checkPublicVariant(webp({ exif: true })), { ok: false, reason: "metadata_present" });
  assert.deepEqual(checkPublicVariant(new TextEncoder().encode("<script>alert(1)</script>")), { ok: false, reason: "unsupported_format" });
  assert.deepEqual(checkPublicVariant(new Uint8Array(0)), { ok: false, reason: "empty" });
  assert.deepEqual(checkPublicVariant(new Uint8Array(4 * 1024 * 1024).fill(1)), { ok: false, reason: "too_large" });
  assert.equal(hasMetadata(jpeg({ exif: "nogps" })), true);
});
test("variant upload: a variant carrying location metadata is rejected and recorded as failed", async () => {
  const e = await env(); const b = jpeg(); await reg(e, "i1", b);
  const bad = jpeg({ exif: "gps", seed: 7 });
  assert.deepEqual(await uploadVariant({ ...e, actor: ADMIN, imageId: "i1", width: 480, bytes: bad, sha256: sha256Hex(bad) }), { ok: false, reason: "metadata_present" });
  assert.equal((await e.db.first<{ status: string }>("SELECT status FROM image_variants WHERE image_id='i1' AND width=480"))!.status, "failed");
  assert.equal(e.publicStore.objects.size, 0);
});
test("variant upload: declared checksum that does not match the bytes is rejected", async () => {
  const e = await env(); const b = jpeg(); await reg(e, "i1", b); const v = webp();
  assert.deepEqual(await uploadVariant({ ...e, actor: ADMIN, imageId: "i1", width: 480, bytes: v, sha256: "0".repeat(64) }), { ok: false, reason: "storage_rejected_checksum" });
});
test("variant keys are content-hashed, so replacing a photo never serves a stale cached file", async () => {
  const e = await env(); const b = jpeg(); await reg(e, "i1", b);
  const v1 = webp({ seed: 1 }), v2 = webp({ seed: 2 });
  await uploadVariant({ ...e, actor: ADMIN, imageId: "i1", width: 480, bytes: v1, sha256: sha256Hex(v1) });
  await uploadVariant({ ...e, actor: ADMIN, imageId: "i1", width: 480, bytes: v2, sha256: sha256Hex(v2) });
  const row = (await e.db.first<{ key: string }>("SELECT key FROM image_variants WHERE image_id='i1' AND width=480"))!;
  assert.ok(row.key.includes(sha256Hex(v2))); assert.equal((await e.db.all("SELECT 1 FROM image_variants WHERE image_id='i1'")).length, 1);
});
