"use client";

// Platform screens of the admin panel: a workshop logs in or opens its own page, manages its categories and password;
// the developer sees every workshop, blocks one, gives a new password, or works in its panel to help.
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, type Category, type Inquiry, type WorkshopRow } from "@/lib/admin/api";
import { platformTexts } from "@/lib/admin/platform-texts";
import { slugFromTitle } from "@/lib/admin/slug";
import { adminTexts, type AdminLang } from "@/lib/admin/texts";

const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? [e.message, ...e.reasons].filter((x, i, all) => x && all.indexOf(x) === i).join(" ") || fallback : fallback;

/** The public address of a workshop's page (the main site for the main workshop). */
export function siteAddress(handle: string | null, lang: AdminLang): string {
  const origin = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || window.location.origin).replace(/\/+$/, "");
  return handle ? `${origin}/${lang}/w/${handle}` : `${origin}/${lang}`;
}

// ---------- Login and registration ----------
export function AccountLogin({ lang, shared, register, onDone, developer }: {
  lang: AdminLang;
  /** The site has a shared admin password (empty page name = that password). */
  shared: boolean;
  /** Open on "open your page" (link /admin?join from the site). */
  register: boolean;
  onDone: () => void;
  /** Another way in for the developer (Cloudflare Access button), shown under the form. */
  developer?: React.ReactNode;
}) {
  const p = platformTexts[lang];
  const [tab, setTab] = useState<"login" | "register" | "recover">(register ? "register" : "login");
  return (
    <section className="adm-card adm-login">
      <div className="adm-cats" role="group">
        <button type="button" className={`adm-cat${tab === "login" ? " is-active" : ""}`} aria-pressed={tab === "login"} onClick={() => setTab("login")}>{p.loginTab}</button>
        <button type="button" className={`adm-cat${tab === "register" ? " is-active" : ""}`} aria-pressed={tab === "register"} onClick={() => setTab("register")}>{p.registerTab}</button>
      </div>
      {tab === "login" && <LoginForm lang={lang} shared={shared} onDone={onDone} onForgot={() => setTab("recover")} />}
      {tab === "register" && <RegisterForm lang={lang} onDone={onDone} />}
      {tab === "recover" && <RecoverForm lang={lang} onDone={onDone} />}
      {tab === "login" && developer && <details className="adm-developer"><summary>{p.developerLogin}</summary>{developer}</details>}
    </section>
  );
}

function LoginForm({ lang, shared, onDone, onForgot }: { lang: AdminLang; shared: boolean; onDone: () => void; onForgot: () => void }) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = login.trim().toLowerCase();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy || (!name && !shared)) return;
    setBusy(true); setError("");
    try {
      await api(lang, "POST", "/api/admin/login", name ? { login: name, password } : { password });
      setPassword("");
      onDone();
    } catch (err) {
      setError(errorText(err, t.serverDown));
      setBusy(false);
    }
  };
  return (
    <form className="adm-password" onSubmit={(e) => void submit(e)}>
      <h1>{t.loginTitle}</h1>
      <p>{p.loginHint}</p>
      <label>{p.loginLabel}
        <input type="text" name="username" autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={login}
          placeholder={p.loginPlaceholder} onChange={(e) => setLogin(e.target.value)} maxLength={64} disabled={busy} />
      </label>
      <label>{t.passwordLabel}
        <input type={show ? "text" : "password"} name="password" autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} maxLength={256} required disabled={busy} />
      </label>
      <label className="adm-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t.showPassword}</label>
      {shared && <p className="adm-muted">{p.sharedHint}</p>}
      {error && <p className="adm-error" role="alert">{error}</p>}
      <button type="submit" className="adm-btn adm-btn-primary adm-btn-wide" disabled={busy || !password || (!name && !shared)}>{busy ? t.loggingIn : t.loginButton}</button>
      <button type="button" className="adm-link" onClick={onForgot}>{p.forgot}</button>
    </form>
  );
}

/** The recovery code, shown once (after registration, recovery or on request). */
function CodeNotice({ lang, code, onDone }: { lang: AdminLang; code: string; onDone: () => void }) {
  const p = platformTexts[lang];
  return (
    <div className="adm-code" role="status">
      <h2>{p.codeTitle}</h2>
      <p className="adm-code-value">{code}</p>
      <p>{p.codeText}</p>
      <button type="button" className="adm-btn adm-btn-primary adm-btn-wide" onClick={onDone}>{p.codeSaved}</button>
    </div>
  );
}

function RecoverForm({ lang, onDone }: { lang: AdminLang; onDone: () => void }) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [login, setLogin] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState("");
  if (fresh) return <CodeNotice lang={lang} code={fresh} onDone={onDone} />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ recoveryCode: string }>(lang, "POST", "/api/admin/recover", { login: login.trim().toLowerCase(), code, password });
      setPassword(""); setFresh(r.recoveryCode);
    } catch (err) { setError(errorText(err, t.serverDown)); }
    finally { setBusy(false); }
  };
  return (
    <form className="adm-password" onSubmit={(e) => void submit(e)}>
      <h1>{p.recoverTitle}</h1>
      <p>{p.recoverHint}</p>
      <label>{p.loginLabel}
        <input type="text" name="username" autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={login} placeholder={p.loginPlaceholder} maxLength={64} required disabled={busy} onChange={(e) => setLogin(e.target.value)} />
      </label>
      <label>{p.codeLabel}
        <input type="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={code} placeholder="ABCD-EFGH-JKLM-NPQR" maxLength={64} required disabled={busy} onChange={(e) => setCode(e.target.value)} />
      </label>
      <label>{p.passwordNew}
        <input type="password" name="new-password" autoComplete="new-password" value={password} minLength={8} maxLength={256} required disabled={busy} onChange={(e) => setPassword(e.target.value)} />
        <small>{p.passwordHint}</small>
      </label>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <button type="submit" className="adm-btn adm-btn-primary adm-btn-wide" disabled={busy || !login.trim() || !code.trim() || password.length < 8}>{p.recoverButton}</button>
    </form>
  );
}

const HANDLE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
const handleOf = (name: string) => slugFromTitle(name).slice(0, 30).replace(/-+$/, "");

function RegisterForm({ lang, onDone }: { lang: AdminLang; onDone: () => void }) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [handleTouched, setHandleTouched] = useState(false);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  // Made from the name until the owner types an address of their own.
  const address = handleTouched ? handle : name.trim() ? handleOf(name) : "";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ recoveryCode?: string }>(lang, "POST", "/api/admin/register", { name: name.trim(), handle: address, phone: phone.trim(), password });
      setPassword("");
      if (r.recoveryCode) { setCode(r.recoveryCode); setBusy(false); } else onDone();
    } catch (err) {
      setError(errorText(err, t.serverDown));
      setBusy(false);
    }
  };
  if (code) return <CodeNotice lang={lang} code={code} onDone={onDone} />;
  return (
    <form className="adm-password" onSubmit={(e) => void submit(e)}>
      <h1>{p.registerTitle}</h1>
      <p>{p.registerHint}</p>
      <label>{p.nameLabel}
        <input type="text" name="organization" autoComplete="organization" value={name} placeholder={p.namePlaceholder} maxLength={40} required disabled={busy}
          onChange={(e) => setName(e.target.value)} />
      </label>
      <label>{p.handleLabel}
        <input type="text" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={address} maxLength={30} required disabled={busy}
          aria-invalid={address !== "" && !HANDLE.test(address)}
          onChange={(e) => { setHandleTouched(true); setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} />
        <small>{p.handleHint(siteAddress(address || "…", lang))}</small>
      </label>
      <label>{p.phoneLabel}
        <input type="tel" name="tel" autoComplete="tel" value={phone} placeholder="+998 90 000 00 00" maxLength={30} disabled={busy} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label>{p.passwordNew}
        <input type={show ? "text" : "password"} name="new-password" autoComplete="new-password" value={password} minLength={8} maxLength={256} required disabled={busy}
          onChange={(e) => setPassword(e.target.value)} />
        <small>{p.passwordHint}</small>
      </label>
      <label className="adm-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t.showPassword}</label>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <button type="submit" className="adm-btn adm-btn-primary adm-btn-wide" disabled={busy || !name.trim() || !HANDLE.test(address) || password.length < 8}>
        {busy ? p.registering : p.registerButton}
      </button>
    </form>
  );
}

// ---------- Categories ----------
export function CategoriesView({ lang, onBack, onChanged }: { lang: AdminLang; onBack: () => void; onChanged: (c: Category[]) => void }) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [items, setItems] = useState<Category[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [names, setNames] = useState({ uz: "", ru: "" });
  const [fresh, setFresh] = useState({ uz: "", ru: "" });

  const load = useCallback(async () => {
    try {
      const r = await api<{ categories: Category[] }>(lang, "GET", "/api/admin/categories");
      setItems(r.categories); onChanged(r.categories);
    } catch (e) { setError(errorText(e, t.serverDown)); }
  }, [lang, onChanged, t.serverDown]);
  useEffect(() => { void load(); }, [load]);

  const run = async (call: () => Promise<unknown>) => {
    if (busy) return false;
    setBusy(true); setError("");
    try { await call(); await load(); return true; }
    catch (e) { setError(errorText(e, t.serverDown)); return false; }
    finally { setBusy(false); }
  };
  const named = (n: { uz: string; ru: string }) => ({ uz: n.uz.trim(), ru: n.ru.trim() });
  const move = (index: number, by: number) => {
    if (!items) return;
    const ids = items.map((c) => c.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    void run(() => api(lang, "PUT", "/api/admin/categories/order", { ids }));
  };

  return (
    <section>
      <button type="button" className="adm-link" onClick={onBack}>{t.back}</button>
      <h1 className="adm-h1">{p.categoriesTitle}</h1>
      <p className="adm-muted">{p.categoriesHint}</p>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {!items && !error && <p className="adm-muted">{t.loading}</p>}
      <ul className="adm-list">
        {items?.map((c, i) => (
          <li key={c.id} className="adm-card adm-category">
            {editing === c.id ? (
              <form className="adm-fieldset" onSubmit={(e) => { e.preventDefault(); void run(() => api(lang, "PATCH", `/api/admin/categories/${c.id}`, { names: named(names) })).then((ok) => ok && setEditing(null)); }}>
                <label>{p.categoryUz}<input value={names.uz} maxLength={40} onChange={(e) => setNames({ ...names, uz: e.target.value })} autoFocus /></label>
                <label>{p.categoryRu}<input value={names.ru} maxLength={40} onChange={(e) => setNames({ ...names, ru: e.target.value })} /></label>
                <div className="adm-row">
                  <button type="submit" className="adm-btn adm-btn-primary" disabled={busy || !(names.uz.trim() || names.ru.trim())}>{p.save}</button>
                  <button type="button" className="adm-btn" onClick={() => setEditing(null)}>{p.cancel}</button>
                </div>
              </form>
            ) : (
              <>
                <div className="adm-item-text">
                  <strong>{c.names[lang] || c.names.uz || c.names.ru}</strong>
                  <small>{p.worksIn(c.works ?? 0)}</small>
                </div>
                <div className="adm-row">
                  <button type="button" className="adm-btn" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={p.up}>↑</button>
                  <button type="button" className="adm-btn" disabled={busy || i === items.length - 1} onClick={() => move(i, 1)} aria-label={p.down}>↓</button>
                  <button type="button" className="adm-btn" disabled={busy} onClick={() => { setEditing(c.id); setNames({ uz: c.names.uz ?? "", ru: c.names.ru ?? "" }); }}>{p.rename}</button>
                  {!c.works && <button type="button" className="adm-btn adm-danger" disabled={busy}
                    onClick={() => { if (window.confirm(p.confirmRemove)) void run(() => api(lang, "DELETE", `/api/admin/categories/${c.id}`)); }}>{p.remove}</button>}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <form className="adm-card adm-fieldset" onSubmit={(e) => { e.preventDefault(); void run(() => api(lang, "POST", "/api/admin/categories", { names: named(fresh) })).then((ok) => ok && setFresh({ uz: "", ru: "" })); }}>
        <label>{p.categoryUz}<input value={fresh.uz} maxLength={40} onChange={(e) => setFresh({ ...fresh, uz: e.target.value })} /></label>
        <label>{p.categoryRu}<input value={fresh.ru} maxLength={40} onChange={(e) => setFresh({ ...fresh, ru: e.target.value })} /></label>
        <button type="submit" className="adm-btn adm-btn-primary adm-btn-wide" disabled={busy || !(fresh.uz.trim() || fresh.ru.trim())}>{p.addCategory}</button>
      </form>
    </section>
  );
}

// ---------- Own password ----------
export function PasswordView({ lang, onBack, onClosed }: { lang: AdminLang; onBack: () => void; onClosed: () => void }) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMessage(null);
    try {
      await api(lang, "POST", "/api/admin/account/password", { current, password });
      setCurrent(""); setPassword("");
      setMessage({ ok: true, text: p.passwordChanged });
    } catch (err) { setMessage({ ok: false, text: errorText(err, t.serverDown) }); }
    finally { setBusy(false); }
  };
  return (
    <section>
      <button type="button" className="adm-link" onClick={onBack}>{t.back}</button>
      <h1 className="adm-h1">{p.passwordTitle}</h1>
      <form className="adm-card adm-fieldset" onSubmit={(e) => void submit(e)}>
        <label>{p.currentPassword}<input type="password" autoComplete="current-password" value={current} maxLength={256} required onChange={(e) => setCurrent(e.target.value)} /></label>
        <label>{p.newPassword}<input type="password" autoComplete="new-password" value={password} minLength={8} maxLength={256} required onChange={(e) => setPassword(e.target.value)} /></label>
        {message && <div className={`adm-message ${message.ok ? "is-ok" : "is-error"}`} role={message.ok ? "status" : "alert"}><p>{message.text}</p></div>}
        <button type="submit" className="adm-btn adm-btn-primary adm-btn-wide" disabled={busy || !current || password.length < 8}>{p.change}</button>
      </form>
      <AccountAction lang={lang} title={p.newCode} hint={p.newCodeHint} button={p.newCode}
        run={async (pw) => (await api<{ recoveryCode: string }>(lang, "POST", "/api/admin/account/recovery", { current: pw })).recoveryCode} />
      <AccountAction lang={lang} title={p.closeTitle} hint={p.closeText} button={p.closeButton} danger
        run={async (pw) => { if (!window.confirm(p.closeConfirm)) return null; await api(lang, "POST", "/api/admin/account/delete", { current: pw }); onClosed(); return null; }} />
    </section>
  );
}

/** A card that needs the current password: a new recovery code (shown once), or closing the page. */
function AccountAction({ lang, title, hint, button, danger = false, run }: {
  lang: AdminLang; title: string; hint: string; button: string; danger?: boolean; run: (password: string) => Promise<string | null>;
}) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  if (code) return <section className="adm-card"><CodeNotice lang={lang} code={code} onDone={() => setCode("")} /></section>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try { const r = await run(password); setPassword(""); if (r) setCode(r); }
    catch (err) { setError(errorText(err, t.serverDown)); }
    finally { setBusy(false); }
  };
  return (
    <form className="adm-card adm-fieldset" onSubmit={(e) => void submit(e)}>
      <h2>{title}</h2>
      <p className="adm-muted">{hint}</p>
      <label>{p.currentPassword}<input type="password" autoComplete="current-password" value={password} maxLength={256} required onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <button type="submit" className={`adm-btn adm-btn-wide${danger ? " adm-danger" : ""}`} disabled={busy || !password}>{button}</button>
    </form>
  );
}

// ---------- The workshop's own inquiries ----------
export function InquiriesView({ lang, onBack, onSeen }: { lang: AdminLang; onBack: () => void; onSeen: () => void }) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [items, setItems] = useState<Inquiry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ inquiries: Inquiry[] }>(lang, "GET", "/api/admin/inquiries")
      .then((r) => {
        setItems(r.inquiries);
        // Opened: the new ones count as read (they stay marked "new" on this screen until it is left).
        if (r.inquiries.some((i) => !i.seen_at)) void api(lang, "POST", "/api/admin/inquiries/seen", {}).then(onSeen).catch(() => undefined);
      })
      .catch((e) => setError(errorText(e, t.serverDown)));
  }, [lang, onSeen, t.serverDown]);
  const when = (iso: string) => new Date(iso).toLocaleString(lang === "ru" ? "ru-RU" : "uz-UZ", { dateStyle: "short", timeStyle: "short" });
  return (
    <section>
      <button type="button" className="adm-link" onClick={onBack}>{t.back}</button>
      <h1 className="adm-h1">{p.inquiriesTitle}</h1>
      <p className="adm-muted">{p.inquiriesHint}</p>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {!items && !error && <p className="adm-muted">{t.loading}</p>}
      {items && !items.length && <p className="adm-muted">{p.inquiriesEmpty}</p>}
      <ul className="adm-list">
        {items?.map((i) => (
          <li key={i.id} className="adm-card adm-inquiry">
            <div className="adm-item-text">
              <strong>{i.name} {!i.seen_at && <span className="adm-badge is-warn">{p.fresh}</span>}</strong>
              <small>{when(i.created_at)}</small>
              <a className="adm-btn" href={`tel:${i.phone.replace(/[^\d+]/g, "")}`}>{i.phone}</a>
              <p>{i.message}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Developer: every workshop ----------
export function WorkshopsView({ lang, onBack, onManage }: { lang: AdminLang; onBack: () => void; onManage: (handle: string, name: string) => void }) {
  const t = adminTexts[lang], p = platformTexts[lang];
  const [rows, setRows] = useState<WorkshopRow[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setRows((await api<{ workshops: WorkshopRow[] }>(lang, "GET", "/api/admin/platform/workshops")).workshops); }
    catch (e) { setMessage({ ok: false, text: errorText(e, t.serverDown) }); }
  }, [lang, t.serverDown]);
  useEffect(() => { void load(); }, [load]);

  const act = async (call: () => Promise<unknown>, ok: string) => {
    if (busy) return;
    setBusy(true); setMessage(null);
    try { await call(); setMessage({ ok: true, text: ok }); await load(); }
    catch (e) { setMessage({ ok: false, text: errorText(e, t.serverDown) }); }
    finally { setBusy(false); }
  };
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(lang === "ru" ? "ru-RU" : "uz-UZ") : p.never);

  return (
    <section>
      <button type="button" className="adm-link" onClick={onBack}>{t.back}</button>
      <h1 className="adm-h1">{p.workshopsTitle}</h1>
      <p className="adm-muted">{p.workshopsHint}</p>
      {message && <div className={`adm-message ${message.ok ? "is-ok" : "is-error"}`} role={message.ok ? "status" : "alert"}><p>{message.text}</p></div>}
      {!rows && !message && <p className="adm-muted">{t.loading}</p>}
      <ul className="adm-list">
        {rows?.map((w) => {
          const main = w.id === 1;
          return (
            <li key={w.id} className="adm-card adm-workshop">
              <div className="adm-item-text">
                <strong>{w.name} <small>/{w.handle}</small></strong>
                <small>{p.worksCount(w.works, w.published)}{w.phone ? ` · ${w.phone}` : ""}</small>
                {!main && <small>{p.lastLogin}: {date(w.last_login_at)}</small>}
                <span className={`adm-badge ${w.status === "active" && w.approved_at ? "is-on" : "is-warn"}`}>
                  {!main && !w.has_account ? p.deleted : !w.approved_at ? p.pending : p.status[w.status]}
                </span>
              </div>
              <div className="adm-row">
                <a className="adm-btn" href={siteAddress(main ? null : w.handle, lang)} target="_blank" rel="noreferrer">{p.open}</a>
                {!w.approved_at && w.has_account > 0 && <button type="button" className="adm-btn adm-btn-primary" disabled={busy}
                  onClick={() => void act(() => api(lang, "POST", `/api/admin/platform/workshops/${w.handle}/approve`, {}), p.done)}>{p.approve}</button>}
                {!main && <button type="button" className="adm-btn" disabled={busy} onClick={() => onManage(w.handle, w.name)}>{p.manage}</button>}
                {!main && <button type="button" className="adm-btn" disabled={busy} onClick={() => {
                  const password = window.prompt(p.resetPrompt(w.name));
                  if (password) void act(() => api(lang, "POST", `/api/admin/platform/workshops/${w.handle}/password`, { password }), p.resetDone);
                }}>{p.resetPassword}</button>}
                {!main && (w.status === "active"
                  ? <button type="button" className="adm-btn adm-danger" disabled={busy} onClick={() => {
                      if (window.confirm(p.confirmBlock(w.name))) void act(() => api(lang, "POST", `/api/admin/platform/workshops/${w.handle}/status`, { status: "blocked" }), p.done);
                    }}>{p.block}</button>
                  : <button type="button" className="adm-btn" disabled={busy} onClick={() => void act(() => api(lang, "POST", `/api/admin/platform/workshops/${w.handle}/status`, { status: "active" }), p.done)}>{p.unblock}</button>)}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
