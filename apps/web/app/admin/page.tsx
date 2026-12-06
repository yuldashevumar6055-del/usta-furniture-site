import { redirect } from "next/navigation";
import { AdminApp } from "@/components/admin/admin-app";

// The whole panel runs in the browser and talks to the API (apps/api). This page itself contains no data.
// ADMIN_PANEL_URL (e.g. https://usta-admin.<name>.workers.dev/admin/): the panel lives on the Cloudflare admin Worker,
// so this address just forwards there (the login cookie then stays on one address, which Safari on iPhone requires).
// The query is kept: /admin?join (the "open your page" buttons) must land on the sign-up form, not the login.
export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const panel = process.env.ADMIN_PANEL_URL?.trim();
  if (panel) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) for (const v of [value ?? ""].flat()) query.append(key, v);
    const rest = query.toString().replace(/=(?=&|$)/g, "");
    redirect(rest ? `${panel}${panel.includes("?") ? "&" : "?"}${rest}` : panel);
  }
  return <AdminApp />;
}
