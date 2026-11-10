import { test } from "node:test";
import assert from "node:assert/strict";
import { compositeEtag, md5Hex, sha256Hex, verifyMultipartTransport, verifySingle } from "../../apps/api/src/integrity/rules.ts";

test("compositeEtag reproduces the worked example from Cloudflare's R2 documentation", () => {
  assert.equal(compositeEtag(["bce6bf66aeb76c7040fdd5f4eccb78e6", "8165449fc15bbf43d3b674595cbcc406"]), "f77dc0eecdebcd774a2a22cb393ad2ff-2");
});
const bytes = new TextEncoder().encode("furniture fixture");
const sha = sha256Hex(bytes);
test("verifySingle accepts matching checksum and size", () => {
  assert.deepEqual(verifySingle({ expected: { sha256: sha, size: bytes.length }, stored: { size: bytes.length, sha256: sha } }), { ok: true });
});
test("verifySingle rejects size mismatch, missing checksum and checksum mismatch", () => {
  const exp = { sha256: sha, size: bytes.length };
  assert.deepEqual(verifySingle({ expected: exp, stored: { size: 1, sha256: sha } }), { ok: false, reason: "size_mismatch" });
  assert.deepEqual(verifySingle({ expected: exp, stored: { size: bytes.length, sha256: null } }), { ok: false, reason: "checksum_missing" });
  assert.deepEqual(verifySingle({ expected: exp, stored: { size: bytes.length, sha256: "0".repeat(64) } }), { ok: false, reason: "checksum_mismatch" });
});
test("verifySingle is case-insensitive for hex", () => {
  assert.equal(verifySingle({ expected: { sha256: sha.toUpperCase(), size: 1 }, stored: { size: 1, sha256: sha } }).ok, true);
});
test("verifyMultipartTransport passes for consistent parts and rejects every inconsistency", () => {
  const md5s = [md5Hex(new Uint8Array([1])), md5Hex(new Uint8Array([2]))];
  const ok = { clientPartMd5: md5s, r2PartEtags: md5s.map((m) => `"${m}"`), finalEtag: `"${compositeEtag(md5s)}"`, finalSize: 10, expectedSize: 10 };
  assert.deepEqual(verifyMultipartTransport(ok), { ok: true });
  assert.deepEqual(verifyMultipartTransport({ ...ok, finalSize: 9 }), { ok: false, reason: "size_mismatch" });
  assert.deepEqual(verifyMultipartTransport({ ...ok, r2PartEtags: [ok.r2PartEtags[0], "bad"] }), { ok: false, reason: "part_2_md5_mismatch" });
  assert.deepEqual(verifyMultipartTransport({ ...ok, finalEtag: "abc-2" }), { ok: false, reason: "composite_etag_mismatch" });
  assert.deepEqual(verifyMultipartTransport({ ...ok, r2PartEtags: [], clientPartMd5: [] }), { ok: false, reason: "part_count_mismatch" });
});
