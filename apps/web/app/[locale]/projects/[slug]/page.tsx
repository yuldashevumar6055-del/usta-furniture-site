import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectView } from "@/components/catalog-views";
import { isLocale, languageAlternates, LOCALES } from "@/lib/content";
import { getSiteData, getSiteProject } from "@/lib/site-data";

// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

// Works known at build time are pre-rendered; a work published later in /admin is rendered on its first visit.
export async function generateStaticParams() {
  const { projects } = await getSiteData();
  return projects.flatMap((project) => LOCALES.map((locale) => ({ locale, slug: project.slug })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const project = await getSiteProject(slug);
  if (!project) return {};
  return {
    title: project.title[locale],
    alternates: { canonical: `/${locale}/projects/${slug}`, languages: languageAlternates(`/projects/${slug}`) },
  };
}

export default async function ProjectPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  return <ProjectView locale={locale} slug={slug} />;
}
