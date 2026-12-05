import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/content";
import { mainHandle } from "@/lib/site-brand";
import { getSiteData, getWorkshopDirectory } from "@/lib/site-data";
import { PROFILE_LOCALES } from "@/lib/site-path";
import { siteUrl } from "@/lib/site-url";

// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

// Every page in every language; each entry lists all its language versions as hreflang alternates.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const [{ projects }, workshops, main] = await Promise.all([getSiteData(), getWorkshopDirectory(), mainHandle()]);
  // Workshop profiles: their home and works pages (each work page is found from there).
  const profiles = workshops.filter((w) => w.handle !== main)
    .flatMap((w): [string, number][] => [[`/w/${w.handle}`, 0.7], [`/w/${w.handle}/projects`, 0.5]]);
  const paths: [string, number][] = [["", 1], ["/projects", 0.8], ...projects.map((project): [string, number] => [`/projects/${project.slug}`, 0.6]),
    ...(workshops.length ? [["/w", 0.5] as [string, number]] : []), ...profiles];
  return paths.flatMap(([path, priority]) => {
    // Workshop profiles exist in Uzbek and Russian only.
    const locales = path.startsWith("/w/") ? PROFILE_LOCALES : LOCALES;
    const languages = Object.fromEntries(locales.map((locale) => [locale, `${base}/${locale}${path}`]));
    return locales.map((locale) => ({ url: `${base}/${locale}${path}`, priority, alternates: { languages } }));
  });
}
