import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectView } from "@/components/catalog-views";
import { isLocale } from "@/lib/content";
import { PROFILE_LOCALES } from "@/lib/site-path";
import { getSiteProject } from "@/lib/site-data";
import { checkProfile, getWorkshop, mainHandle } from "@/lib/site-brand";

// Re-check the works every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

type Params = Promise<{ locale: string; handle: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, handle, slug } = await params;
  if (!isLocale(locale)) return {};
  if (handle === (await mainHandle()) || !(await getWorkshop(handle))) return {};
  const project = await getSiteProject(slug, handle);
  if (!project) return {};
  const path = `/w/${handle}/projects/${slug}`;
  return {
    title: project.title[locale],
    alternates: { canonical: `/${locale}${path}`, languages: Object.fromEntries(PROFILE_LOCALES.map((l) => [l, `/${l}${path}`])) },
  };
}

export default async function WorkshopProject({ params }: { params: Params }) {
  const { locale, handle, slug } = await params;
  if (!isLocale(locale)) notFound();
  await checkProfile(locale, handle, `/projects/${slug}`);
  return <ProjectView locale={locale} handle={handle} slug={slug} />;
}
