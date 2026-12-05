// "Site settings" of the admin panel: the rules, the API and what the website makes of them. All data is fictional.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../apps/api/src/index.ts";
import type { Deps } from "../../apps/api/src/index.ts";
import { brand, brandCss, brandTexts, withSettings } from "../../apps/web/lib/brand.ts";
import { getContactLinks, LOCALES, siteCopy } from "../../apps/web/lib/content.ts";
import { homeCopy } from "../../apps/web/components/home/texts.ts";
import { settingsTexts } from "../../apps/web/lib/admin/settings-texts.ts";
import { PALETTE_IDS, PALETTES, parseSiteSettings, TEXT_FIELDS, whatsappUrl } from "../../apps/web/lib/site-settings.ts";
import { ADMIN, fakeClock } from "../support/fixtures.ts";
import { memoryStore } from "../support/memory-store.ts";
import { freshDb } from "../support/sqlite-db.ts";

const DEV = { ENVIRONMENT: "development", AUTH_MODE: "dev", DEV_ADMIN_TOKEN: "fictional-test-admin-token", DEV_ADMIN_EMAIL: ADMIN };
const ACCESS = { ENVIRONMENT: "production", AUTH_MODE: "access", ACCESS_TEAM_DOMAIN: "team.example.test", ACCESS_AUD: "fictional-aud", ADMIN_EMAILS: ADMIN };
function setup(env: Deps["env"] = DEV) {
  const { db } = freshDb();
  const api = createApp({ db, originals: memoryStore("o"), publicStore: memoryStore("p"), clock: fakeClock(), newId: () => "id", env, jwks: async () => [], requireNoGps: true });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = { "x-dev-token": DEV.DEV_ADMIN_TOKEN }) => {
    const r = await api.fetch(new Request(`https://api.example.test${path}`, { method, headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as any };
  };
  return { db, call };
}
const SAMPLE = {
  logo: "ART MEBEL", foundedYear: 2015, projectsDone: 340, palette: "forest",
  contacts: { phone: "+998 00 000 00 00", telegram: "https://t.me/demo_name", whatsapp: "https://wa.me/998000000000" },
  texts: { uz: { heroLine1: "Salom" }, ru: { heroLine1: "Привет" } },
} as const;
const wrong = (raw: unknown) => { const r = parseSiteSettings(raw); return r.ok ? [] : r.fields; };

test("API: nothing saved yet, then save, read in public and replace", async () => {
  const { call, db } = setup();
  assert.deepEqual((await call("GET", "/api/public/site", undefined, {})).body, { settings: {}, workshop: { handle: "usta", name: "USTA" } });
  const put = await call("PUT", "/api/admin/site", { settings: SAMPLE });
  assert.equal(put.status, 200); assert.deepEqual(put.body.settings, SAMPLE);
  assert.deepEqual((await call("GET", "/api/public/site", undefined, {})).body.settings, SAMPLE);
  await call("PUT", "/api/admin/site", { settings: { logo: "B" } });
  assert.deepEqual((await call("GET", "/api/admin/site")).body.settings, { logo: "B" });
  const log = await db.all<{ action: string; details: string }>("SELECT action, details FROM audit_log");
  assert.deepEqual(log.map((l) => l.action), ["site.settings_update", "site.settings_update"]);
  assert.doesNotMatch(JSON.stringify(log), /998|demo_name/, "contacts must not be copied into the audit log");
});
test("API: only a logged-in admin can save; another website cannot", async () => {
  const dev = setup();
  assert.equal((await dev.call("PUT", "/api/admin/site", { settings: SAMPLE }, {})).status, 401);
  assert.equal((await dev.call("GET", "/api/admin/site", undefined, {})).status, 401);
  assert.equal((await setup(ACCESS).call("PUT", "/api/admin/site", { settings: SAMPLE }, { origin: "https://evil.example.test" })).status, 403);
  assert.deepEqual((await dev.call("GET", "/api/public/site", undefined, {})).body.settings, {});
});
test("API: wrong values are refused with the field names and nothing is saved", async () => {
  const { call } = setup();
  const r = await call("PUT", "/api/admin/site", { settings: { contacts: { phone: "abc" }, palette: "pink" } });
  assert.equal(r.status, 422); assert.deepEqual(r.body.fields.sort(), ["contacts.phone", "palette"]); assert.ok(r.body.message);
  assert.equal((await call("PUT", "/api/admin/site", { settings: {}, extra: 1 })).status, 400);
  assert.deepEqual((await call("GET", "/api/public/site")).body.settings, {});
});
test("API: a damaged stored value does not break the website", async () => {
  const { call, db } = setup();
  for (const value of ["{", "[]", '{"palette":"pink"}']) {
    await db.run("UPDATE workshops SET settings = ? WHERE id = 1", [value]);
    assert.deepEqual((await call("GET", "/api/public/site")).body, { settings: {}, workshop: { handle: "usta", name: "USTA" } }, value);
  }
});

test("rules: formats, lengths and unknown fields", () => {
  assert.deepEqual(wrong({ logo: "x".repeat(21) }), ["logo"]);
  assert.deepEqual(wrong({ logo: "<b>" }), ["logo"]);
  assert.deepEqual(wrong({ foundedYear: "2015", projectsDone: 0 }), ["foundedYear", "projectsDone"]);
  assert.deepEqual(wrong({ contacts: { telegram: "t.me/+998", whatsapp: "90" } }), ["contacts.telegram", "contacts.whatsapp"]);
  assert.deepEqual(wrong({ id: "other", texts: { uz: { unknown: "a" }, de: {} } }).sort(), ["id", "texts.de", "texts.uz.unknown"]);
  for (const raw of [null, [], "a"]) assert.deepEqual(wrong(raw), ["settings"]);
});
test("rules: empty fields disappear, contacts are tidied up", () => {
  const r = parseSiteSettings({ logo: "  ", palette: "", contacts: { phone: "", telegram: "@demo_name", whatsapp: "+998 00 000-00-00" }, texts: { uz: { heroLine1: " " }, en: {} } });
  assert.deepEqual(r, { ok: true, value: { contacts: { telegram: "https://t.me/demo_name", whatsapp: "https://wa.me/998000000000" } } });
  assert.equal(whatsappUrl("javascript:alert(1)"), "");
});
test("rules: Uzbek and Russian are filled in together; English and Arabic are optional", () => {
  assert.deepEqual(wrong({ texts: { uz: { aboutText: "a" } } }), ["texts.ru.aboutText"]);
  assert.deepEqual(wrong({ texts: { ru: { aboutText: "a" } } }), ["texts.uz.aboutText"]);
  assert.deepEqual(wrong({ texts: { en: { aboutText: "a" } } }), []);
});

test("website: no settings means exactly the standard brand", () => assert.deepEqual(withSettings(brand, {}), brand));
test("website: every text field of the form reaches the pages", () => {
  const own = Object.fromEntries(TEXT_FIELDS.map((f) => [f.key, `@${f.key}@`]));
  const b = withSettings(brand, { texts: { ru: own, uz: own } });
  const shown = JSON.stringify([siteCopy("ru", b), homeCopy("ru", b)]);
  for (const f of TEXT_FIELDS) assert.ok(shown.includes(`@${f.key}@`), f.key);
  assert.deepEqual(brandTexts("en", b), brandTexts("en", brand));
});
test("website: name, figures, contacts and colours", () => {
  const b = withSettings(brand, SAMPLE);
  assert.deepEqual([b.logo, b.name.ru, b.name.ar], ["ART MEBEL", "ART MEBEL", "ART MEBEL"]);
  assert.deepEqual(homeCopy("ru", b).stats.map((s) => s.n), ["с 2015", "340+"]);
  assert.equal(getContactLinks(b.contacts).whatsapp, SAMPLE.contacts.whatsapp);
  assert.ok(brandCss(b.colors).includes(`--night:${PALETTES.forest.home.night};`));
  assert.deepEqual(homeCopy("ru", { ...b, foundedYear: null, projectsDone: null }).stats, [], "unknown figures are not shown");
});

test("palettes: complete, and the text stays readable (WCAG AA contrast)", () => {
  const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const id of PALETTE_IDS) {
    const { site, home } = PALETTES[id];
    for (const k of Object.keys(brand.colors.site)) assert.ok(k in site, `${id}.site.${k}`);
    for (const k of Object.keys(brand.colors.home)) assert.ok(k in home, `${id}.home.${k}`);
    const pairs: [string, string, string][] = [
      ["ink/ivory", site.ink, site.ivory], ["muted/ivory", site.muted, site.ivory], ["muted/sand", site.muted, site.sand], ["walnut/ivory", site.walnut, site.ivory], ["bronze/ivory", site.bronze, site.ivory], ["white/ink", site.white, site.ink],
      ["home ink/cream", home.ink, home.cream], ["home muted/cream", home.muted, home.cream], ["button", home.night, home.brass], ["button hover", home.night, home["brass-hover"]],
      ["light/night", "#efe9df", home.night], ["light/contact", "#efe9df", home["walnut-deep"]], ["accent/contact", home["brass-pale"], home["walnut-deep"]],
    ];
    for (const [what, a, b] of pairs) assert.ok(ratio(a, b) >= 4.5, `${id}: ${what} ${ratio(a, b).toFixed(2)}`);
  }
});
test("the form has a label for every field and palette in both languages", () => {
  for (const l of ["uz", "ru"] as const) {
    for (const f of TEXT_FIELDS) assert.ok(settingsTexts[l].fields[f.key], `${l}: ${f.key}`);
    for (const id of PALETTE_IDS) assert.ok(settingsTexts[l].palettes[id], `${l}: ${id}`);
    for (const x of LOCALES) assert.ok(settingsTexts[l].languages[x]);
  }
});
test("the standard texts fit the form's length limits", () => {
  for (const l of LOCALES) {
    const t = brandTexts(l);
    const flat: Record<string, string> = { ...(t as unknown as Record<string, string>) };
    t.reasons.forEach((r, i) => { flat[`reason${i + 1}`] = r; });
    t.steps.forEach((s, i) => { flat[`step${i + 1}Title`] = s.title; flat[`step${i + 1}Text`] = s.text; });
    for (const f of TEXT_FIELDS) assert.ok(flat[f.key].length <= f.max, `${l}.${f.key}: ${flat[f.key].length} > ${f.max}`);
  }
});
