// All workshops of the platform, each as one card leading to its own profile. Profiles are never mixed into one feed:
// a visitor picks a workshop and then sees only that workshop's works. This page belongs to the platform itself, so it
// has its own neutral header (not the main workshop's name and contacts).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { WorkshopDirectory, type DirectoryTexts } from "@/components/workshop-directory";
import { isLocale, LOCALES, type Locale } from "@/lib/content";
import { mainHandle } from "@/lib/site-brand";
import { getWorkshopDirectory } from "@/lib/site-data";

// Re-check every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

interface PageTexts extends DirectoryTexts { platform: string; label: string; title: string; intro: string; join: string }
const TEXTS: Record<Locale, PageTexts> = {
  uz: { platform: "Mebel ustaxonalari", label: "Platforma", title: "Mebel ustaxonalari", intro: "Har bir ustaxonaning o‘z sahifasi va o‘z ishlari. Ustaxonani tanlang.", works: "ish", empty: "Hozircha ustaxonalar yo‘q.", join: "O‘z sahifangizni oching", search: "Qidirish", searchHint: "Nomi yoki shahar", nothingFound: "Hech narsa topilmadi." },
  ru: { platform: "Мебельные мастерские", label: "Платформа", title: "Мебельные мастерские", intro: "У каждой мастерской своя страница и свои работы. Выберите мастерскую.", works: "работ", empty: "Пока нет мастерских.", join: "Открыть свою страницу", search: "Поиск", searchHint: "Название или город", nothingFound: "Ничего не найдено." },
  en: { platform: "Furniture workshops", label: "Platform", title: "Furniture workshops", intro: "Every workshop has its own page and its own works. Pick a workshop.", works: "works", empty: "No workshops yet.", join: "Open your own page", search: "Search", searchHint: "Name or city", nothingFound: "Nothing found." },
  ar: { platform: "ورش الأثاث", label: "المنصة", title: "ورش الأثاث", intro: "لكل ورشة صفحتها وأعمالها الخاصة. اختر ورشة.", works: "أعمال", empty: "لا توجد ورش بعد.", join: "افتح صفحتك", search: "بحث", searchHint: "الاسم أو المدينة", nothingFound: "لم يتم العثور على شيء." },
};
/** The platform's name in the header; NEXT_PUBLIC_PLATFORM_NAME replaces the standard wording. */
const platformName = (locale: Locale) => process.env.NEXT_PUBLIC_PLATFORM_NAME?.trim() || TEXTS[locale].platform;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: { absolute: platformName(locale) }, alternates: { canonical: `/${locale}/w`, languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}/w`])) } };
}

export default async function WorkshopsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = TEXTS[locale];
  const [workshops, main] = await Promise.all([getWorkshopDirectory(), mainHandle()]);
  // Workshop profiles exist in Uzbek and Russian; English and Arabic visitors get the Russian page.
  const profileLocale = locale === "uz" ? "uz" : "ru";
  const cards = workshops.map((w) => ({ ...w, href: w.handle === main ? `/${locale}` : `/${profileLocale}/w/${w.handle}` }));
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link href={`/${locale}/w`} className="wordmark">{platformName(locale)}</Link>
          <LanguageSwitcher locale={locale} />
          <Link className="header-cta" href="/admin?join">{t.join}</Link>
        </div>
      </header>
      <main className="catalog-page page-width">
        <div className="catalog-intro">
          <p className="eyebrow"><span />{t.label}</p>
          <h1>{t.title}</h1>
          <p className="catalog-lead">{t.intro}</p>
        </div>
        <WorkshopDirectory workshops={cards} t={t} />
      </main>
      <footer className="site-footer">
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} {platformName(locale)}</span>
          <Link href="/admin?join">{t.join}</Link>
        </div>
      </footer>
    </>
  );
}
