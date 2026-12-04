import type { Metadata, Viewport } from "next";
import { brand } from "@/lib/brand";
import "./admin.css";

export const metadata: Metadata = {
  title: { absolute: `${brand.logo} — boshqaruv` },
  robots: { index: false, follow: false, nocache: true },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: brand.colors.site.ink };

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
