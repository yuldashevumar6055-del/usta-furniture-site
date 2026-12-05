// Font pairs a workshop can choose in "Site settings". The font files are part of the site (npm packages @fontsource/*),
// so building the site never needs Google Fonts, and visitors' browsers download only the letters a page uses.
// The CSS for the files is imported in components/fonts/*.ts; this file only says which family is used where.
import type { CSSProperties } from "react";

export const FONT_IDS = ["classic", "elegant", "modern", "warm", "strict"] as const;
export type FontId = (typeof FONT_IDS)[number];

interface FontPair {
  /** Headings (the big serif on the home page). */
  display: string;
  /** Running text, buttons, menus. */
  body: string;
  /** Catalog and work pages: null keeps the site's standard system fonts (as USTA has always had). */
  catalog: { serif: string; sans: string } | null;
}
export const FONTS: Record<FontId, FontPair> = {
  classic: { display: "Cormorant Garamond", body: "Manrope", catalog: null },
  elegant: { display: "Playfair Display", body: "Inter", catalog: { serif: "Playfair Display", sans: "Inter" } },
  modern: { display: "Montserrat", body: "Inter", catalog: { serif: "Montserrat", sans: "Inter" } },
  warm: { display: "Lora", body: "Nunito", catalog: { serif: "Lora", sans: "Nunito" } },
  strict: { display: "PT Serif", body: "PT Sans", catalog: { serif: "PT Serif", sans: "PT Sans" } },
};
const MONO = "JetBrains Mono";

/** CSS variables for a font pair, put on the page's outer element (home.css and globals.css read them). */
export function fontVars(id: FontId = "classic"): CSSProperties {
  const f = FONTS[id];
  const vars: Record<string, string> = {
    "--px-display": `"${f.display}"`,
    "--px-body": `"${f.body}"`,
    "--px-mono": `"${MONO}"`,
  };
  if (f.catalog) {
    vars["--serif"] = `"${f.catalog.serif}", Georgia, serif`;
    vars["--sans"] = `"${f.catalog.sans}", "Helvetica Neue", Arial, sans-serif`;
  }
  return vars as CSSProperties;
}
/** Arabic letters are not in the Latin/Cyrillic fonts: these two are used for them (only downloaded for Arabic text). */
export const arabicFontVars = { "--ar-sans": '"IBM Plex Sans Arabic"', "--ar-serif": '"Noto Naskh Arabic"' } as CSSProperties;
