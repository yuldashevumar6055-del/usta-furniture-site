import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogView } from "@/components/catalog-views";
import { copy, isLocale, languageAlternates } from "@/lib/content";

// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: copy[locale].projectsTitle,
    alternates: { canonical: `/${locale}/projects`, languages: languageAlternates("/projects") },
  };
}

export default async function ProjectsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ category?: string | string[] }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { category } = await searchParams;
  return <CatalogView locale={locale} category={Array.isArray(category) ? category[0] : category} />;
}
