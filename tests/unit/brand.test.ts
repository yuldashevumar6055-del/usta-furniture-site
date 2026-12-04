// Everything that belongs to one workshop lives in apps/web/brand. These tests keep it that way. Sample data is fictional.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkBrand, readBrand } from "../../apps/web/scripts/brand.mjs";
import { brand, brandCss, brandTexts, type Brand } from "../../apps/web/lib/brand.ts";
import { LOCALES, siteCopy } from "../../apps/web/lib/content.ts";
import { homeCopy } from "../../apps/web/components/home/texts.ts";

const ROOT = join(import.meta.dirname, "../..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const walk = (d: string): string[] => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (["node_modules", ".next"].includes(e.name) ? [] : walk(`${d}/${e.name}`)) : [`${d}/${e.name}`]);

test("brand.json is complete and correct", () => assert.deepEqual(checkBrand(readBrand()), []));

test("the starter for a new client is correct and repeats none of USTA's promises", () => {
  const starter = JSON.parse(read("apps/web/brand/template.json")) as Brand;
  assert.deepEqual(checkBrand(starter), []);
  assert.equal(starter.showBuiltInWorks, false);
  assert.deepEqual([starter.foundedYear, starter.projectsDone, ...Object.values(starter.contacts)], [null, null, "", "", ""]);
  assert.doesNotMatch(JSON.stringify(starter), /\busta\b|أوستا|1999|2000|premium|премиаль|راق/i);
});

test("the site icon is the one from the brand folder (npm run brand:check copies it)", () =>
  assert.equal(read("apps/web/app/icon.svg"), read("apps/web/brand/icon.svg")));

test("mistakes in brand.json are reported by field name", () => {
  const broken = (change: (b: any) => void) => { const b = readBrand(); change(b); return checkBrand(b).join("\n"); };
  assert.match(broken((b) => { b.texts.ar.heroLine1 = " "; }), /texts\.ar\.heroLine1/);
  assert.match(broken((b) => { delete b.texts.en; }), /texts\.en/);
  assert.match(broken((b) => { b.texts.ru.steps.pop(); }), /texts\.ru\.steps/);
  assert.match(broken((b) => { b.texts.ru.aboutText = "{город}"; }), /texts\.ru\.aboutText.*\{город\}/);
  assert.match(broken((b) => { b.colors.home.brass = "red"; }), /colors\.home\.brass/);
  assert.match(broken((b) => { b.id = "Art Mebel"; }), /^id:/m);
  assert.match(broken((b) => { b.contacts.whatsapp = "+998000000000"; }), /contacts\.whatsapp/);
  assert.match(broken((b) => { b.foundedYear = "1999"; }), /foundedYear/);
  assert.equal(broken((b) => { b.contacts = { phone: "+998 00 000 00 00", telegram: "@demo_name", whatsapp: "https://wa.me/998000000000" }; }), "");
});

test("facts are filled in and no {placeholder} reaches the page", () => {
  for (const l of LOCALES) {
    assert.doesNotMatch(JSON.stringify([brandTexts(l), siteCopy(l, brand), homeCopy(l, brand)]), /\{(logo|name|year|projects)\}/, l);
    const figures = homeCopy(l, brand).stats.map((s) => s.n).join(" ");
    for (const n of [brand.foundedYear, brand.projectsDone]) if (n !== null) assert.ok(figures.includes(String(n)), l);
  }
});

test("the palette becomes CSS variables, also as channels for half-transparent shades", () => {
  assert.ok(brandCss().includes(`--ink:${brand.colors.site.ink};`));
  assert.match(brandCss(), /:root\{.*--ivory-rgb:\d+,\d+,\d+.*\}\.px\{.*--night-rgb:\d+,\d+,\d+.*\}/);
});

test("the name USTA is not written in the code: it comes from brand.json", () => {
  const files = [...walk("apps"), ...walk("packages"), "scripts/build-admin.mjs", "scripts/cloudflare-config.mjs"].filter((f) => /\.(tsx?|mjs|css)$/.test(f));
  assert.ok(files.length > 40, `expected many files, found ${files.length}`);
  // Invisible technical names: renaming them would log people out or forget their language.
  const technical = /usta_(admin_lang|admin_dev_token|admin|locale)\b|usta-admin-session/g;
  const found = files.flatMap((f) => read(f)
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "").replace(technical, "")
    .split("\n").filter((line) => /\busta\b|أوستا/i.test(line)).map((line) => `${f}: ${line.trim().slice(0, 120)}`));
  assert.deepEqual(found, []);
});
