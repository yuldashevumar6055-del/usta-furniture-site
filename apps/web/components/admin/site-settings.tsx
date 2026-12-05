"use client";

// "Site settings": the owner changes the workshop's name, contacts, colours and texts here, without any files or code.
// The rules (lengths, formats) are in lib/site-settings.ts and are the same on the server.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, api } from "@/lib/admin/api";
import { settingsTexts } from "@/lib/admin/settings-texts";
import { adminTexts, type AdminLang } from "@/lib/admin/texts";
import template from "@/brand/template.json";
import { brand as mainBrand, brandTexts, withSettings, type Brand, type BrandLocale } from "@/lib/brand";
import { FONTS } from "@/lib/fonts";
import { FONT_CHOICES, HERO_CHOICES, PALETTES, PALETTE_IDS, parseSiteSettings, SETTINGS_LOCALES, TEXT_FIELDS, type FontChoice, type HeroChoice, type PaletteId, type SettingsLocale, type SiteSettings, type TextGroup } from "@/lib/site-settings";

interface Form {
  logo: string; foundedYear: string; projectsDone: string; palette: PaletteId | ""; font: FontChoice | ""; hero: HeroChoice | "";
  contacts: { phone: string; telegram: string; whatsapp: string };
  texts: Record<SettingsLocale, Record<string, string>>;
}
const toForm = (s: SiteSettings): Form => ({
  logo: s.logo ?? "", foundedYear: s.foundedYear ? String(s.foundedYear) : "", projectsDone: s.projectsDone ? String(s.projectsDone) : "", palette: s.palette ?? "",
  font: s.font ?? "", hero: s.hero ?? "",
  contacts: { phone: s.contacts?.phone ?? "", telegram: s.contacts?.telegram ?? "", whatsapp: s.contacts?.whatsapp ?? "" },
  texts: Object.fromEntries(SETTINGS_LOCALES.map((l) => [l, { ...s.texts?.[l] }])) as Form["texts"],
});
/** "" -> not filled in; anything that is not a number is sent as typed, so the check reports the field. */
const numberOf = (v: string): unknown => (v.trim() === "" ? undefined : /^\d+$/.test(v.trim()) ? Number(v.trim()) : v);
const toSettings = (f: Form): unknown => ({ ...f, foundedYear: numberOf(f.foundedYear), projectsDone: numberOf(f.projectsDone) });

const GROUPS: TextGroup[] = ["hero", "about", "reasons", "steps", "contact", "search"];

/** What a field shows when left empty: the main site's brand.json, or for a workshop profile the neutral template with its name. */
function standardBrand(main: boolean, name: string): Brand {
  if (main) return mainBrand;
  const base = template as Brand;
  return { ...base, logo: name, name: Object.fromEntries(Object.keys(base.name).map((l) => [l, name])) as Record<BrandLocale, string> };
}

export function SiteSettingsView({ lang, main, name, onBack, onUnsaved, onSaved }: { lang: AdminLang; main: boolean; name: string; onBack: () => void; onUnsaved: (unsaved: boolean) => void; onSaved: (s: SiteSettings) => void }) {
  const t = settingsTexts[lang], common = adminTexts[lang];
  const brand = useMemo(() => standardBrand(main, name), [main, name]);
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState("");
  const [textLang, setTextLang] = useState<SettingsLocale>(lang);
  const [wrong, setWrong] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setMessage(null);
    api<{ settings: SiteSettings }>("uz", "GET", "/api/admin/site")
      .then((r) => { if (current) { const f = toForm(r.settings); setForm(f); setSaved(JSON.stringify(f)); } })
      .catch(() => { if (current) setMessage({ ok: false, text: "" }); });
    return () => { current = false; };
  }, [attempt]);

  const dirty = form !== null && JSON.stringify(form) !== saved;
  useEffect(() => {
    if (!dirty) return;
    onUnsaved(true);
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => { onUnsaved(false); window.removeEventListener("beforeunload", warn); };
  }, [dirty, onUnsaved]);

  // "Save" is at the bottom of a long page: go to the first field with a mistake.
  useEffect(() => {
    if (wrong.length) document.querySelector<HTMLElement>(".adm-settings [aria-invalid=true]")?.focus();
  }, [wrong]);

  // The standard texts shown in grey, already with the name and figures typed above.
  const standard = useMemo(() => {
    const year = Number(form?.foundedYear) || undefined, done = Number(form?.projectsDone) || undefined;
    const b = withSettings(brand, { logo: form?.logo.trim() || undefined, foundedYear: year, projectsDone: done });
    const x = brandTexts(textLang, b);
    const flat: Record<string, string> = { heroLine1: x.heroLine1, heroLine2: x.heroLine2, aboutIntro: x.aboutIntro, aboutText: x.aboutText, contactText: x.contactText, location: x.location, siteTitle: x.siteTitle, siteDescription: x.siteDescription };
    x.reasons.forEach((r, i) => { flat[`reason${i + 1}`] = r; });
    x.steps.forEach((s, i) => { flat[`step${i + 1}Title`] = s.title; flat[`step${i + 1}Text`] = s.text; });
    return flat;
  }, [form?.logo, form?.foundedYear, form?.projectsDone, textLang, brand]);

  if (!form) {
    return (
      <section>
        <button type="button" className="adm-link" onClick={onBack}>{common.back}</button>
        {message
          ? <div className="adm-note"><p>{common.serverDown}</p><button type="button" className="adm-btn" onClick={() => setAttempt(attempt + 1)}>{common.retry}</button></div>
          : <p className="adm-muted">{common.loading}</p>}
      </section>
    );
  }

  // From the latest state: autofill can change several fields at once.
  const change = (patch: (f: Form) => Partial<Form>) => { setForm((f) => f && { ...f, ...patch(f) }); setMessage(null); };
  const showWrong = (fields: string[]) => {
    setWrong(fields);
    setMessage({ ok: false, text: t.check });
    // Open the language that has the mistake, otherwise the red field would stay hidden.
    const languages = fields.map((f) => f.match(/^texts\.(\w+)\./)?.[1] as SettingsLocale | undefined).filter((l) => l !== undefined);
    if (languages.length && !languages.includes(textLang)) setTextLang(languages[0]);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const parsed = parseSiteSettings(toSettings(form));
    if (!parsed.ok) { showWrong(parsed.fields); return; }
    setBusy(true); setWrong([]); setMessage(null);
    try {
      const r = await api<{ settings: SiteSettings }>(lang, "PUT", "/api/admin/site", { settings: parsed.value });
      const f = toForm(r.settings);
      setForm(f); setSaved(JSON.stringify(f));
      setMessage({ ok: true, text: t.saved });
      onSaved(r.settings);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError && err.message ? err.message : common.serverDown });
    } finally { setBusy(false); }
  };

  const field = (path: string, label: string, control: (props: { "aria-invalid": boolean }) => ReactNode, hint?: string) => {
    const bad = wrong.includes(path);
    return (
      <label key={path} className={bad ? "is-wrong" : undefined}>{label}
        {control({ "aria-invalid": bad })}
        {bad ? <small className="adm-error">{path.startsWith("texts.") && !form.texts[textLang][path.split(".")[2]]?.trim() ? t.bothLanguages : t.wrong}</small> : hint && <small>{hint}</small>}
      </label>
    );
  };
  const contact = (key: keyof Form["contacts"], label: string, placeholder: string, hint?: string) => field(`contacts.${key}`, label, (p) => (
    <input {...p} type={key === "telegram" ? "text" : "tel"} autoCapitalize="off" autoCorrect="off" maxLength={100} value={form.contacts[key]} placeholder={placeholder}
      onChange={(e) => { const v = e.target.value; change((f) => ({ contacts: { ...f.contacts, [key]: v } })); }} />
  ), hint);
  const swatch = (id: PaletteId | "", label: string) => {
    const c = id ? PALETTES[id] : brand.colors;
    return (
      <button key={id} type="button" className={`adm-palette${form.palette === id ? " is-active" : ""}`} aria-pressed={form.palette === id} onClick={() => change(() => ({ palette: id }))}>
        <span aria-hidden="true">{[c.home.night, c.home.brass, c.home.cream].map((hex) => <i key={hex} style={{ background: hex }} />)}</span>{label}
      </button>
    );
  };

  return (
    <form className="adm-settings" onSubmit={(e) => void save(e)} noValidate>
      <button type="button" className="adm-link" onClick={onBack}>{common.back}</button>
      <h1 className="adm-h1">{t.title}</h1>
      <p className="adm-muted">{t.hint}</p>

      <section className="adm-card">
        <h2>{t.main}</h2>
        <div className="adm-fieldset">
          {field("logo", t.logo, (p) => <input {...p} maxLength={20} value={form.logo} placeholder={brand.logo} onChange={(e) => { const v = e.target.value; change(() => ({ logo: v })); }} />, t.logoHint)}
          {field("foundedYear", t.year, (p) => <input {...p} inputMode="numeric" maxLength={4} value={form.foundedYear} placeholder={String(brand.foundedYear ?? "")} onChange={(e) => { const v = e.target.value; change(() => ({ foundedYear: v })); }} />)}
          {field("projectsDone", t.projects, (p) => <input {...p} inputMode="numeric" maxLength={7} value={form.projectsDone} placeholder={String(brand.projectsDone ?? "")} onChange={(e) => { const v = e.target.value; change(() => ({ projectsDone: v })); }} />)}
        </div>
      </section>

      <section className="adm-card">
        <h2>{t.contacts}</h2>
        <p className="adm-muted">{t.contactsHint}</p>
        <div className="adm-fieldset">
          {contact("phone", t.phone, "+998 90 000 00 00")}
          {contact("telegram", t.telegram, "@username")}
          {contact("whatsapp", t.whatsapp, "+998 90 000 00 00", t.whatsappHint)}
        </div>
      </section>

      <section className="adm-card">
        <h2>{t.colors}</h2>
        <div className="adm-cats">{swatch("", t.standard)}{PALETTE_IDS.map((id) => swatch(id, t.palettes[id]))}</div>
      </section>

      <section className="adm-card">
        <h2>{t.font}</h2>
        <div className="adm-cats">
          {FONT_CHOICES.map((id) => {
            const active = (form.font || "classic") === id;
            return (
              <button key={id} type="button" className={`adm-cat${active ? " is-active" : ""}`} aria-pressed={active} onClick={() => change(() => ({ font: id === "classic" ? "" : id }))}
                style={{ fontFamily: `"${FONTS[id].display}", Georgia, serif` }}>{t.fonts[id]}</button>
            );
          })}
        </div>
      </section>

      <section className="adm-card">
        <h2>{t.hero}</h2>
        <div className="adm-cats">
          {HERO_CHOICES.map((id) => {
            const active = (form.hero || "3d") === id;
            return <button key={id} type="button" className={`adm-cat${active ? " is-active" : ""}`} aria-pressed={active} onClick={() => change(() => ({ hero: id === "3d" ? "" : id }))}>{t.heroes[id]}</button>;
          })}
        </div>
        <p className="adm-muted">{t.heroHint}</p>
      </section>

      <section className="adm-card">
        <h2>{t.texts}</h2>
        <p className="adm-muted">{t.textsHint}</p>
        <div className="adm-cats" role="group" aria-label={t.texts}>
          {SETTINGS_LOCALES.map((l) => <button key={l} type="button" className={`adm-cat${textLang === l ? " is-active" : ""}`} aria-pressed={textLang === l} onClick={() => setTextLang(l)}>{t.languages[l]}</button>)}
        </div>
        {(textLang === "en" || textLang === "ar") && <p className="adm-muted">{t.optional}</p>}
        {GROUPS.map((group) => (
          <fieldset className="adm-fieldset" key={group}>
            <legend>{t.groups[group]}</legend>
            {TEXT_FIELDS.filter((f) => f.group === group).map((f) => field(`texts.${textLang}.${f.key}`, t.fields[f.key], (p) => {
              const props = {
                ...p, lang: textLang, dir: textLang === "ar" ? "rtl" : "ltr", maxLength: f.max, value: form.texts[textLang][f.key] ?? "", placeholder: standard[f.key],
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                  const v = e.target.value;
                  change((prev) => ({ texts: { ...prev.texts, [textLang]: { ...prev.texts[textLang], [f.key]: v } } }));
                },
              };
              return f.long ? <textarea {...props} rows={Math.max(2, Math.ceil((props.value || props.placeholder || "").length / 36))} /> : <input {...props} />;
            }))}
          </fieldset>
        ))}
      </section>

      {message && <div className={`adm-message ${message.ok ? "is-ok" : "is-error"}`} role={message.ok ? "status" : "alert"}><p>{message.text}</p></div>}
      <button type="submit" className="adm-btn adm-btn-primary adm-btn-wide" disabled={busy || !dirty}>{busy ? common.saving : common.save}</button>
    </form>
  );
}
