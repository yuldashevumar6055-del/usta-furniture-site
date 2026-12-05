import { notFound } from "next/navigation";
import { HomeView } from "@/components/home/home-view";
import { isLocale } from "@/lib/content";

// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <HomeView locale={locale} />;
}
