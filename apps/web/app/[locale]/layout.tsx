import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/components/fonts/arabic";
import { arabicFontVars } from "@/lib/fonts";
import { dirOf, isLocale, languageAlternates, LOCALES, siteCopy } from "@/lib/content";
import { getBrand } from "@/lib/site-brand";

// Arabic letters are not in the site's Latin/Cyrillic fonts. Those font files are only downloaded by the browser when a
// page actually shows Arabic text (each covers the Arabic range only), so other languages do not pay for them.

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
    // The phone contact bar is part of each page (main site or workshop profile), so it shows that site's own contacts.
    <div lang={locale} dir={dirOf(locale)} style={arabicFontVars}>
      {children}
    </div>
  );
}
