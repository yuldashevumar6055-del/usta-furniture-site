// Local stand-in for an R2 bucket. Emulates the documented behaviours we rely on:
//  - put(sha256) rejects a wrong checksum; the checksum is only recorded when supplied
//  - multipart: per-part ETag = MD5, final ETag = composite, no stored SHA-256, parts >= 5 MiB except last and equal-sized
// NOTE: the exact failure mode of a real R2 checksum mismatch is verified in tests/workers (Level 1b), not here.
import type { MultipartStore, ObjectInfo, ObjectStore } from "../../apps/api/src/ports.ts";
import { MIN_PART_SIZE, compositeEtag, md5Hex, sha256Hex } from "../../apps/api/src/integrity/rules.ts";

type Entry = { bytes: Uint8Array; etag: string; sha256: string | null };
export type MemoryStore = ObjectStore & MultipartStore & { objects: Map<string, Entry>; name: string };

export function memoryStore(name = "store"): MemoryStore {
  const objects = new Map<string, Entry>();
  const uploads = new Map<string, { key: string; parts: Map<number, { bytes: Uint8Array; etag: string }> }>();
  let n = 0;
  const info = (e: Entry): ObjectInfo => ({ size: e.bytes.length, etag: e.etag, sha256: e.sha256 });
  return {
    name, objects,
    async put(key, bytes, opts) {
      if (opts?.sha256 && sha256Hex(bytes) !== opts.sha256.toLowerCase()) throw new Error("checksum mismatch (emulated R2 put)");
      const e = { bytes: bytes.slice(), etag: md5Hex(bytes), sha256: opts?.sha256 ? opts.sha256.toLowerCase() : null };
      objects.set(key, e); return info(e);
    },
    async head(key) { const e = objects.get(key); return e ? info(e) : null; },
    async get(key) { const e = objects.get(key); return e ? e.bytes.slice() : null; },
    async list(prefix) { return [...objects].filter(([k]) => k.startsWith(prefix)).map(([key, e]) => ({ key, size: e.bytes.length })); },
    async delete(key) { objects.delete(key); },
    async create(key) { const uploadId = `mp-${++n}`; uploads.set(uploadId, { key, parts: new Map() }); return { uploadId }; },
    async uploadPart(key, uploadId, partNumber, bytes) {
      const u = uploads.get(uploadId); if (!u || u.key !== key) throw new Error("NoSuchUpload (emulated)");
      const etag = md5Hex(bytes); u.parts.set(partNumber, { bytes: bytes.slice(), etag }); return { etag };
    },
    async complete(key, uploadId, parts) {
      const u = uploads.get(uploadId); if (!u || u.key !== key) throw new Error("NoSuchUpload (emulated)");
      const ordered = [...parts].sort((a, b) => a.partNumber - b.partNumber);
      const chunks = ordered.map((p) => { const s = u.parts.get(p.partNumber); if (!s || s.etag !== p.etag) throw new Error("InvalidPart (emulated)"); return s.bytes; });
      chunks.forEach((c, i) => { if (i < chunks.length - 1 && (c.length < MIN_PART_SIZE || c.length !== chunks[0].length)) throw new Error("EntityTooSmall/unequal parts (emulated)"); });
      const bytes = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0)); let o = 0; for (const c of chunks) { bytes.set(c, o); o += c.length; }
      const etag = compositeEtag(ordered.map((p) => p.etag));
      objects.set(key, { bytes, etag, sha256: null }); uploads.delete(uploadId);
      return { size: bytes.length, etag };
    },
    async abort(_key, uploadId) { uploads.delete(uploadId); },
  };
}
