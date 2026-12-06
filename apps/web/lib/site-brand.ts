// The workshop as the website shows it. Strongest first: "Site settings" in the admin panel, contacts set on the hosting
// (NEXT_PUBLIC_*, main site only), brand/brand.json. A saved change appears on the site within about a minute, like a
// published work. Workshop profiles (/w/name) start from brand/template.json (neutral texts) and the workshop's name.
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import template from "../brand/template.json" with { type: "json" };
import { brand as standard, withSettings, type Brand, type BrandLocale } from "./brand.ts";
import { apiBase, isHandle, REVALIDATE_SECONDS, workshopQuery } from "./site-data";
import { parseSiteSettings, type SiteSettings } from "./site-settings.ts";

export interface Workshop { handle: string; name: string }
interface SiteAnswer { settings: SiteSettings; workshop: Workshop | null }

/** Settings of the main site or of one profile; null when that profile does not exist (or is blocked). */
const loadSite = cache(async (handle?: string): Promise<SiteAnswer | null> => {
  if (!apiBase()) return handle ? null : { settings: {}, workshop: null };
  if (handle !== undefined && !isHandle(handle)) return null;
  const res = await fetch(`${apiBase()}/api/public/site${workshopQuery(handle, true)}`, { next: { revalidate: REVALIDATE_SECONDS } });
  if (res.status === 404) return handle ? null : { settings: {}, workshop: null }; // main site: an API from before the settings existed
  // Any other failure stops this refresh, so visitors keep the last good page instead of seeing the standard texts flash up.
  if (!res.ok) throw new Error(`site API /api/public/site -> HTTP ${res.status}`);
  const body = (await res.json()) as { settings?: unknown; workshop?: Workshop };
  const parsed = parseSiteSettings(body.settings ?? {});
  return { settings: parsed.ok ? parsed.value : {}, workshop: body.workshop ?? null };
});

/** A workshop profile by its name in the address, or null (unknown, blocked, or the site has no API). */
export async function getWorkshop(handle: string): Promise<Workshop | null> {
  return (await loadSite(handle))?.workshop ?? null;
}

export const getBrand = cache(async (handle?: string): Promise<Brand> => {
  if (handle) {
    const site = await loadSite(handle);
    const name = site?.workshop?.name ?? handle;
    const base = template as Brand;
    const names = Object.fromEntries(Object.keys(base.name).map((l) => [l, name])) as Record<BrandLocale, string>;
    return withSettings({ ...base, id: handle, logo: name, name: names }, site?.settings ?? {});
  }
  const contacts = {
    phone: process.env.NEXT_PUBLIC_CONTACT_PHONE?.trim() || standard.contacts.phone,
    telegram: process.env.NEXT_PUBLIC_TELEGRAM_URL?.trim() || standard.contacts.telegram,
    whatsapp: process.env.NEXT_PUBLIC_WHATSAPP_URL?.trim() || standard.contacts.whatsapp,
  };
  return withSettings({ ...standard, contacts }, (await loadSite())?.settings ?? {});
});

/** The main site's own profile name (its works are shown at /uz, not under /w/name); null without the API. */
export async function mainHandle(): Promise<string | null> {
  return (await loadSite())?.workshop?.handle ?? null;
}

/** Before a profile page (/w/name/...) loads its works: the main workshop's pages live at /uz/... (`rest` is the part
 * after the name), and an unknown or blocked profile is "not found" instead of a failed request to the site API. */
export async function checkProfile(locale: string, handle: string, rest = ""): Promise<void> {
  if (handle === (await mainHandle())) redirect(`/${locale}${rest}`);
  if (!(await getWorkshop(handle))) notFound();
}
