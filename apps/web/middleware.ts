import { NextResponse, type NextRequest } from "next/server";

// Only the bare "/" is handled here: a visitor who chose a language before goes back to it (cookie set by the
// language switcher); a first-time visitor whose browser prefers Russian goes to /ru; everyone else to /uz (default).
// All other URLs are untouched, so /uz and /ru pages stay static.
export function middleware(request: NextRequest) {
  const saved = request.cookies.get("usta_locale")?.value;
  const locale = saved === "uz" || saved === "ru" ? saved : prefersRussian(request.headers.get("accept-language")) ? "ru" : "uz";
  return NextResponse.redirect(new URL(`/${locale}`, request.url), 307);
}

/** True when Russian is ranked above Uzbek in Accept-Language (e.g. "ru-RU,ru;q=0.9,en;q=0.8"). */
function prefersRussian(header: string | null): boolean {
  if (!header) return false;
  const ranked = header.split(",").map((part, index) => {
    const [tag, ...params] = part.trim().toLowerCase().split(";");
    const q = Number(params.find((p) => p.trim().startsWith("q="))?.split("=")[1] ?? "1");
    return { lang: tag.split("-")[0], q: Number.isFinite(q) ? q : 0, index };
  }).filter((r) => r.q > 0).sort((a, b) => b.q - a.q || a.index - b.index);
  const first = ranked.find((r) => r.lang === "ru" || r.lang === "uz");
  return first?.lang === "ru";
}

export const config = { matcher: ["/"] };
