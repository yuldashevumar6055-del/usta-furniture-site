// "Site settings" of the admin panel: one JSON value in the existing `settings` table (so it is also in every backup).
import type { Actor, Clock, Db } from "./ports.ts";
import { iso } from "./ports.ts";
import { auditStmt } from "./audit.ts";
import { parseSiteSettings, type SiteSettings } from "../../web/lib/site-settings.ts";

const KEY = "site.settings";

export async function readSiteSettings(db: Db): Promise<SiteSettings> {
  const row = await db.first<{ value: string }>("SELECT value FROM settings WHERE key = ?", [KEY]);
  if (!row) return {};
  let stored: unknown;
  try { stored = JSON.parse(row.value); } catch { return {}; }
  const parsed = parseSiteSettings(stored);
  return parsed.ok ? parsed.value : {};
}

/** Replaces the settings. The audit entry lists which parts are filled in, not the contents (they include contacts). */
export async function saveSiteSettings(db: Db, clock: Clock, actor: Actor, settings: SiteSettings): Promise<void> {
  await db.batch([
    { sql: "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", params: [KEY, JSON.stringify(settings), iso(clock)] },
    auditStmt(clock, actor, "site.settings_update", "site", null, { filled: Object.keys(settings) }),
  ]);
}
