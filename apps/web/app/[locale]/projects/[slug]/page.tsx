import Image from "next/image";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactActions } from "@/components/contact-actions";
import { ProjectCard } from "@/components/project-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { categories, copy, projects, type Locale } from "@/lib/content";

export function generateStaticParams() {
  return projects.flatMap((project) => ["uz", "ru"].map((locale) => ({ locale, slug: project.slug })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const project = projects.find((item) => item.slug === slug);
  if (!project || (locale !== "uz" && locale !== "ru")) return {};
  return {
    title: project.title[locale],
    alternates: { canonical: `/${locale}/projects/${slug}`, languages: { uz: `/uz/projects/${slug}`, ru: `/ru/projects/${slug}`, "x-default": `/uz/projects/${slug}` } },
  };
}

export default async function ProjectPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale: rawLocale, slug } = await params;
  if (rawLocale !== "uz" && rawLocale !== "ru") notFound();
  const locale: Locale = rawLocale;
  const project = projects.find((item) => item.slug === slug);
  if (!project) notFound();
  const t = copy[locale];
  const category = categories.find((item) => item.id === project.category)!;
  const related = projects.filter((item) => item.category === project.category && item.slug !== project.slug).slice(0, 3);
  return (
    <>
      <SiteHeader locale={locale} />
      <main>
        <section className="project-detail page-width">
          <Link href={`/${locale}/projects`} className="back-link">{t.back}</Link>
          <div className="detail-heading">
            <p className="eyebrow"><span />{category.title[locale]}</p>
            <h1>{project.title[locale]}</h1>
          </div>
          <div className="detail-gallery">
            {project.photos.map((photo) => (
              <figure className="detail-figure" key={photo.id}>
                <div className="detail-visual">
                  <Image className="project-photo" src={photo.src} alt={photo.alt[locale]} fill sizes="(max-width: 760px) 100vw, 92vw" priority />
                  <span className="concept-tag">{t.demoTag}</span>
                </div>
                <figcaption className="photo-credit">
                  {t.photoSource}: {photo.author} · <Link href={photo.sourceUrl} target="_blank" rel="noreferrer">Pexels</Link>
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="detail-body">
            <div className="detail-description"><p className="eyebrow"><span />{t.details}</p><p>{project.description[locale]}</p></div>
            <p className="detail-demo-note">{t.demoNotice}</p>
          </div>
          <section className="detail-cta">
            <div><p className="eyebrow eyebrow-light"><span />{t.contactLabel}</p><h2>{t.projectCta}</h2></div>
            <ContactActions locale={locale} compact />
          </section>
        </section>
        {related.length > 0 && (
          <section className="related-section page-width">
            <div className="section-heading"><h2>{t.related}</h2><Link className="text-link" href={`/${locale}/projects?category=${project.category}`}>{t.allProjects}</Link></div>
            <div className="related-grid">{related.map((item) => <ProjectCard key={item.id} project={item} locale={locale} />)}</div>
          </section>
        )}
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
