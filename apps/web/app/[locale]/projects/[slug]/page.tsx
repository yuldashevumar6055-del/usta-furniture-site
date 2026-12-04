import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { ContactActions } from "@/components/contact-actions";
import { ProjectCard } from "@/components/project-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SiteImage } from "@/components/site-image";
import { copy, isLocale, languageAlternates, LOCALES, type Locale } from "@/lib/content";
import { getBrand } from "@/lib/site-brand";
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
  const { locale: rawLocale, slug } = await params;
  if (!isLocale(rawLocale)) notFound();
  const locale: Locale = rawLocale;
  const project = await getSiteProject(slug);
  if (!project) notFound();
  const { projects, categories } = await getSiteData();
  const t = copy[locale];
  const category = categories.find((item) => item.id === project.category);
  const related = projects.filter((item) => item.category === project.category && item.slug !== project.slug).slice(0, 3);
  return (
    <>
      <SiteHeader locale={locale} logo={(await getBrand()).logo} />
      <main>
        <section className="project-detail page-width">
          <BackButton href={`/${locale}/projects`} label={t.back} />
          <div className="detail-heading">
            {category && <p className="eyebrow"><span />{category.title[locale]}</p>}
            <h1>{project.title[locale]}</h1>
          </div>
          <div className="detail-gallery">
            {project.photos.map((photo, index) => (
              <figure className={index === 0 ? "detail-figure is-lead" : "detail-figure"} key={photo.id}>
                <SiteImage className="detail-photo" photo={photo} alt={photo.alt[locale]}
                  sizes={index === 0 ? "(max-width: 760px) 100vw, 92vw" : "(max-width: 760px) 100vw, 46vw"} priority={index === 0} />
              </figure>
            ))}
          </div>
          <div className="detail-body">
            <div className="detail-description"><p className="eyebrow"><span />{t.details}</p><p>{project.description[locale]}</p></div>
          </div>
          <section className="detail-cta">
            <div><p className="eyebrow eyebrow-light"><span />{t.contactLabel}</p><h2>{t.projectCta}</h2></div>
            <ContactActions locale={locale} compact />
          </section>
        </section>
        {related.length > 0 && (
          <section className="related-section page-width">
            <div className="section-heading"><h2>{t.related}</h2><Link className="text-link" href={`/${locale}/projects?category=${project.category}`}>{t.allProjects}</Link></div>
            <div className="related-grid">{related.map((item) => <ProjectCard key={item.id} project={item} categories={categories} locale={locale} />)}</div>
          </section>
        )}
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
