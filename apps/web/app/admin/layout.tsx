import type { Metadata, Viewport } from "next";
import "./admin.css";

export const metadata: Metadata = {
  title: { absolute: "USTA — boshqaruv" },
  robots: { index: false, follow: false, nocache: true },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#292720" };

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
