// All fixtures are FICTIONAL: synthetic bytes, invented names. No real photos or customer data anywhere.
import type { Clock, Db } from "../../apps/api/src/ports.ts";
import { createProject } from "../../apps/api/src/projects/service.ts";
import { registerImage, uploadOriginalSingle, uploadVariant } from "../../apps/api/src/uploads/images.ts";
import { sha256Hex } from "../../apps/api/src/integrity/rules.ts";

export function fakeClock(start = "2026-03-01T10:00:00.000Z") {
  let t = new Date(start).getTime();
  return { now: () => new Date(t), advance: (ms: number) => { t += ms; }, set: (iso: string) => { t = new Date(iso).getTime(); } } as Clock & { advance(ms: number): void; set(iso: string): void };
}
export const ADMIN = "admin@example.test";
export const T_OK = { uz: { title: "Namuna loyiha", description: "Uydirma tavsif." }, ru: { title: "Тестовый проект", description: "Вымышленное описание." } };

const u16 = (n: number) => [n & 255, n >> 8];
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
/** Minimal synthetic JPEG. exif: none | gps (EXIF with a GPS IFD) | nogps (EXIF without GPS). */
export function jpeg(opts: { exif?: "none" | "gps" | "nogps"; seed?: number; size?: number } = {}): Uint8Array {
  const out: number[] = [0xff, 0xd8];
  if (opts.exif && opts.exif !== "none") {
    const ifd0 = opts.exif === "gps" ? [...u16(1), ...u16(0x8825), ...u16(4), ...u32(1), ...u32(26), ...u32(0)] : [...u16(0), ...u32(0)];
    const gps = opts.exif === "gps" ? [...u16(2), ...u16(1), ...u16(2), ...u32(2), 78, 0, 0, 0, ...u16(3), ...u16(2), ...u32(2), 69, 0, 0, 0, ...u32(0)] : [];
    const tiff = [0x49, 0x49, 0x2a, 0x00, ...u32(8), ...ifd0, ...gps];
    const payload = [...Buffer.from("Exif\0\0", "latin1"), ...tiff];
    out.push(0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 255, ...payload);
  }
  out.push(0xff, 0xda, 0x00, 0x04, 0x00, 0x00);
  const body = new Uint8Array(opts.size ?? 64).map((_, i) => ((i * 31 + (opts.seed ?? 1)) & 0xfe)); // never 0xff, so no accidental markers
  return Uint8Array.from([...out, ...body, 0xff, 0xd9]);
}
export function webp(opts: { exif?: boolean; seed?: number } = {}): Uint8Array {
  const chunk = (id: string, data: number[]) => [...Buffer.from(id, "latin1"), ...u32(data.length), ...data, ...(data.length & 1 ? [0] : [])];
  const body = [...Buffer.from("WEBP", "latin1"), ...chunk("VP8 ", Array.from({ length: 40 }, (_, i) => (i + (opts.seed ?? 1)) & 127)), ...(opts.exif ? chunk("EXIF", [1, 2, 3, 4]) : [])];
  return Uint8Array.from([...Buffer.from("RIFF", "latin1"), ...u32(body.length), ...body]);
}

export async function seedCategory(db: Db, clock: Clock, id = 1, slug = "kitchens") {
  await db.batch([
    // OR IGNORE: migration 0006 already seeds categories 1-7, so the fixture only fills in what is missing.
    { sql: "INSERT OR IGNORE INTO categories (id, slug, created_at) VALUES (?,?,?)", params: [id, slug, clock.now().toISOString()] },
    { sql: "INSERT OR IGNORE INTO category_translations (category_id, locale, name) VALUES (?, 'uz', 'Oshxonalar'), (?, 'ru', 'Кухни')", params: [id, id] },
  ]);
}
export async function seedProject(db: Db, clock: Clock, id = "p1", translations = T_OK) {
  await createProject(db, clock, ADMIN, { id, categoryId: 1, slug: `slug-${id}`, translations });
}
/** Registers one image with a stored, verified single-upload original and (optionally) all required variants. */
export async function seedImage(d: { db: Db; clock: Clock; originals: import("../../apps/api/src/ports.ts").ObjectStore; publicStore: import("../../apps/api/src/ports.ts").ObjectStore }, projectId: string, imageId: string, opts: { variants?: boolean; seed?: number } = {}) {
  const bytes = jpeg({ seed: opts.seed ?? 3 });
  await registerImage(d.db, d.clock, ADMIN, { id: imageId, projectId, name: "fixture.jpg", size: bytes.length, sha256: sha256Hex(bytes), kind: "single" });
  const r = await uploadOriginalSingle({ db: d.db, clock: d.clock, originals: d.originals, actor: ADMIN, imageId, bytes });
  if (!r.ok) throw new Error("fixture upload failed: " + r.reason);
  if (opts.variants !== false) for (const w of [480, 960, 1600]) {
    const v = webp({ seed: w + (opts.seed ?? 0) });
    const vr = await uploadVariant({ db: d.db, clock: d.clock, publicStore: d.publicStore, actor: ADMIN, imageId, width: w, bytes: v, sha256: sha256Hex(v) });
    if (!vr.ok) throw new Error("fixture variant failed: " + vr.reason);
  }
  return bytes;
}
