import { test } from "node:test";
import assert from "node:assert/strict";
import { applyBackupEvent, applyIntegrityEvent, canTransitionUpload, isFullyBackedUp, TransitionError } from "../../packages/shared/src/status.ts";
import type { ImageState } from "../../packages/shared/src/status.ts";

const base = (o: Partial<ImageState> = {}): ImageState => ({ kind: "single", upload: "stored", integrity: "unverified", method: null, verifiedAt: null, backup: "none", ...o });
const T = "2026-01-01T00:00:00.000Z";
const code = (c: string) => (e: unknown) => e instanceof TransitionError && e.code === c;

test("single upload: R2-verified checksum makes integrity verified and records method + time", () => {
  const s = applyIntegrityEvent(base(), { type: "single_r2_verified", at: T });
  assert.deepEqual([s.integrity, s.method, s.verifiedAt], ["verified", "r2_put_sha256", T]);
});
test("multipart: transport check alone never reaches verified", () => {
  const s = applyIntegrityEvent(base({ kind: "multipart" }), { type: "multipart_transport_ok", at: T });
  assert.equal(s.integrity, "transport_checked"); assert.equal(s.verifiedAt, null);
});
test("multipart cannot use the single-upload verification event", () => {
  assert.throws(() => applyIntegrityEvent(base({ kind: "multipart" }), { type: "single_r2_verified", at: T }), code("wrong_kind"));
});
test("multipart becomes verified only via independent SHA-256", () => {
  const t = applyIntegrityEvent(base({ kind: "multipart" }), { type: "multipart_transport_ok", at: T });
  const v = applyIntegrityEvent(t, { type: "independent_sha256_ok", at: T });
  assert.deepEqual([v.integrity, v.method], ["verified", "independent_sha256"]);
});
test("transport check never downgrades an already verified original", () => {
  const v = base({ kind: "multipart", integrity: "verified", method: "independent_sha256", verifiedAt: T });
  assert.equal(applyIntegrityEvent(v, { type: "multipart_transport_ok", at: T }).integrity, "verified");
});
test("integrity cannot change before the upload is stored", () => {
  for (const upload of ["pending", "uploading", "failed"] as const)
    assert.throws(() => applyIntegrityEvent(base({ upload }), { type: "single_r2_verified", at: T }), code("not_stored"));
});
test("a later mismatch marks failed and demotes a verified backup to copied", () => {
  const s = applyIntegrityEvent(base({ integrity: "verified", method: "r2_put_sha256", verifiedAt: T, backup: "verified" }), { type: "mismatch", at: T, reason: "x" });
  assert.deepEqual([s.integrity, s.backup], ["failed", "copied"]);
});
test("backup cannot be verified before the original is integrity-verified", () => {
  assert.throws(() => applyBackupEvent(base(), { type: "copy_verified", at: T }), code("integrity_required"));
});
test("backup verification works once integrity is verified", () => {
  const v = base({ integrity: "verified", method: "r2_put_sha256", verifiedAt: T });
  assert.equal(applyBackupEvent(applyBackupEvent(v, { type: "copied" }), { type: "copy_verified", at: T }).backup, "verified");
});
test("upload status transitions: stored is final, failed may retry", () => {
  assert.ok(canTransitionUpload("pending", "uploading")); assert.ok(canTransitionUpload("failed", "uploading"));
  assert.ok(!canTransitionUpload("stored", "uploading")); assert.ok(!canTransitionUpload("pending", "stored"));
});
test("fully backed up needs all three statuses on every original", () => {
  const good = base({ integrity: "verified", method: "r2_put_sha256", verifiedAt: T, backup: "verified" });
  assert.ok(isFullyBackedUp([good, good]));
  assert.ok(!isFullyBackedUp([]));
  assert.ok(!isFullyBackedUp([good, { ...good, backup: "copied" }]));
  assert.ok(!isFullyBackedUp([good, { ...good, integrity: "transport_checked" }]));
  assert.ok(!isFullyBackedUp([good, { ...good, upload: "uploading" }]));
});
