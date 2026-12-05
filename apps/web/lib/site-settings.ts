// What the workshop's owner can change in the admin panel ("Site settings"). One set of rules for the form, the API and
// the website. Every field is optional: an empty field means "use the standard value from brand/brand.json".
export const SETTINGS_LOCALES = ["uz", "ru", "en", "ar"] as const;
export type SettingsLocale = (typeof SETTINGS_LOCALES)[number];

export type TextGroup = "hero" | "about" | "reasons" | "steps" | "contact" | "search";
export interface TextField { key: string; group: TextGroup; max: number; long?: boolean }
export const TEXT_FIELDS: readonly TextField[] = [
  { key: "heroLine1", group: "hero", max: 40 },
  { key: "heroLine2", group: "hero", max: 50 },
  { key: "aboutIntro", group: "about", max: 400, long: true },
  { key: "aboutText", group: "about", max: 400, long: true },
  ...[1, 2, 3].map((n): TextField => ({ key: `reason${n}`, group: "reasons", max: 140, long: true })),
  ...[1, 2, 3, 4].flatMap((n): TextField[] => [
    { key: `step${n}Title`, group: "steps", max: 60 },
    { key: `step${n}Text`, group: "steps", max: 200, long: true },
  ]),
  { key: "contactText", group: "contact", max: 200, long: true },
  { key: "location", group: "contact", max: 60 },
  { key: "siteTitle", group: "search", max: 60 },
  { key: "siteDescription", group: "search", max: 200, long: true },
];

/** Ready-made palettes, so an owner cannot make the site unreadable (tests/unit/site-settings.test.ts checks the contrast).
 * No palette chosen: the colours of brand.json. */
export const PALETTES = {
  forest: {
    site: { ivory: "#f1f4ef", sand: "#dfe6dc", stone: "#bcc7b9", ink: "#1f2a24", muted: "#4f5d55", walnut: "#2b4a3b", white: "#fafcf9", bronze: "#47705a", "bronze-light": "#a9cdb8", line: "#d3dcd0", night: "#1b2821" },
    home: { cream: "#e4e9e1", paper: "#eff3ed", ink: "#17201b", night: "#111a15", walnut: "#2b4a3b", "walnut-deep": "#12241b", brass: "#7fae92", "brass-hover": "#97c2a8", "brass-pale": "#b4d6c2", muted: "#4f5d55" },
  },
  navy: {
    site: { ivory: "#f2f4f7", sand: "#dfe4eb", stone: "#bac3cf", ink: "#1e2633", muted: "#505b6b", walnut: "#2c405e", white: "#fafbfd", bronze: "#4a678f", "bronze-light": "#aec4e2", line: "#d3dae4", night: "#1a2331" },
    home: { cream: "#e4e8ee", paper: "#eff2f6", ink: "#161c26", night: "#10151e", walnut: "#2c405e", "walnut-deep": "#131e2f", brass: "#8aa9d1", "brass-hover": "#a2bde0", "brass-pale": "#bdd1ec", muted: "#505b6b" },
  },
  graphite: {
    site: { ivory: "#f4f4f3", sand: "#e3e3e1", stone: "#c2c2bf", ink: "#262626", muted: "#595957", walnut: "#3d3d3b", white: "#fcfcfb", bronze: "#6b6861", "bronze-light": "#d2cdc1", line: "#d9d9d6", night: "#232322" },
    home: { cream: "#e8e8e6", paper: "#f2f2f0", ink: "#1a1a1a", night: "#141414", walnut: "#3d3d3b", "walnut-deep": "#1d1d1c", brass: "#b9b3a5", "brass-hover": "#cbc6ba", "brass-pale": "#dcd8ce", muted: "#595957" },
  },
  terracotta: {
    site: { ivory: "#f8f2ee", sand: "#ecdfd7", stone: "#d0bdb1", ink: "#2e2320", muted: "#655049", walnut: "#6b3424", white: "#fdfaf8", bronze: "#9a4f35", "bronze-light": "#ecb9a3", line: "#e2d3ca", night: "#2d1f1a" },
    home: { cream: "#efe4dc", paper: "#f7f0eb", ink: "#1f1714", night: "#19110e", walnut: "#6b3424", "walnut-deep": "#2c150d", brass: "#cf8565", "brass-hover": "#dd9b7e", "brass-pale": "#ebb79f", muted: "#655049" },
  },
  olive: {
    site: { ivory: "#f4f4ef", sand: "#e6e6dc", stone: "#c7c7b9", ink: "#282c1d", muted: "#5a5f4d", walnut: "#444f26", white: "#fcfcf9", bronze: "#5d693a", "bronze-light": "#c7d2a3", line: "#dcdcd0", night: "#262a19" },
    home: { cream: "#e9e9e1", paper: "#f3f3ed", ink: "#1e2116", night: "#181b10", walnut: "#444f26", "walnut-deep": "#21270f", brass: "#a6b578", "brass-hover": "#bac890", "brass-pale": "#d0dbaf", muted: "#5a5f4d" },
  },
  ocean: {
    site: { ivory: "#eff4f4", sand: "#dce5e5", stone: "#bac6c6", ink: "#1d2a2c", muted: "#4c5c60", walnut: "#254950", white: "#f9fcfc", bronze: "#3f6f78", "bronze-light": "#a2ccd4", line: "#d1dbdb", night: "#18272a" },
    home: { cream: "#e1e9e9", paper: "#edf3f3", ink: "#152022", night: "#0f1a1c", walnut: "#254950", "walnut-deep": "#0e2328", brass: "#76acb7", "brass-hover": "#8ec1cb", "brass-pale": "#add5dd", muted: "#4c5c60" },
  },
  burgundy: {
    site: { ivory: "#f4f1ef", sand: "#e5dfdc", stone: "#c6beba", ink: "#2d1c1f", muted: "#604b4f", walnut: "#52232b", white: "#fcfaf9", bronze: "#7a3d47", "bronze-light": "#d6a0a9", line: "#dbd4d1", night: "#2b181b" },
    home: { cream: "#e9e4e1", paper: "#f3efed", ink: "#221517", night: "#1c0f11", walnut: "#52232b", "walnut-deep": "#290e12", brass: "#ba737f", "brass-hover": "#cd8c97", "brass-pale": "#dfacb4", muted: "#604b4f" },
  },
  plum: {
    site: { ivory: "#f3f0f3", sand: "#e4dee4", stone: "#c4bcc4", ink: "#281e2b", muted: "#5a4e5e", walnut: "#44284d", white: "#fbf9fb", bronze: "#684374", "bronze-light": "#c6a5d1", line: "#dad2da", night: "#251a29" },
    home: { cream: "#e7e3e7", paper: "#f2eef2", ink: "#1e1621", night: "#18101b", walnut: "#44284d", "walnut-deep": "#201026", brass: "#a57ab3", "brass-hover": "#b993c6", "brass-pale": "#cfb1d9", muted: "#5a4e5e" },
  },
  amber: {
    site: { ivory: "#f4f2ef", sand: "#e6e3db", stone: "#c8c3b8", ink: "#2f261a", muted: "#635849", walnut: "#583f1d", white: "#fcfbf9", bronze: "#836235", "bronze-light": "#ddc199", line: "#ddd8cf", night: "#2e2315" },
    home: { cream: "#e9e6e1", paper: "#f3f1ed", ink: "#241d13", night: "#1e170d", walnut: "#583f1d", "walnut-deep": "#2c1e0a", brass: "#c39e6a", "brass-hover": "#d5b383", "brass-pale": "#e5caa5", muted: "#635849" },
  },
  charcoal: {
    site: { ivory: "#f2f2f1", sand: "#e2e1df", stone: "#c2c1be", ink: "#262523", muted: "#585754", walnut: "#3e3c37", white: "#fbfbfa", bronze: "#765d32", "bronze-light": "#d8c297", line: "#d8d7d4", night: "#232220" },
    home: { cream: "#e6e5e4", paper: "#f1f0ef", ink: "#1d1c1a", night: "#171614", walnut: "#3e3c37", "walnut-deep": "#1d1c19", brass: "#c1a35c", "brass-hover": "#d2b879", "brass-pale": "#e3cfa0", muted: "#585754" },
  },
  slate: {
    site: { ivory: "#f0f1f3", sand: "#dee1e3", stone: "#bdc0c4", ink: "#212528", muted: "#51575b", walnut: "#303c45", white: "#fafafb", bronze: "#4d5e6a", "bronze-light": "#aebdc8", line: "#d3d6d9", night: "#1d2226" },
    home: { cream: "#e3e5e7", paper: "#eef0f1", ink: "#181c1f", night: "#121619", walnut: "#303c45", "walnut-deep": "#151c21", brass: "#8699a7", "brass-hover": "#9dafbb", "brass-pale": "#b9c7d1", muted: "#51575b" },
  },
  cedar: {
    site: { ivory: "#f4f1ef", sand: "#e6e0dc", stone: "#c7bfb9", ink: "#2d201c", muted: "#61504b", walnut: "#532e22", white: "#fcfaf9", bronze: "#7c4b3b", "bronze-light": "#d8ac9e", line: "#dcd5d0", night: "#2c1c17" },
    home: { cream: "#e9e4e1", paper: "#f3efed", ink: "#231814", night: "#1d120e", walnut: "#532e22", "walnut-deep": "#29140d", brass: "#bc8471", "brass-hover": "#cf9b8a", "brass-pale": "#e0b8aa", muted: "#61504b" },
  },
} as const;
export type PaletteId = keyof typeof PALETTES;
export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[];

/** Font pairs (lib/fonts.ts). No choice: "classic". */
export const FONT_CHOICES = ["classic", "elegant", "modern", "warm", "strict"] as const;
export type FontChoice = (typeof FONT_CHOICES)[number];
/** The top of the home page: the self-playing 3D furniture show, or the workshop's own best photo. No choice: "3d". */
export const HERO_CHOICES = ["3d", "photo"] as const;
export type HeroChoice = (typeof HERO_CHOICES)[number];

export interface SiteSettings {
  logo?: string;
  foundedYear?: number;
  projectsDone?: number;
  palette?: PaletteId;
  font?: FontChoice;
  hero?: HeroChoice;
  contacts?: { phone?: string; telegram?: string; whatsapp?: string };
  texts?: Partial<Record<SettingsLocale, Record<string, string>>>;
}

/**
 * The Telegram user name from whatever the owner typed in the setting: "https://t.me/name", "t.me/name",
 * "http://telegram.me/name/", "@name" or just "name". Returns "" for anything that is not a plain user name,
 * so a mistyped value hides the link instead of producing a broken one.
 */
export function telegramUserName(value: string): string {
  const name = value.trim()
    .replace(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "");
  return /^[A-Za-z0-9_]{3,32}$/.test(name) ? name : "";
}
const PHONE = /^\+?\d[\d ()-]{7,20}$/;
const digitsOf = (value: string) => value.replace(/\D/g, "");
/** "https://wa.me/998…" from that address or from a phone number in international form; "" for anything else. */
export function whatsappUrl(value: string): string {
  const v = value.trim();
  const digits = /^(?:https?:\/\/)?wa\.me\/\+?\d+\/?$/i.test(v) || PHONE.test(v) ? digitsOf(v) : "";
  return digits.length >= 10 && digits.length <= 15 ? `https://wa.me/${digits}` : "";
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Checks and tidies what the form sent (or what is stored). On failure lists the wrong fields, e.g. "contacts.phone", "texts.ru.aboutText". */
export function parseSiteSettings(raw: unknown): { ok: true; value: SiteSettings } | { ok: false; fields: string[] } {
  if (!isRecord(raw)) return { ok: false, fields: ["settings"] };
  const bad: string[] = [];
  const value: SiteSettings = {};
  const known = (obj: Record<string, unknown>, keys: readonly string[], path: string) => {
    for (const k of Object.keys(obj)) if (!keys.includes(k)) bad.push(path + k);
  };
  /** A trimmed text on one line; "" when not filled in. */
  const text = (v: unknown, max: number, path: string): string => {
    if (v === undefined || v === null) return "";
    if (typeof v !== "string") { bad.push(path); return ""; }
    const s = v.replace(/\s+/g, " ").trim();
    if (s.length > max || /[\u0000-\u001f\u007f<>{}]/.test(s)) bad.push(path);
    return s;
  };
  const whole = (v: unknown, min: number, max: number, path: string): number | undefined => {
    if (v === undefined || v === null) return undefined;
    if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) { bad.push(path); return undefined; }
    return v;
  };

  known(raw, ["logo", "foundedYear", "projectsDone", "palette", "font", "hero", "contacts", "texts"], "");
  const logo = text(raw.logo, 20, "logo");
  if (logo) value.logo = logo;
  const year = whole(raw.foundedYear, 1800, new Date().getUTCFullYear(), "foundedYear");
  if (year !== undefined) value.foundedYear = year;
  const done = whole(raw.projectsDone, 1, 1_000_000, "projectsDone");
  if (done !== undefined) value.projectsDone = done;
  if (raw.palette !== undefined && raw.palette !== null && raw.palette !== "") {
    if (PALETTE_IDS.includes(raw.palette as PaletteId)) value.palette = raw.palette as PaletteId;
    else bad.push("palette");
  }
  if (raw.font !== undefined && raw.font !== null && raw.font !== "") {
    if (FONT_CHOICES.includes(raw.font as FontChoice)) value.font = raw.font as FontChoice;
    else bad.push("font");
  }
  if (raw.hero !== undefined && raw.hero !== null && raw.hero !== "") {
    if (HERO_CHOICES.includes(raw.hero as HeroChoice)) value.hero = raw.hero as HeroChoice;
    else bad.push("hero");
  }

  if (raw.contacts !== undefined) {
    if (!isRecord(raw.contacts)) bad.push("contacts");
    else {
      known(raw.contacts, ["phone", "telegram", "whatsapp"], "contacts.");
      const contacts: NonNullable<SiteSettings["contacts"]> = {};
      const phone = text(raw.contacts.phone, 30, "contacts.phone");
      if (phone) { if (PHONE.test(phone)) contacts.phone = phone; else bad.push("contacts.phone"); }
      const telegram = text(raw.contacts.telegram, 100, "contacts.telegram");
      if (telegram) { const name = telegramUserName(telegram); if (name) contacts.telegram = `https://t.me/${name}`; else bad.push("contacts.telegram"); }
      const whatsapp = text(raw.contacts.whatsapp, 100, "contacts.whatsapp");
      if (whatsapp) { const link = whatsappUrl(whatsapp); if (link) contacts.whatsapp = link; else bad.push("contacts.whatsapp"); }
      if (Object.keys(contacts).length) value.contacts = contacts;
    }
  }

  if (raw.texts !== undefined) {
    if (!isRecord(raw.texts)) bad.push("texts");
    else {
      known(raw.texts, SETTINGS_LOCALES, "texts.");
      const texts: NonNullable<SiteSettings["texts"]> = {};
      for (const l of SETTINGS_LOCALES) {
        const given = raw.texts[l];
        if (given === undefined) continue;
        if (!isRecord(given)) { bad.push(`texts.${l}`); continue; }
        known(given, TEXT_FIELDS.map((f) => f.key), `texts.${l}.`);
        const own: Record<string, string> = {};
        for (const f of TEXT_FIELDS) { const s = text(given[f.key], f.max, `texts.${l}.${f.key}`); if (s) own[f.key] = s; }
        if (Object.keys(own).length) texts[l] = own;
      }
      // Uzbek and Russian go together: otherwise one language would keep the old text and the two would contradict each other.
      for (const f of TEXT_FIELDS) {
        const uz = texts.uz?.[f.key], ru = texts.ru?.[f.key];
        if (uz && !ru) bad.push(`texts.ru.${f.key}`);
        if (ru && !uz) bad.push(`texts.uz.${f.key}`);
      }
      if (Object.keys(texts).length) value.texts = texts;
    }
  }
  return bad.length ? { ok: false, fields: [...new Set(bad)] } : { ok: true, value };
}
