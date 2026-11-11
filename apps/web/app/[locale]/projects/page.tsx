import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectFilter } from "@/components/project-filter";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { copy, projects, type Locale } from "@/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "ru" ? "Проекты" : "Loyihalar",
    alternates: { canonical: `/${locale}/projects`, languages: { uz: "/uz/projects", ru: "/ru/projects", "x-default": "/uz/projects" } },
  };
}

export default async function ProjectsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ category?: string | string[] }> }) {
  const { locale: rawLocale } = await params;
  if (rawLocale !== "uz" && rawLocale !== "ru") notFound();
  const locale: Locale = rawLocale;
  const { category: rawCategory } = await searchParams;
  const category = Array.isArray(rawCategory) ? rawCategory[0] : rawCategory;
  const initialCategory = category && projects.some((project) => project.category === category)
    ? category as (typeof projects)[number]["category"]
    : "all";
  const t = copy[locale];
  return (
    <>
      <SiteHeader locale={locale} />
      <main className="catalog-page page-width">
        <div className="catalog-intro">
          <p className="eyebrow"><span />{t.nav.projects}</p>
          <h1>{t.projectsTitle}</h1>
          <p className="catalog-lead">{t.projectsIntro}</p>
          <p className="demo-notice catalog-demo-notice">{t.demoNotice}</p>
        </div>
        <ProjectFilter locale={locale} projects={projects} initialCategory={initialCategory} />
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
