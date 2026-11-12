import type { Metadata } from "next";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

export const metadata: Metadata = {
  // Makes canonical and hreflang links absolute, which search engines require. Without it Next.js leaves them
  // relative ("/uz"), and Google ignores relative hreflang. The address comes from NEXT_PUBLIC_SITE_URL, or from
  // Vercel's own production domain, so no manual setting is needed after a deploy.
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Usta — mebel ustaxonasi",
    template: "%s — Usta",
  },
  description: "Oʻzbekiston bo‘ylab individual mebel loyihalari va ustaxona portfoliosi.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="uz">
      <body>{children}</body>
    </html>
  );
}
