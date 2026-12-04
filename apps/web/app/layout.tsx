import type { Metadata } from "next";
import { brand, brandCss, fillBrand } from "@/lib/brand";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

export const metadata: Metadata = {
  // Makes canonical and hreflang links absolute, which search engines require. Without it Next.js leaves them
  // relative ("/uz"), and Google ignores relative hreflang. The address comes from NEXT_PUBLIC_SITE_URL, or from
  // Vercel's own production domain, so no manual setting is needed after a deploy.
  metadataBase: new URL(siteUrl()),
  title: {
    default: fillBrand(brand.site.title, "uz"),
    template: `%s — ${brand.name.uz}`,
  },
  description: fillBrand(brand.site.description, "uz"),
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="uz">
      <head><style dangerouslySetInnerHTML={{ __html: brandCss() }} /></head>
      <body>{children}</body>
    </html>
  );
}
