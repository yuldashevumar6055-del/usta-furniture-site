// "Site settings" of the admin panel: one JSON value per workshop, in workshops.settings (so it is also in every backup).
// USTA's settings saved before the platform existed were copied there by migrations/0008_workshops.sql.
import type { Actor, Clock, Db } from "./ports.ts";
import { iso } from "./ports.ts";
import { auditStmt } from "./audit.ts";
import { parseSiteSettings, type SiteSettings } from "../../web/lib/site-settings.ts";
import { MAIN_WORKSHOP_ID } from "./workshops/workshops.ts";

/** A stored value that no longer passes the rules (damaged, or from an older version) counts as "nothing saved". */
export function settingsFromJson(value: string | null | undefined): SiteSettings {
  if (!value) return {};
  let stored: unknown;
  try { stored = JSON.parse(value); } catch { return {}; }
  const parsed = parseSiteSettings(stored);
  return parsed.ok ? parsed.value : {};
}

export async function readSiteSettings(db: Db, workshopId: number = MAIN_WORKSHOP_ID): Promise<SiteSettings> {
  const row = await db.first<{ settings: string }>("SELECT settings FROM workshops WHERE id = ?", [workshopId]);
  return settingsFromJson(row?.settings);
}

/** Replaces the settings. The audit entry lists which parts are filled in, not the contents (they include contacts). */
export async function saveSiteSettings(db: Db, clock: Clock, actor: Actor, settings: SiteSettings, workshopId: number = MAIN_WORKSHOP_ID): Promise<void> {
  await db.batch([
    { sql: "UPDATE workshops SET settings = ?, updated_at = ? WHERE id = ?", params: [JSON.stringify(settings), iso(clock), workshopId] },
    auditStmt(clock, actor, "site.settings_update", "site", null, { filled: Object.keys(settings) }),
  ]);
}
