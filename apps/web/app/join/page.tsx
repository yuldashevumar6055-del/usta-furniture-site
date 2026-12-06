import { redirect } from "next/navigation";

// The workshop owners' entrance: open a page or log in to one. Only owners use it; the main site's own panel stays
// at /admin. The panel lives on the Cloudflare admin Worker (ADMIN_PANEL_URL); "?join" switches it to owners only.
export const dynamic = "force-dynamic";

export default function JoinPage() {
  const panel = process.env.ADMIN_PANEL_URL?.trim();
  redirect(panel ? `${panel}${panel.includes("?") ? "&" : "?"}join` : "/admin?join");
}
