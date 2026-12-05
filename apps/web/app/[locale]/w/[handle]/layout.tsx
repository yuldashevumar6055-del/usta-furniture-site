// A workshop's own site inside the platform: /uz/w/name. Same pages as the main site, with the workshop's works, texts,
// colours and fonts. An unknown or blocked name is "page not found"; the main workshop's own name leads to the main site.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import "@/components/fonts/classic";
import "@/components/fonts/extra";
import { brandCss } from "@/lib/brand";
import { isLocale, LOCALES, siteCopy } from "@/lib/content";
import { fontVars } from "@/lib/fonts";
import { getBrand, getWorkshop, mainHandle } from "@/lib/site-brand";

type Params = Promise<{ locale: string; handle: string }>;

// No profile is built in advance: each is made on its first visit and then kept and refreshed like the main site's pages.
export function generateStaticParams() {
  return [];
}

const profileAlternates = (handle: string) => Object.fromEntries(LOCALES.map((l) => [l, `/${l}/w/${handle}`]));

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, handle } = await params;
  if (!isLocale(locale) || !(await getWorkshop(handle))) return {};
  const brand = await getBrand(handle);
  const t = siteCopy(locale, brand);
  return {
    // The main site's name is not added to a profile's titles: each workshop is shown under its own name.
    title: { absolute: t.metaTitle.includes(brand.logo) ? t.metaTitle : `${brand.logo} — ${t.metaTitle}`, template: `%s — ${brand.logo}` },
    description: t.metaDescription,
    alternates: { canonical: `/${locale}/w/${handle}`, languages: profileAlternates(handle) },
  };
}

export default async function WorkshopLayout({ children, params }: Readonly<{ children: React.ReactNode; params: Params }>) {
  const { locale, handle } = await params;
  if (!isLocale(locale)) notFound();
  if (handle === (await mainHandle())) redirect(`/${locale}`);
  if (!(await getWorkshop(handle))) notFound();
  const brand = await getBrand(handle);
  return (
    <div style={fontVars(brand.font)}>
      {/* The workshop's palette: comes after the main site's colours in the page, so it replaces them. */}
      <style dangerouslySetInnerHTML={{ __html: brandCss(brand.colors) }} />
      {children}
    </div>
  );
}
