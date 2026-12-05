// Everything that belongs to one particular workshop. The standard values come from brand/brand.json (and brand/icon.svg);
// the owner's own values from "Site settings" in the admin panel are put on top of them (withSettings).
// For another workshop nothing in the code changes: see docs/NEW-CLIENT.md.
import data from "../brand/brand.json" with { type: "json" };
import { PALETTES, type FontChoice, type HeroChoice, type SiteSettings } from "./site-settings.ts";

export type BrandLocale = keyof typeof data.texts;
export interface BrandTexts {
  siteTitle: string; siteDescription: string; location: string; heroLine1: string; heroLine2: string;
  aboutIntro: string; aboutText: string; yearsValue: string; yearsLabel: string; projectsValue: string; projectsLabel: string;
  reasons: string[]; worksTitle: string; worksTitleEm: string; steps: { title: string; text: string }[];
  contactTitle: string; contactText: string; projectsIntro: string; footerLine: string;
}
export interface Brand {
  id: string; logo: string; name: Record<BrandLocale, string>;
  /** null: not known, the figure is not shown. */
  foundedYear: number | null;
  projectsDone: number | null;
  contacts: { phone: string; telegram: string; whatsapp: string };
  showBuiltInWorks: boolean;
  site: { title: string; description: string };
  colors: { site: Record<string, string>; home: Record<string, string> };
  texts: Record<BrandLocale, BrandTexts>;
  /** Font pair (lib/fonts.ts); none: "classic". */
  font?: FontChoice;
  /** Top of the home page: the 3D show or the workshop's best photo; none: "3d". */
  hero?: HeroChoice;
}

/** The standard values. Pages show getBrand() from lib/site-brand.ts, which also has the owner's settings. */
export const brand: Brand = data;

/** The owner's settings on top of the standard values. */
export function withSettings(base: Brand, s: SiteSettings): Brand {
  const locales = Object.keys(base.texts) as BrandLocale[];
  const texts = Object.fromEntries(locales.map((l) => {
    const t = base.texts[l], own = s.texts?.[l] ?? {};
    const pick = (key: string, standard: string) => own[key] || standard;
    return [l, {
      ...t,
      siteTitle: pick("siteTitle", t.siteTitle), siteDescription: pick("siteDescription", t.siteDescription), location: pick("location", t.location),
      heroLine1: pick("heroLine1", t.heroLine1), heroLine2: pick("heroLine2", t.heroLine2),
      aboutIntro: pick("aboutIntro", t.aboutIntro), aboutText: pick("aboutText", t.aboutText), contactText: pick("contactText", t.contactText),
      reasons: t.reasons.map((r, i) => pick(`reason${i + 1}`, r)),
      steps: t.steps.map((step, i) => ({ title: pick(`step${i + 1}Title`, step.title), text: pick(`step${i + 1}Text`, step.text) })),
    }];
  })) as Record<BrandLocale, BrandTexts>;
  const renamed = s.logo && s.logo !== base.logo;
  return {
    ...base,
    logo: s.logo || base.logo,
    name: renamed ? (Object.fromEntries(locales.map((l) => [l, s.logo])) as Record<BrandLocale, string>) : base.name,
    foundedYear: s.foundedYear ?? base.foundedYear,
    projectsDone: s.projectsDone ?? base.projectsDone,
    contacts: {
      phone: s.contacts?.phone || base.contacts.phone,
      telegram: s.contacts?.telegram || base.contacts.telegram,
      whatsapp: s.contacts?.whatsapp || base.contacts.whatsapp,
    },
    colors: s.palette ? PALETTES[s.palette] : base.colors,
    // Added only when chosen, so empty settings leave the brand exactly as it was.
    ...((s.font ?? base.font) ? { font: s.font ?? base.font } : {}),
    ...((s.hero ?? base.hero) ? { hero: s.hero ?? base.hero } : {}),
    texts,
  };
}

/** Puts the workshop's facts into a text: {logo}, {name}, {year}, {projects}. */
export function fillBrand(text: string, locale: BrandLocale, b: Brand = brand): string {
  const values: Record<string, string> = {
    logo: b.logo,
    name: b.name[locale],
    year: String(b.foundedYear ?? ""),
    projects: String(b.projectsDone ?? ""),
  };
  return text.replace(/\{(logo|name|year|projects)\}/g, (_, key: string) => values[key]);
}

/** The workshop's own texts in one language, with the facts filled in. */
export function brandTexts(locale: BrandLocale, b: Brand = brand): BrandTexts {
  const fill = <T,>(value: T): T => {
    if (typeof value === "string") return fillBrand(value, locale, b) as T;
    if (Array.isArray(value)) return value.map(fill) as T;
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v)])) as T;
    return value;
  };
  return fill(b.texts[locale]);
}

/** CSS variables for the palette: "--ink: #292720" and "--ink-rgb: 41,39,32" (the second one for half-transparent shades). */
export function brandCss(colors: Brand["colors"] = brand.colors): string {
  const vars = (group: Record<string, string>) => Object.entries(group).map(([name, hex]) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
    return `--${name}:${hex};--${name}-rgb:${rgb}`;
  }).join(";");
  return `:root{${vars(colors.site)}}.px{${vars(colors.home)}}`;
}
