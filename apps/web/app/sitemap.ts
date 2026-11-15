import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/content";
import { getSiteData } from "@/lib/site-data";
import { siteUrl } from "@/lib/site-url";

// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

// Every page in every language; each entry lists all its language versions as hreflang alternates.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const { projects } = await getSiteData();
  const paths: [string, number][] = [["", 1], ["/projects", 0.8], ...projects.map((project): [string, number] => [`/projects/${project.slug}`, 0.6])];
  return paths.flatMap(([path, priority]) => {
    const languages = Object.fromEntries(LOCALES.map((locale) => [locale, `${base}/${locale}${path}`]));
    return LOCALES.map((locale) => ({ url: `${base}/${locale}${path}`, priority, alternates: { languages } }));
  });
}
