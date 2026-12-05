// All workshops of the platform, each as one card leading to its own profile. Profiles are never mixed into one feed:
// a visitor picks a workshop and then sees only that workshop's works.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MobileContactBar } from "@/components/mobile-contact-bar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SiteImage } from "@/components/site-image";
import { isLocale, LOCALES, type Locale } from "@/lib/content";
import { getBrand, mainHandle } from "@/lib/site-brand";
import { getWorkshopDirectory } from "@/lib/site-data";

// Re-check every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

const TEXTS: Record<Locale, { label: string; title: string; intro: string; works: string; empty: string; join: string }> = {
  uz: { label: "Platforma", title: "Mebel ustaxonalari", intro: "Har bir ustaxonaning o‘z sahifasi va o‘z ishlari. Ustaxonani tanlang.", works: "ish", empty: "Hozircha ustaxonalar yo‘q.", join: "O‘z sahifangizni oching" },
  ru: { label: "Платформа", title: "Мебельные мастерские", intro: "У каждой мастерской своя страница и свои работы. Выберите мастерскую.", works: "работ", empty: "Пока нет мастерских.", join: "Открыть свою страницу" },
  en: { label: "Platform", title: "Furniture workshops", intro: "Every workshop has its own page and its own works. Pick a workshop.", works: "works", empty: "No workshops yet.", join: "Open your own page" },
  ar: { label: "المنصة", title: "ورش الأثاث", intro: "لكل ورشة صفحتها وأعمالها الخاصة. اختر ورشة.", works: "أعمال", empty: "لا توجد ورش بعد.", join: "افتح صفحتك" },
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: TEXTS[locale].title, alternates: { canonical: `/${locale}/w`, languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}/w`])) } };
}

export default async function WorkshopsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = TEXTS[locale];
  const [workshops, main, brand] = await Promise.all([getWorkshopDirectory(), mainHandle(), getBrand()]);
  const sizes = "(max-width: 760px) 50vw, (max-width: 1020px) 50vw, 33vw";
  return (
    <>
      <SiteHeader locale={locale} logo={brand.logo} />
      <main className="catalog-page page-width">
        <div className="catalog-intro">
          <p className="eyebrow"><span />{t.label}</p>
          <h1>{t.title}</h1>
          <p className="catalog-lead">{t.intro}</p>
          <p><Link className="text-link" href="/admin?join">{t.join}</Link></p>
        </div>
        {workshops.length ? (
          <div className="project-grid">
            {workshops.map((w) => (
              <Link key={w.handle} href={w.handle === main ? `/${locale}` : `/${locale}/w/${w.handle}`} className="project-card">
                <div className="project-image">
                  {w.cover && <SiteImage className="project-photo-fill" photo={w.cover} alt="" decorative fill sizes={sizes} />}
                  {w.cover && <SiteImage className="project-photo" photo={w.cover} alt={w.name} fill sizes={sizes} />}
                </div>
                <div className="project-card-copy">
                  <h3>{w.name}</h3>
                  <p>{w.works} {t.works}</p>
                </div>
              </Link>
            ))}
          </div>
        ) : <p className="catalog-lead">{t.empty}</p>}
      </main>
      <SiteFooter locale={locale} />
      <MobileContactBar locale={locale} />
    </>
  );
}
