import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { ProjectFilter } from "@/components/project-filter";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { copy, isLocale, languageAlternates, siteCopy, type Locale } from "@/lib/content";
import { getBrand } from "@/lib/site-brand";
import { getSiteData } from "@/lib/site-data";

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
  const { locale: rawLocale } = await params;
  if (!isLocale(rawLocale)) notFound();
  const locale: Locale = rawLocale;
  const { category: rawCategory } = await searchParams;
  const category = Array.isArray(rawCategory) ? rawCategory[0] : rawCategory;
  const { projects, categories } = await getSiteData();
  const initialCategory = category && projects.some((project) => project.category === category) ? category : "all";
  const brand = await getBrand();
  const t = siteCopy(locale, brand);
  return (
    <>
      <SiteHeader locale={locale} logo={brand.logo} />
      <main className="catalog-page page-width">
        <div className="catalog-intro">
          <BackButton href={`/${locale}`} label={t.backHome} />
          <p className="eyebrow"><span />{t.nav.projects}</p>
          <h1>{t.projectsTitle}</h1>
          <p className="catalog-lead">{t.projectsIntro}</p>
        </div>
        <ProjectFilter locale={locale} projects={projects} categories={categories} initialCategory={initialCategory} />
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
