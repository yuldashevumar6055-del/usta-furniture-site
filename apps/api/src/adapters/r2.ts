// Thin adapter: Cloudflare R2 bucket binding -> ObjectStore + MultipartStore ports.
// EXERCISED ONLY by the Workers-runtime tests (Level 1b). The exact behaviour of put({sha256}) on a mismatch is one of the
// things those tests must confirm before any real use.
import type { MultipartStore, ObjectInfo, ObjectStore } from "../ports.ts";
interface R2Obj { size: number; etag: string; checksums?: { sha256?: ArrayBuffer } }
interface R2Upload { uploadId: string; uploadPart(n: number, v: ArrayBuffer | Uint8Array): Promise<{ partNumber: number; etag: string }>; complete(p: { partNumber: number; etag: string }[]): Promise<R2Obj>; abort(): Promise<void> }
export interface R2Like {
  put(key: string, v: ArrayBuffer | Uint8Array, o?: { sha256?: string }): Promise<R2Obj>;
  head(key: string): Promise<R2Obj | null>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; body: ReadableStream<Uint8Array> } | null>;
  list(o: { prefix: string; cursor?: string }): Promise<{ objects: { key: string; size: number }[]; truncated: boolean; cursor?: string }>;
  delete(key: string): Promise<void>;
  createMultipartUpload(key: string): Promise<R2Upload>;
  resumeMultipartUpload(key: string, uploadId: string): R2Upload;
}
const hex = (b?: ArrayBuffer) => (b ? [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("") : null);
const info = (o: R2Obj): ObjectInfo => ({ size: o.size, etag: o.etag, sha256: hex(o.checksums?.sha256) });
// crypto.DigestStream is a Workers-runtime API (not in Node). UNVERIFIED until the Level 1b tests run in workerd.
interface DigestStreamLike extends WritableStream<Uint8Array> { digest: Promise<ArrayBuffer> }
const DigestStreamCtor = (crypto as unknown as { DigestStream?: new (alg: string) => DigestStreamLike }).DigestStream;

export function r2Store(b: R2Like): ObjectStore & MultipartStore {
  return {
    async put(key, bytes, opts) { return info(await b.put(key, bytes, opts?.sha256 ? { sha256: opts.sha256 } : undefined)); },
    async head(key) { const o = await b.head(key); return o ? info(o) : null; },
    async get(key) { const o = await b.get(key); return o ? new Uint8Array(await o.arrayBuffer()) : null; },
    async list(prefix) { const out: { key: string; size: number }[] = []; let cursor: string | undefined; do { const r = await b.list({ prefix, cursor }); out.push(...r.objects); cursor = r.truncated ? r.cursor : undefined; } while (cursor); return out; },
    async delete(key) { await b.delete(key); },
    ...(DigestStreamCtor ? {
      async sha256(key: string) {
        const o = await b.get(key); if (!o) return null;
        const ds = new DigestStreamCtor!("SHA-256"); await o.body.pipeTo(ds);
        return hex(await ds.digest);
      },
    } : {}),
    async create(key) { return { uploadId: (await b.createMultipartUpload(key)).uploadId }; },
    async uploadPart(key, uploadId, n, bytes) { return { etag: (await b.resumeMultipartUpload(key, uploadId).uploadPart(n, bytes)).etag }; },
    async complete(key, uploadId, parts) { const o = await b.resumeMultipartUpload(key, uploadId).complete(parts); return { size: o.size, etag: o.etag }; },
    async abort(key, uploadId) { await b.resumeMultipartUpload(key, uploadId).abort(); },
  };
}
