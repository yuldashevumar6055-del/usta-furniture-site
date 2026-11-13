import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactActions } from "@/components/contact-actions";
import { InquiryForm } from "@/components/inquiry-form";
import { ProjectCard } from "@/components/project-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SiteImage } from "@/components/site-image";
import { copy, type Locale } from "@/lib/content";
import { getSiteData, heroPhotoOf } from "@/lib/site-data";

// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  if (rawLocale !== "uz" && rawLocale !== "ru") notFound();
  const locale: Locale = rawLocale;
  const t = copy[locale];
  const data = await getSiteData();
  const { projects, categories } = data;
  const heroPhoto = heroPhotoOf(data);
  // Works marked "show on the home page"; if none are marked yet, the newest ones.
  const marked = projects.filter((project) => project.featured);
  // A short preview, not a second catalog: one row of 3 on wide screens, 2 on phones (the 3rd is hidden by CSS).
  const featured = (marked.length ? marked : projects).slice(0, 3);
  return (
    <>
      <SiteHeader locale={locale} overlay />
      <main>
        <section className="hero">
          <div className="hero-image">
            {heroPhoto && <SiteImage className="hero-photo" photo={heroPhoto} alt={heroPhoto.alt[locale]} fill priority sizes="100vw" />}
          </div>
          <div className="hero-shade" />
          <div className="hero-content">
            <p className="eyebrow">{t.heroEyebrow}</p>
            <h1>{t.heroTitle}</h1>
            <p className="hero-intro">{t.heroText}</p>
            <div className="hero-actions">
              <Link className="button button-dark" href={`/${locale}/projects`}>{t.viewProjects}</Link>
              <Link className="button button-ghost" href={`/${locale}#contact`}>{t.startProject}</Link>
            </div>
          </div>
          <div className="hero-bottom">
            <div className="hero-benefits">
              {t.reasons.map((reason, index) => (
                <article className="hero-benefit" key={reason.title}>
                  <BenefitIcon index={index} />
                  <div><h2>{reason.title}</h2><p>{reason.text}</p></div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="intro-section page-width" id="about">
          <p className="eyebrow">{t.introLabel}</p>
          <div className="intro-copy">
            <h2>{t.introTitle}</h2>
            <p>{t.introText}</p>
          </div>
        </section>

        <section className="categories-section page-width" id="categories">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t.categoriesLabel}</p>
              <h2>{t.categoriesTitle}</h2>
            </div>
          </div>
          <ul className="category-list">
            {categories.map((category) => {
              const inCategory = projects.filter((project) => project.category === category.id);
              const cover = inCategory.find((project) => project.photos[0])?.photos[0];
              return (
                <li key={category.id}>
                  <Link href={`/${locale}/projects?category=${category.id}`}>
                    <div className="category-image">
                      {cover && <SiteImage className="category-photo" photo={cover} alt="" decorative fill sizes="(max-width: 760px) 50vw, 33vw" />}
                    </div>
                    <span className="category-copy">
                      <span>{category.title[locale]}</span>
                      <small>{inCategory.length}</small>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="featured-section">
          <div className="page-width">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{t.featuredLabel}</p>
                <h2>{t.featuredTitle}</h2>
              </div>
              <Link className="text-link" href={`/${locale}/projects`}>{t.allProjects}</Link>
            </div>
            <div className="featured-grid">
              {featured.map((project) => <ProjectCard key={project.id} project={project} categories={categories} locale={locale} />)}
            </div>
          </div>
        </section>

        <section className="process-section page-width" id="process">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t.processLabel}</p>
              <h2>{t.processTitle}</h2>
            </div>
          </div>
          <ol className="process-steps">
            {t.steps.map((step, index) => (
              <li key={step}><span>{String(index + 1).padStart(2, "0")}</span><p>{step}</p></li>
            ))}
          </ol>
        </section>

        <section className="contact-section page-width" id="contact">
          <div className="contact-heading">
            <p className="eyebrow"><span />{t.contactLabel}</p>
            <h2>{t.contactTitle}</h2><p>{t.contactText}</p>
            <ContactActions locale={locale} />
          </div>
          <InquiryForm locale={locale} />
        </section>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}

function BenefitIcon({ index }: { index: number }) {
  const icons = [
    <path key="diamond" d="M12 3 2.5 9l9.5 12 9.5-12L12 3Zm-9.5 6h19M12 21 8 9l4-6 4 6-4 12Z" />,
    <path key="ruler" d="m4 17 13-13 4 4L8 21l-4-4Zm3-3 2 2m1-5 2 2m1-5 2 2m1-5 2 2" />,
    <path key="shield" d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Zm-4-10 3 3 5-6" />,
    <path key="headset" d="M4 13v-2a8 8 0 0 1 16 0v2m-16-1H3v6h4v-6H4Zm16 0h1v6h-4v-6h3Zm-3 8c-1 1-2 1-4 1" />,
  ];
  return <svg className="benefit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[index % icons.length]}</svg>;
}
