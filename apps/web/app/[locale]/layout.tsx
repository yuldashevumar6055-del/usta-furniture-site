import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from "next/font/google";
import { MobileContactBar } from "@/components/mobile-contact-bar";
import { dirOf, isLocale, languageAlternates, LOCALES, siteCopy } from "@/lib/content";
import { getBrand } from "@/lib/site-brand";

// Arabic letters are not in the site's Latin/Cyrillic fonts. These two are only downloaded by the browser when a page
// actually shows Arabic text (the font files cover the Arabic range only), so other languages do not pay for them.
const arabicSans = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600"], variable: "--ar-sans", display: "swap", preload: false });
const arabicSerif = Noto_Naskh_Arabic({ subsets: ["arabic"], weight: ["400", "500"], variable: "--ar-serif", display: "swap", preload: false });

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = siteCopy(locale, await getBrand());
  return { title: t.metaTitle, description: t.metaDescription, alternates: { canonical: `/${locale}`, languages: languageAlternates("") } };
}

export default async function LocaleLayout({ children, params }: Readonly<{ children: React.ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div lang={locale} dir={dirOf(locale)} className={`${arabicSans.variable} ${arabicSerif.variable}`}>
      {children}
      <MobileContactBar locale={locale} />
    </div>
  );
}
