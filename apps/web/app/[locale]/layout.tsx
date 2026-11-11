import type { Metadata } from "next";
import { notFound } from "next/navigation";

export function generateStaticParams() {
  return [{ locale: "uz" }, { locale: "ru" }];
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "uz" && locale !== "ru") return {};
  return locale === "ru"
    ? { title: "Мебельная мастерская", description: "Индивидуальные мебельные проекты и портфолио мастерской в Узбекистане." }
    : { title: "Mebel ustaxonasi", description: "Oʻzbekistondagi individual mebel loyihalari va ustaxona portfoliosi." };
}

export default async function LocaleLayout({ children, params }: Readonly<{ children: React.ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale } = await params;
  if (locale !== "uz" && locale !== "ru") notFound();
  return <div lang={locale}>{children}</div>;
}
