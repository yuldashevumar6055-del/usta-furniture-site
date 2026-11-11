// Folder-backed stand-in for an R2 bucket, for LOCAL development of the admin panel only.
// Same contract as tests/support/memory-store.ts (put rejects a wrong SHA-256, head reports size/etag/sha256),
// but the files survive a restart. Multipart is not needed by the admin panel (photos up to 25 MB use one upload),
// so it is refused clearly instead of being half-emulated.
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import type { MultipartStore, ObjectInfo, ObjectStore } from "../apps/api/src/ports.ts";
import { md5Hex, sha256Hex } from "../apps/api/src/integrity/rules.ts";

type Meta = { etag: string; sha256: string | null };

export function fileStore(root: string): ObjectStore & MultipartStore {
  mkdirSync(root, { recursive: true });
  const pathFor = (key: string) => {
    if (!/^[\w./-]+$/.test(key) || key.split("/").includes("..")) throw new Error("invalid key");
    return join(root, ...key.split("/"));
  };
  const metaFor = (key: string) => pathFor(key) + ".meta.json";
  const info = (key: string): ObjectInfo | null => {
    const file = pathFor(key);
    if (!existsSync(file)) return null;
    const meta = JSON.parse(readFileSync(metaFor(key), "utf8")) as Meta;
    return { size: statSync(file).size, etag: meta.etag, sha256: meta.sha256 };
  };
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])) : []);
  const refuse = async (): Promise<never> => { throw new Error("multipart is not available in the local admin server"); };
  return {
    async put(key, bytes, opts) {
      if (opts?.sha256 && sha256Hex(bytes) !== opts.sha256.toLowerCase()) throw new Error("checksum mismatch (local store)");
      const file = pathFor(key);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes);
      const meta: Meta = { etag: md5Hex(bytes), sha256: opts?.sha256 ? opts.sha256.toLowerCase() : null };
      writeFileSync(metaFor(key), JSON.stringify(meta));
      return { size: bytes.length, ...meta };
    },
    async head(key) { return info(key); },
    async get(key) { const file = pathFor(key); return existsSync(file) ? new Uint8Array(readFileSync(file)) : null; },
    async list(prefix) {
      return walk(root).filter((f) => !f.endsWith(".meta.json"))
        .map((f) => ({ key: relative(root, f).split(sep).join("/"), size: statSync(f).size }))
        .filter((o) => o.key.startsWith(prefix));
    },
    async delete(key) { rmSync(pathFor(key), { force: true }); rmSync(metaFor(key), { force: true }); },
    create: refuse, uploadPart: refuse, complete: refuse, abort: refuse,
  };
}
