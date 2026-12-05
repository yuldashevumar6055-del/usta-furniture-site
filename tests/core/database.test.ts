import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MIGRATIONS_DIR, applyMigrations, freshDb, openRaw } from "../support/sqlite-db.ts";
import { ADMIN, T_OK, fakeClock, seedCategory, seedProject } from "../support/fixtures.ts";
import { createProject, deleteProject, restoreProject, updateProject } from "../../apps/api/src/projects/service.ts";
import { listAudit } from "../../apps/api/src/audit.ts";

const throwsMsg = async (fn: () => unknown | Promise<unknown>, re: RegExp) => assert.rejects(async () => { await fn(); }, (e: Error) => re.test(e.message));

test("all migrations apply cleanly to an empty database, in order", () => {
  const raw = openRaw(); assert.deepEqual(applyMigrations(raw), ["0001_core.sql", "0002_images.sql", "0003_inquiries.sql", "0004_ops.sql", "0005_inquiry_rate_limits.sql", "0006_seed_categories.sql", "0007_seed_doors_stairs.sql", "0008_workshops.sql", "0009_platform_safety.sql", "0010_workshop_notices.sql"]);
});
test("migration 0006 seeds the seven site categories with Uzbek and Russian names, and is safe to re-apply", () => {
  const raw = openRaw(); applyMigrations(raw);
  const slugs = raw.prepare("SELECT slug FROM categories ORDER BY sort_order").all().map((r) => (r as { slug: string }).slug);
  assert.deepEqual(slugs.slice(0, 7), ["kitchens", "storage", "bedrooms", "living", "bathrooms", "workspaces", "hallways"]);
  assert.equal((raw.prepare("SELECT COUNT(*) AS n FROM category_translations WHERE category_id <= 7").get() as { n: number }).n, 14);
  raw.prepare("UPDATE category_translations SET name = 'Owner edit' WHERE category_id = 1 AND locale = 'uz'").run();
  raw.exec(readFileSync(join(MIGRATIONS_DIR, "0006_seed_categories.sql"), "utf8"));
  assert.equal((raw.prepare("SELECT name FROM category_translations WHERE category_id = 1 AND locale = 'uz'").get() as { name: string }).name, "Owner edit", "re-applying never overwrites the owner's edits");
});
test("migration 0007 adds doors and stairs with Uzbek and Russian names, and is safe to re-apply", () => {
  const raw = openRaw(); applyMigrations(raw);
  const slugs = raw.prepare("SELECT slug FROM categories ORDER BY sort_order").all().map((r) => (r as { slug: string }).slug);
  assert.deepEqual(slugs.slice(7), ["doors", "stairs"]);
  assert.equal((raw.prepare("SELECT COUNT(*) AS n FROM category_translations").get() as { n: number }).n, 18);
  raw.prepare("UPDATE category_translations SET name = 'Owner edit' WHERE category_id = 8 AND locale = 'ru'").run();
  raw.exec(readFileSync(join(MIGRATIONS_DIR, "0007_seed_doors_stairs.sql"), "utf8"));
  assert.equal((raw.prepare("SELECT name FROM category_translations WHERE category_id = 8 AND locale = 'ru'").get() as { name: string }).name, "Owner edit");
});
test("languages are data: uz and ru are seeded and a third language needs no schema change", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock);
  assert.deepEqual((await db.all<{ code: string }>("SELECT code FROM locales ORDER BY sort_order")).map((r) => r.code), ["uz", "ru"]);
  await db.run("INSERT INTO locales (code, name, is_required, sort_order) VALUES ('en','English',0,3)");
  await createProject(db, clock, ADMIN, { id: "p1", categoryId: 1, slug: "a", translations: { ...T_OK, en: { title: "Sample", description: "Fictional." } } });
  assert.equal((await db.all("SELECT 1 FROM project_translations WHERE project_id = 'p1'")).length, 3);
});
test("foreign keys, unique slugs and unknown locales are enforced", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock); await seedProject(db, clock, "p1");
  assert.deepEqual(await createProject(db, clock, ADMIN, { id: "x", categoryId: 99, slug: "x", translations: T_OK }), { ok: false, reason: "category_not_found" });
  assert.deepEqual(await createProject(db, clock, ADMIN, { id: "y", categoryId: 1, slug: "slug-p1", translations: T_OK }), { ok: false, reason: "slug_taken" });
  await throwsMsg(() => db.run("INSERT INTO projects (id, category_id, slug, created_at, updated_at) VALUES ('z',99,'z','t','t')"), /FOREIGN KEY/);
  await throwsMsg(() => db.run("INSERT INTO projects (id, category_id, slug, created_at, updated_at) VALUES ('d',1,'slug-p1','t','t')"), /UNIQUE/);
  await throwsMsg(() => db.run("INSERT INTO project_translations (project_id, locale, title, description) VALUES ('p1','xx','a','b')"), /FOREIGN KEY/);
});
test("create / update / delete / restore are each written to the audit log atomically", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock);
  await seedProject(db, clock, "p1");
  await updateProject(db, clock, ADMIN, "p1", { featured: true, translations: { uz: { title: "Yangi nom", description: "Yangi tavsif" } } });
  await deleteProject(db, clock, ADMIN, "p1"); await restoreProject(db, clock, ADMIN, "p1");
  const actions = (await listAudit(db)).map((a) => a.action).reverse();
  assert.deepEqual(actions, ["project.create", "project.update", "project.delete", "project.restore"]);
  assert.ok((await listAudit(db)).every((a) => a.actor === ADMIN));
  const upd = (await listAudit(db)).find((a) => a.action === "project.update")!;
  assert.ok(!upd.details.includes("Yangi tavsif"), "audit must record which fields changed, not their text");
});
test("a failing change leaves neither data nor an audit entry behind (atomic batch)", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock);
  await assert.rejects(() => createProject(db, clock, ADMIN, { id: "p9", categoryId: 1, slug: "s", translations: { uz: { title: "a", description: "b" }, zz: { title: "a", description: "b" } } }));
  assert.equal((await db.all("SELECT 1 FROM projects")).length, 0); assert.equal((await db.all("SELECT 1 FROM audit_log")).length, 0);
});
test("audit log is append-only at the database level", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock); await seedProject(db, clock);
  await throwsMsg(() => db.run("UPDATE audit_log SET actor = 'x'"), /append_only/);
  await throwsMsg(() => db.run("DELETE FROM audit_log"), /append_only/);
});
test("DB enforces: a multipart original can never be 'verified' by a non-independent method", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock); await seedProject(db, clock);
  await db.run("INSERT INTO images (id, project_id, original_name, original_size, original_sha256, upload_kind, upload_status, created_at) VALUES ('i1','p1','a.jpg',10,?, 'multipart','stored','t')", ["a".repeat(64)]);
  for (const m of ["r2_put_sha256", "md5_parts_etag"])
    await throwsMsg(() => db.run("UPDATE images SET integrity_status='verified', integrity_method=?, integrity_verified_at='t' WHERE id='i1'", [m]), /CHECK/);
  await db.run("UPDATE images SET integrity_status='verified', integrity_method='independent_sha256', integrity_verified_at='t' WHERE id='i1'");
});
test("DB enforces: verified needs stored+method+time; backup verified needs verified integrity", async () => {
  const { db } = freshDb(); const clock = fakeClock(); await seedCategory(db, clock); await seedProject(db, clock);
  await db.run("INSERT INTO images (id, project_id, original_name, original_size, original_sha256, upload_kind, created_at) VALUES ('i1','p1','a.jpg',10,?, 'single','t')", ["a".repeat(64)]);
  await throwsMsg(() => db.run("UPDATE images SET integrity_status='verified', integrity_method='r2_put_sha256', integrity_verified_at='t' WHERE id='i1'"), /CHECK/); // not stored
  await throwsMsg(() => db.run("UPDATE images SET backup_status='verified' WHERE id='i1'"), /CHECK/);
});
test("the public feed query uses its index (no full table scan)", async () => {
  const { raw } = freshDb();
  const plan = raw.prepare("EXPLAIN QUERY PLAN SELECT id FROM projects WHERE deleted_at IS NULL AND published_at IS NOT NULL ORDER BY published_at DESC, id DESC LIMIT 24").all().map((r) => String((r as { detail: string }).detail)).join(" ");
  assert.match(plan, /idx_projects_feed/); assert.doesNotMatch(plan, /SCAN projects/);
});
test("inquiry idempotency key is unique at the database level", async () => {
  const { db } = freshDb();
  const ins = () => db.run("INSERT INTO inquiries (id, client_request_id, created_at, name, phone, message, lang, notify_next_at) VALUES (?, 'same', 't','n','+998000000000','m','uz','t')", [crypto.randomUUID()]);
  await ins(); await throwsMsg(ins, /UNIQUE/);
});
