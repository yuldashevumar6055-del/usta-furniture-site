// The workshop as the website shows it. Strongest first: "Site settings" in the admin panel, contacts set on the hosting
// (NEXT_PUBLIC_*), brand/brand.json. A saved change appears on the site within about a minute, like a published work.
import { cache } from "react";
import { brand as standard, withSettings, type Brand } from "./brand.ts";
import { apiBase, REVALIDATE_SECONDS } from "./site-data";
import { parseSiteSettings, type SiteSettings } from "./site-settings.ts";

async function loadSettings(): Promise<SiteSettings> {
  if (!apiBase()) return {};
  const res = await fetch(`${apiBase()}/api/public/site`, { next: { revalidate: REVALIDATE_SECONDS } });
  if (res.status === 404) return {}; // an API version from before the settings existed
  // Any other failure stops this refresh, so visitors keep the last good page instead of seeing the standard texts flash up.
  if (!res.ok) throw new Error(`site API /api/public/site -> HTTP ${res.status}`);
  const parsed = parseSiteSettings(((await res.json()) as { settings?: unknown }).settings ?? {});
  return parsed.ok ? parsed.value : {};
}

export const getBrand = cache(async (): Promise<Brand> => {
  const contacts = {
    phone: process.env.NEXT_PUBLIC_CONTACT_PHONE?.trim() || standard.contacts.phone,
    telegram: process.env.NEXT_PUBLIC_TELEGRAM_URL?.trim() || standard.contacts.telegram,
    whatsapp: process.env.NEXT_PUBLIC_WHATSAPP_URL?.trim() || standard.contacts.whatsapp,
  };
  return withSettings({ ...standard, contacts }, await loadSettings());
});
