import { notFound } from "next/navigation";
import { HomeView } from "@/components/home/home-view";
import { isLocale } from "@/lib/content";

// Re-check the works every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

export default async function WorkshopHome({ params }: { params: Promise<{ locale: string; handle: string }> }) {
  const { locale, handle } = await params;
  if (!isLocale(locale)) notFound();
  return <HomeView locale={locale} handle={handle} />;
}
