import type { Metadata } from "next";
import { brandCss, fillBrand } from "@/lib/brand";
import { getBrand } from "@/lib/site-brand";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    // Makes canonical and hreflang links absolute, which search engines require. Without it Next.js leaves them
    // relative ("/uz"), and Google ignores relative hreflang. The address comes from NEXT_PUBLIC_SITE_URL, or from
    // Vercel's own production domain, so no manual setting is needed after a deploy.
    metadataBase: new URL(siteUrl()),
    title: {
      default: fillBrand(brand.site.title, "uz", brand),
      template: `%s — ${brand.name.uz}`,
    },
    description: fillBrand(brand.site.description, "uz", brand),
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { colors } = await getBrand();
  return (
    <html lang="uz">
      <head><style dangerouslySetInnerHTML={{ __html: brandCss(colors) }} /></head>
      <body>{children}</body>
    </html>
  );
}
