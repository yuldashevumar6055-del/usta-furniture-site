// The works list and the page of one work, for the main site (no handle) or a workshop profile (/w/name). The pages in
// app/ check the address and render these, so the main site and every profile look and behave the same way.
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { ContactActions } from "@/components/contact-actions";
import { MobileContactBar } from "@/components/mobile-contact-bar";
import { ProjectCard } from "@/components/project-card";
import { ProjectFilter } from "@/components/project-filter";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SiteImage } from "@/components/site-image";
import { copy, siteCopy, type Locale } from "@/lib/content";
import { getBrand } from "@/lib/site-brand";
import { getSiteData, getSiteProject } from "@/lib/site-data";
import { siteBase } from "@/lib/site-path";

export async function CatalogView({ locale, handle, category }: { locale: Locale; handle?: string; category?: string }) {
  const { projects, categories } = await getSiteData(handle);
  const initialCategory = category && projects.some((project) => project.category === category) ? category : "all";
  const brand = await getBrand(handle);
  const t = siteCopy(locale, brand);
  return (
    <>
      <SiteHeader locale={locale} logo={brand.logo} handle={handle} />
      <main className="catalog-page page-width">
        <div className="catalog-intro">
          <BackButton href={siteBase(locale, handle)} label={t.backHome} />
          <p className="eyebrow"><span />{t.nav.projects}</p>
          <h1>{t.projectsTitle}</h1>
          <p className="catalog-lead">{t.projectsIntro}</p>
        </div>
        <ProjectFilter locale={locale} projects={projects} categories={categories} initialCategory={initialCategory} handle={handle} />
      </main>
      <SiteFooter locale={locale} handle={handle} />
      <MobileContactBar locale={locale} handle={handle} />
    </>
  );
}

export async function ProjectView({ locale, handle, slug }: { locale: Locale; handle?: string; slug: string }) {
  const project = await getSiteProject(slug, handle);
  if (!project) notFound();
  const { projects, categories } = await getSiteData(handle);
  const t = copy[locale];
  const base = siteBase(locale, handle);
  const category = categories.find((item) => item.id === project.category);
  const related = projects.filter((item) => item.category === project.category && item.slug !== project.slug).slice(0, 3);
  return (
    <>
      <SiteHeader locale={locale} logo={(await getBrand(handle)).logo} handle={handle} />
      <main>
        <section className="project-detail page-width">
          <BackButton href={`${base}/projects`} label={t.back} />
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
            <ContactActions locale={locale} compact handle={handle} />
          </section>
        </section>
        {related.length > 0 && (
          <section className="related-section page-width">
            <div className="section-heading"><h2>{t.related}</h2><Link className="text-link" href={`${base}/projects?category=${project.category}`}>{t.allProjects}</Link></div>
            <div className="related-grid">{related.map((item) => <ProjectCard key={item.id} project={item} categories={categories} locale={locale} handle={handle} />)}</div>
          </section>
        )}
      </main>
      <SiteFooter locale={locale} handle={handle} />
      <MobileContactBar locale={locale} handle={handle} />
    </>
  );
}
