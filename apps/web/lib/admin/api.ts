// Browser client for the admin API (apps/api). Every request sends the chosen language, so the server's error
// messages come back in Uzbek or Russian, ready to show as they are.
import type { AdminLang } from "./texts";

/** API address. Production: set NEXT_PUBLIC_ADMIN_API_URL. Local `next dev`: the local server from `npm run admin:api`.
 * "same-origin": the panel is served by the API Worker itself (scripts/build-admin.mjs), so requests go to the page's own address. */
const configuredApiUrl = process.env.NEXT_PUBLIC_ADMIN_API_URL?.trim();
export const ADMIN_API_URL = configuredApiUrl === "same-origin" && typeof window !== "undefined"
  ? window.location.origin
  : (configuredApiUrl || (process.env.NODE_ENV === "development" ? "http://localhost:8787" : "")).replace(/\/+$/, "");

const TOKEN_KEY = "usta_admin_dev_token";

/** Local development login: `npm run admin:api` prints a /admin#token=… link; the token stays in this browser tab only. */
export function captureDevToken(): void {
  try {
    const match = window.location.hash.match(/token=([\w-]+)/);
    if (match) {
      sessionStorage.setItem(TOKEN_KEY, match[1]);
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  } catch { /* storage blocked: Access login still works */ }
}
function devToken(): string | null {
  try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export const hasDevToken = () => devToken() !== null;

export class ApiError extends Error {
  /** On 401: which login the server expects ("password" or "access"). */
  login?: string;
  constructor(public status: number, public code: string, message: string, public reasons: string[] = []) { super(message); }
}

export async function api<T = unknown>(lang: AdminLang, method: string, path: string, body?: unknown | Uint8Array, extraHeaders: Record<string, string> = {}): Promise<T> {
  if (!ADMIN_API_URL) throw new ApiError(0, "not_configured", "");
  const headers: Record<string, string> = { "x-lang": lang, ...extraHeaders };
  // Login cookie and dev token go only to admin endpoints (the API allows credentials there, not on public reads).
  const isAdmin = path.startsWith("/api/admin/");
  const token = devToken();
  if (token && isAdmin) headers["x-dev-token"] = token;
  let payload: BodyInit | undefined;
  if (body instanceof Uint8Array) { payload = body as Uint8Array<ArrayBuffer>; headers["content-type"] = "application/octet-stream"; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers["content-type"] = "application/json"; }
  let res: Response;
  try {
    // Same address as the page (panel served by the admin Worker): the whole address is behind Cloudflare Access, so even
    // public reads need the login cookie, otherwise Access answers with a redirect to its login page.
    const sameOrigin = typeof window !== "undefined" && ADMIN_API_URL === window.location.origin;
    res = await fetch(ADMIN_API_URL + path, { method, headers, body: payload, credentials: isAdmin || sameOrigin ? "include" : "omit", cache: "no-store" });
  } catch {
    throw new ApiError(0, "network", "");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const reasons = Array.isArray(data.reasons) ? (data.reasons as { message?: string }[]).map((r) => r.message ?? "").filter(Boolean) : [];
    const error = new ApiError(res.status, String(data.error ?? "error"), String(data.message ?? ""), reasons);
    if (typeof data.login === "string") error.login = data.login;
    throw error;
  }
  return data as T;
}

// ---------- Shapes returned by apps/api/src/projects/queries.ts ----------
export interface Category { id: number; slug: string; names: Record<string, string> }
export interface Variant { width: number; format: string; url: string; status?: string }
export interface ListedProject {
  id: string; slug: string; categoryId: number; featured: boolean; titles: { uz: string; ru: string };
  publishedAt: string | null; deletedAt: string | null; ready: boolean; visible: boolean; imageCount: number; cover: Variant[];
}
export interface ProjectList { projects: ListedProject[]; nextOffset: number | null; counts: { drafts: number; published: number; trash: number } }
export interface AdminImage { id: string; position: number; isCover: boolean; name: string; upload: string; variants: Variant[] }
export interface AdminProject {
  id: string; slug: string; categoryId: number; featured: boolean; publishedAt: string | null; deletedAt: string | null;
  translations: Record<string, { title: string; description: string }>; images: AdminImage[]; publishable: boolean; blockers: string[];
}

/** Smallest verified photo version, for thumbnails. */
export const thumbUrl = (variants: Variant[]) => {
  const ok = variants.filter((v) => v.status === undefined || v.status === "verified").sort((a, b) => a.width - b.width);
  return ok[0]?.url ?? null;
};
/** A photo is complete when all three public sizes are stored and checked. */
export const REQUIRED_WIDTHS = [480, 960, 1600] as const;
export const imageComplete = (img: AdminImage) =>
  img.upload === "stored" && REQUIRED_WIDTHS.every((w) => img.variants.some((v) => v.width === w && v.status === "verified"));
