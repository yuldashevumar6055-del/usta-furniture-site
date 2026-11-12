import { redirect } from "next/navigation";
import { AdminApp } from "@/components/admin/admin-app";

// The whole panel runs in the browser and talks to the API (apps/api). This page itself contains no data.
// ADMIN_PANEL_URL (e.g. https://usta-admin.<name>.workers.dev/admin/): the panel lives on the Cloudflare admin Worker,
// so this address just forwards there (the login cookie then stays on one address, which Safari on iPhone requires).
export default function AdminPage() {
  const panel = process.env.ADMIN_PANEL_URL?.trim();
  if (panel) redirect(panel);
  return <AdminApp />;
}
