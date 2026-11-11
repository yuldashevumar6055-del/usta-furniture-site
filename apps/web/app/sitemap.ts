import type { MetadataRoute } from "next";
import { getSiteData } from "@/lib/site-data";
import { siteUrl } from "@/lib/site-url";

const locales = ["uz", "ru"] as const;

function entry(path: string, priority: number): MetadataRoute.Sitemap[number] {
  const base = siteUrl();
  return {
    url: `${base}/uz${path}`,
    priority,
    alternates: { languages: Object.fromEntries(locales.map((locale) => [locale, `${base}/${locale}${path}`])) },
  };
}

// One entry per page (Uzbek URL) with the Russian version listed as an hreflang alternate,
// plus the Russian URL itself so both languages are discovered.
// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { projects } = await getSiteData();
  const paths: [string, number][] = [["", 1], ["/projects", 0.8], ...projects.map((project): [string, number] => [`/projects/${project.slug}`, 0.6])];
  return paths.flatMap(([path, priority]) => {
    const uz = entry(path, priority);
    return [uz, { ...uz, url: `${siteUrl()}/ru${path}` }];
  });
}
