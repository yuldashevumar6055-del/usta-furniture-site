import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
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
