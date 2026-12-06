import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogView } from "@/components/catalog-views";
import { copy, isLocale } from "@/lib/content";
import { checkProfile } from "@/lib/site-brand";
import { PROFILE_LOCALES } from "@/lib/site-path";

// Re-check the works every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

type Params = Promise<{ locale: string; handle: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, handle } = await params;
  if (!isLocale(locale)) return {};
  const path = `/w/${handle}/projects`;
  return {
    title: copy[locale].projectsTitle,
    alternates: { canonical: `/${locale}${path}`, languages: Object.fromEntries(PROFILE_LOCALES.map((l) => [l, `/${l}${path}`])) },
  };
}

export default async function WorkshopProjects({ params, searchParams }: { params: Params; searchParams: Promise<{ category?: string | string[] }> }) {
  const { locale, handle } = await params;
  if (!isLocale(locale)) notFound();
  await checkProfile(locale, handle, "/projects");
  const { category } = await searchParams;
  return <CatalogView locale={locale} handle={handle} category={Array.isArray(category) ? category[0] : category} />;
}
