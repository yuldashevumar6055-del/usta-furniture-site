import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "../support/sqlite-db.ts";
import { memoryStore } from "../support/memory-store.ts";
import { ADMIN, T_OK, fakeClock, seedCategory, seedImage, seedProject, webp } from "../support/fixtures.ts";
import { deleteProject, listPublic, publishCheck, publishProject, purgeExpiredTrash, restoreProject, unpublishProject } from "../../apps/api/src/projects/service.ts";
import { registerImage, uploadVariant } from "../../apps/api/src/uploads/images.ts";
import { sha256Hex } from "../../apps/api/src/integrity/rules.ts";
import { listAudit } from "../../apps/api/src/audit.ts";

function env() { const { raw, db } = freshDb(); const clock = fakeClock(); return { raw, db, clock, originals: memoryStore("originals"), publicStore: memoryStore("public") }; }

test("a project cannot be published without images, and the reasons are reported", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock);
  assert.deepEqual(await publishProject(e.db, e.clock, ADMIN, "p1"), { ok: false, reasons: ["no_images"] });
});
test("a project cannot be published with an incomplete translation", async () => {
  const e = env(); await seedCategory(e.db, e.clock);
  await seedProject(e.db, e.clock, "p1", { uz: T_OK.uz, ru: { title: "Только заголовок", description: "" } });
  await seedImage(e, "p1", "i1");
  assert.deepEqual(await publishProject(e.db, e.clock, ADMIN, "p1"), { ok: false, reasons: ["translations_incomplete"] });
});
test("a project stays hidden until EVERY image has EVERY required variant verified", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock);
  await seedImage(e, "p1", "i1", { variants: false });
  for (const w of [480, 960]) { const v = webp({ seed: w }); await uploadVariant({ db: e.db, clock: e.clock, publicStore: e.publicStore, actor: ADMIN, imageId: "i1", width: w, bytes: v, sha256: sha256Hex(v) }); }
  assert.deepEqual(await publishProject(e.db, e.clock, ADMIN, "p1"), { ok: false, reasons: ["variants_not_verified"] });
  const v = webp({ seed: 1600 }); await uploadVariant({ db: e.db, clock: e.clock, publicStore: e.publicStore, actor: ADMIN, imageId: "i1", width: 1600, bytes: v, sha256: sha256Hex(v) });
  assert.deepEqual(await publishProject(e.db, e.clock, ADMIN, "p1"), { ok: true });
});
test("a second image without variants blocks publishing even if the first is complete", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock);
  await seedImage(e, "p1", "i1");
  await seedImage(e, "p1", "i2", { variants: false, seed: 9 });
  assert.equal((await publishCheck(e.db, "p1")).ok, false);
});
test("the database itself refuses to publish an unready project, even if the service is bypassed", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock);
  await assert.rejects(() => e.db.run("UPDATE projects SET published_at = 't' WHERE id = 'p1'"), /project_not_publishable/);
  await assert.rejects(() => e.db.run("INSERT INTO projects (id, category_id, slug, published_at, created_at, updated_at) VALUES ('x',1,'x','t','t','t')"), /project_not_publishable/);
});
test("public listing shows only ready, published, non-deleted projects, in the requested language", async () => {
  const e = env(); await seedCategory(e.db, e.clock);
  await seedProject(e.db, e.clock, "pub"); await seedImage(e, "pub", "i1"); await publishProject(e.db, e.clock, ADMIN, "pub");
  await seedProject(e.db, e.clock, "draft"); await seedImage(e, "draft", "i2", { seed: 5 });
  assert.deepEqual((await listPublic(e.db, { locale: "uz" })).map((r) => [r.id, r.title]), [["pub", "Namuna loyiha"]]);
  assert.equal((await listPublic(e.db, { locale: "ru" }))[0].title, "Тестовый проект");
  assert.equal((await listPublic(e.db, { locale: "uz", categorySlug: "wardrobes" })).length, 0);
});
test("a previously published project disappears automatically if one of its variants later fails", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock); await seedImage(e, "p1", "i1"); await publishProject(e.db, e.clock, ADMIN, "p1");
  assert.equal((await listPublic(e.db, { locale: "uz" })).length, 1);
  await e.db.run("UPDATE image_variants SET status = 'failed', verified_at = NULL WHERE image_id = 'i1' AND width = 960");
  assert.equal((await listPublic(e.db, { locale: "uz" })).length, 0);
});
test("delete moves to trash and unpublishes; restore returns it UNPUBLISHED; re-publishing re-runs the checks", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock); await seedImage(e, "p1", "i1"); await publishProject(e.db, e.clock, ADMIN, "p1");
  await deleteProject(e.db, e.clock, ADMIN, "p1");
  assert.equal((await listPublic(e.db, { locale: "uz" })).length, 0);
  await restoreProject(e.db, e.clock, ADMIN, "p1");
  assert.equal((await listPublic(e.db, { locale: "uz" })).length, 0);
  assert.deepEqual(await publishProject(e.db, e.clock, ADMIN, "p1"), { ok: true });
  assert.equal((await listPublic(e.db, { locale: "uz" })).length, 1);
});
test("unpublish hides the project and is audited", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock); await seedImage(e, "p1", "i1"); await publishProject(e.db, e.clock, ADMIN, "p1");
  await unpublishProject(e.db, e.clock, ADMIN, "p1");
  assert.equal((await listPublic(e.db, { locale: "uz" })).length, 0);
  assert.ok((await listAudit(e.db)).some((a) => a.action === "project.unpublish"));
});
test("trash purge after 30 days removes public variants but KEEPS originals and database rows", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock); await seedImage(e, "p1", "i1");
  await deleteProject(e.db, e.clock, ADMIN, "p1");
  e.clock.advance(29 * 86400_000); assert.deepEqual(await purgeExpiredTrash(e.db, e.clock, e.publicStore), []);
  e.clock.advance(2 * 86400_000);
  const pubBefore = e.publicStore.objects.size; assert.equal(pubBefore, 3);
  assert.deepEqual(await purgeExpiredTrash(e.db, e.clock, e.publicStore), ["p1"]);
  assert.equal(e.publicStore.objects.size, 0); assert.equal(e.originals.objects.size, 1);
  assert.equal((await e.db.all("SELECT 1 FROM images WHERE id = 'i1'")).length, 1);
  assert.deepEqual(await purgeExpiredTrash(e.db, e.clock, e.publicStore), [], "purge is idempotent");
  assert.ok((await listAudit(e.db)).some((a) => a.action === "project.purge" && a.actor === "system"));
});
test("registering an image is audited", async () => {
  const e = env(); await seedCategory(e.db, e.clock); await seedProject(e.db, e.clock);
  await registerImage(e.db, e.clock, ADMIN, { id: "i1", projectId: "p1", name: "a.jpg", size: 10, sha256: "b".repeat(64), kind: "single" });
  assert.ok((await listAudit(e.db)).some((a) => a.action === "image.register"));
});
