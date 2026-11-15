import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from "@/lib/content";

// Only the bare "/" is handled here: a visitor who chose a language before goes back to it (cookie set by the
// language switcher); a first-time visitor goes to the site language their browser ranks highest; everyone else to
// /uz (default). All other URLs are untouched, so the language pages stay static.
export function middleware(request: NextRequest) {
  const saved = request.cookies.get("usta_locale")?.value;
  const locale = isLocale(saved) ? saved : preferredLocale(request.headers.get("accept-language")) ?? DEFAULT_LOCALE;
  return NextResponse.redirect(new URL(`/${locale}`, request.url), 307);
}

/** The site language ranked highest in Accept-Language (e.g. "ar-SA,ar;q=0.9,en;q=0.8" -> "ar"), or null. */
export function preferredLocale(header: string | null): Locale | null {
  if (!header) return null;
  const ranked = header.split(",").map((part, index) => {
    const [tag, ...params] = part.trim().toLowerCase().split(";");
    const q = Number(params.find((p) => p.trim().startsWith("q="))?.split("=")[1] ?? "1");
    return { lang: tag.split("-")[0], q: Number.isFinite(q) ? q : 0, index };
  }).filter((r) => r.q > 0).sort((a, b) => b.q - a.q || a.index - b.index);
  const first = ranked.find((r) => (LOCALES as readonly string[]).includes(r.lang));
  return first && isLocale(first.lang) ? first.lang : null;
}

export const config = { matcher: ["/"] };
