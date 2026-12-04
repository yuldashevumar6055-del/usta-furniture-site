// Everything that belongs to one particular workshop comes from brand/brand.json (and brand/icon.svg).
// To make the site for another workshop, edit those files, not the code: see docs/NEW-CLIENT.md.
import data from "../brand/brand.json" with { type: "json" };

export const brand = data;
export type BrandLocale = keyof typeof data.texts;

/** Puts the workshop's facts into a text: {logo}, {name}, {year}, {projects}. */
export function fillBrand(text: string, locale: BrandLocale): string {
  const values: Record<string, string> = {
    logo: data.logo,
    name: data.name[locale],
    year: String(data.foundedYear),
    projects: String(data.projectsDone),
  };
  return text.replace(/\{(logo|name|year|projects)\}/g, (_, key: string) => values[key]);
}

type BrandTexts = (typeof data.texts)[BrandLocale];
/** The workshop's own texts in one language, with the facts filled in. */
export function brandTexts(locale: BrandLocale): BrandTexts {
  const fill = <T,>(value: T): T => {
    if (typeof value === "string") return fillBrand(value, locale) as T;
    if (Array.isArray(value)) return value.map(fill) as T;
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v)])) as T;
    return value;
  };
  return fill(data.texts[locale]);
}

/** CSS variables for the palette: "--ink: #292720" and "--ink-rgb: 41,39,32" (the second one for half-transparent shades). */
export function brandCss(): string {
  const vars = (colors: Record<string, string>) => Object.entries(colors).map(([name, hex]) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
    return `--${name}:${hex};--${name}-rgb:${rgb}`;
  }).join(";");
  return `:root{${vars(data.colors.site)}}.px{${vars(data.colors.home)}}`;
}
