import { createHash } from "node:crypto";

export const MIN_PART_SIZE = 5 * 1024 * 1024; // R2 multipart minimum (all parts except the last)
export const sha256Hex = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
export const md5Hex = (b: Uint8Array): string => createHash("md5").update(b).digest("hex");
const unquote = (s: string): string => s.replace(/^"+|"+$/g, "").toLowerCase();

/** Multipart ETag as documented by R2: MD5 over the concatenated binary part MD5s, plus "-<partCount>". */
export function compositeEtag(partMd5Hex: string[]): string {
  const bin = Buffer.concat(partMd5Hex.map((h) => Buffer.from(h, "hex")));
  return `${createHash("md5").update(bin).digest("hex")}-${partMd5Hex.length}`;
}

export type Verdict = { ok: true } | { ok: false; reason: string };

/** Single upload: independently check what R2 reports it stored against what the client declared. */
export function verifySingle(input: {
  expected: { sha256: string; size: number };
  stored: { size: number; sha256: string | null };
}): Verdict {
  if (input.stored.size !== input.expected.size) return { ok: false, reason: "size_mismatch" };
  if (!input.stored.sha256) return { ok: false, reason: "checksum_missing" };
  if (input.stored.sha256.toLowerCase() !== input.expected.sha256.toLowerCase()) return { ok: false, reason: "checksum_mismatch" };
  return { ok: true };
}

/** Multipart transport check. Proves transfer consistency (MD5 per part) but NOT a whole-file SHA-256. */
export function verifyMultipartTransport(input: {
  clientPartMd5: string[];
  r2PartEtags: string[];
  finalEtag: string;
  finalSize: number;
  expectedSize: number;
}): Verdict {
  if (input.finalSize !== input.expectedSize) return { ok: false, reason: "size_mismatch" };
  if (input.clientPartMd5.length !== input.r2PartEtags.length || input.clientPartMd5.length === 0) return { ok: false, reason: "part_count_mismatch" };
  for (let i = 0; i < input.clientPartMd5.length; i++) {
    if (unquote(input.r2PartEtags[i]) !== input.clientPartMd5[i].toLowerCase()) return { ok: false, reason: `part_${i + 1}_md5_mismatch` };
  }
  if (unquote(input.finalEtag) !== compositeEtag(input.clientPartMd5)) return { ok: false, reason: "composite_etag_mismatch" };
  return { ok: true };
}
