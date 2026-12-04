// Checks brand/brand.json and puts brand/icon.svg where Next.js expects it. Runs by itself before `dev` and `build`;
// by hand: npm run brand:check. Messages are in Russian because the person filling in brand.json reads them.
import { copyFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["uz", "ru", "en", "ar"];
const COLORS = {
  site: ["ivory", "sand", "stone", "ink", "muted", "walnut", "white", "bronze", "bronze-light", "line", "night"],
  home: ["cream", "paper", "ink", "night", "walnut", "walnut-deep", "brass", "muted"],
};
const TEXTS = ["siteTitle", "siteDescription", "location", "heroLine1", "heroLine2", "aboutIntro", "aboutText", "yearsValue", "yearsLabel",
  "projectsValue", "projectsLabel", "worksTitle", "worksTitleEm", "contactTitle", "contactText", "projectsIntro", "footerLine"];
const PLACEHOLDERS = ["logo", "name", "year", "projects"];

export const readBrand = () => JSON.parse(readFileSync(join(web, "brand/brand.json"), "utf8"));

/** Every problem in the file as a readable line; an empty list means the file is correct. */
export function checkBrand(b) {
  const errors = [];
  const text = (value, path) => {
    if (typeof value !== "string" || !value.trim()) { errors.push(`${path}: поле пустое или отсутствует`); return; }
    for (const [, key] of value.matchAll(/\{([^}]*)\}/g)) {
      if (!PLACEHOLDERS.includes(key)) errors.push(`${path}: неизвестная вставка {${key}}, можно только {${PLACEHOLDERS.join("}, {")}}`);
    }
  };
  const contact = (key, pattern, example) => {
    const value = b.contacts?.[key];
    if (typeof value !== "string") errors.push(`contacts.${key}: поле отсутствует (если контакта нет, оставьте "")`);
    else if (value && !pattern.test(value)) errors.push(`contacts.${key}: неверный формат, пример: ${example}`);
  };

  if (!/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(b.id ?? "")) errors.push("id: только маленькие латинские буквы, цифры и дефис, например: artmebel");
  text(b.logo, "logo");
  for (const l of LOCALES) text(b.name?.[l], `name.${l}`);
  // null: not known yet, the site does not show the figure.
  if (b.foundedYear !== null && (!Number.isInteger(b.foundedYear) || b.foundedYear < 1800 || b.foundedYear > new Date().getFullYear())) errors.push("foundedYear: нужен год основания числом, например: 2010, или null, если не показывать");
  if (b.projectsDone !== null && (!Number.isInteger(b.projectsDone) || b.projectsDone < 1)) errors.push("projectsDone: нужно целое число, например: 300, или null, если не показывать");
  contact("phone", /^\+\d[\d ()-]{7,20}$/, "+998 90 000 00 00");
  contact("telegram", /^(?:(?:https?:\/\/)?t\.me\/|@)?[A-Za-z0-9_]{3,32}$/, "https://t.me/name");
  contact("whatsapp", /^https:\/\/wa\.me\/\d+$/, "https://wa.me/998900000000");
  if (typeof b.showBuiltInWorks !== "boolean") errors.push("showBuiltInWorks: должно быть true или false");
  text(b.site?.title, "site.title");
  text(b.site?.description, "site.description");
  for (const [group, names] of Object.entries(COLORS)) for (const name of names) {
    if (!/^#[0-9a-f]{6}$/i.test(b.colors?.[group]?.[name] ?? "")) errors.push(`colors.${group}.${name}: нужен цвет вида #a1b2c3`);
  }
  for (const l of LOCALES) {
    const t = b.texts?.[l];
    if (!t) { errors.push(`texts.${l}: нет текстов на этом языке`); continue; }
    for (const key of TEXTS) text(t[key], `texts.${l}.${key}`);
    if (!Array.isArray(t.reasons) || t.reasons.length !== 3) errors.push(`texts.${l}.reasons: нужно ровно 3 преимущества`);
    else t.reasons.forEach((r, i) => text(r, `texts.${l}.reasons[${i + 1}]`));
    if (!Array.isArray(t.steps) || t.steps.length !== 4) errors.push(`texts.${l}.steps: нужно ровно 4 этапа работы`);
    else t.steps.forEach((s, i) => { text(s?.title, `texts.${l}.steps[${i + 1}].title`); text(s?.text, `texts.${l}.steps[${i + 1}].text`); });
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let errors;
  try { errors = checkBrand(readBrand()); }
  catch (e) { errors = [`файл не читается (проверьте запятые и кавычки): ${e.message}`]; }
  if (errors.length) {
    console.error(`Ошибки в apps/web/brand/brand.json:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
    process.exit(1);
  }
  copyFileSync(join(web, "brand/icon.svg"), join(web, "app/icon.svg"));
  console.log("brand.json: всё в порядке");
}
