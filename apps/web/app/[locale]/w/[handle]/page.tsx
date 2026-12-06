import { notFound } from "next/navigation";
import { HomeView } from "@/components/home/home-view";
import { isLocale } from "@/lib/content";
import { checkProfile } from "@/lib/site-brand";

// Re-check the works every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

export default async function WorkshopHome({ params }: { params: Promise<{ locale: string; handle: string }> }) {
  const { locale, handle } = await params;
  if (!isLocale(locale)) notFound();
  await checkProfile(locale, handle);
  return <HomeView locale={locale} handle={handle} />;
}
