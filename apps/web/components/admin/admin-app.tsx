"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { actingAs, ADMIN_API_URL, ApiError, api, captureDevToken, hasDevToken, setActingAs, thumbUrl } from "@/lib/admin/api";
import type { Category, ListedProject, Me, ProjectList } from "@/lib/admin/api";
import { brand } from "@/lib/brand";
import { platformTexts } from "@/lib/admin/platform-texts";
import { adminTexts, type AdminLang } from "@/lib/admin/texts";
import { settingsTexts } from "@/lib/admin/settings-texts";
import type { SiteSettings } from "@/lib/site-settings";
import { AccountLogin, CategoriesView, InquiriesView, PasswordView, siteAddress, WorkshopsView } from "./account-views";
import { ProjectEditor } from "./project-editor";
import { SiteSettingsView } from "./site-settings";

type Screen = "list" | "trash" | "settings" | "categories" | "password" | "workshops" | "inquiries";
type View = { name: Screen } | { name: "edit"; id: string | null };
const SCREENS: Screen[] = ["trash", "settings", "categories", "password", "workshops", "inquiries"];
type Auth = "checking" | "in" | "out" | "down" | "unconfigured";

const LANG_KEY = "usta_admin_lang";

/** Owners' entrance (the site's /join, or /admin?join): only workshop owners log in or open a page here. The main
 * site's shared password and the developer login are not offered, and a device logged in as the main site is not
 * shown its panel. Remembered for this browser tab, so moving between screens keeps it. */
const OWNERS_KEY = "usta_admin_owners";
function ownersEntrance(): boolean {
  const join = new URLSearchParams(window.location.search).has("join");
  try {
    if (join) sessionStorage.setItem(OWNERS_KEY, "1");
    return sessionStorage.getItem(OWNERS_KEY) === "1";
  } catch { return join; }
}
const OWNERS_TEXTS: Record<AdminLang, { title: string; note: string }> = {
  uz: { title: "Mebel ustaxonalari", note: "Bu sahifa ustaxona egalari uchun: o‘z sahifangizga kiring yoki yangi sahifa oching." },
  ru: { title: "Мебельные мастерские", note: "Эта страница для владельцев мастерских: войдите в свою страницу или откройте новую." },
};

function viewFromUrl(): View {
  const q = new URLSearchParams(window.location.search);
  if (q.get("new")) return { name: "edit", id: null };
  const id = q.get("p");
  if (id && /^[\w-]{1,64}$/.test(id)) return { name: "edit", id };
  return { name: SCREENS.find((s) => q.get(s)) ?? "list" };
}
function urlFor(view: View): string {
  if (view.name === "edit") return view.id ? `/admin?p=${encodeURIComponent(view.id)}` : "/admin?new=1";
  return view.name === "list" ? "/admin" : `/admin?${view.name}=1`;
}

export function AdminApp() {
  const [lang, setLang] = useState<AdminLang>("uz");
  const [auth, setAuth] = useState<Auth>("checking");
  const [loginMode, setLoginMode] = useState<string>("access");
  const [view, setView] = useState<View>({ name: "list" });
  const [categories, setCategories] = useState<Category[]>([]);
  const [logo, setLogo] = useState(brand.logo);
  const [me, setMe] = useState<Me | null>(null);
  /** Workshop owners can log in with their page name (the server has a session key). */
  const [accounts, setAccounts] = useState(false);
  /** New messages from the contact form, and whether the page still shows the standard texts. */
  const [unseen, setUnseen] = useState(0);
  const [noTexts, setNoTexts] = useState(false);
  const [owners, setOwners] = useState(false);
  const t = adminTexts[lang], p = platformTexts[lang];
  // "Site settings" has typed but not saved changes: ask before anything that would throw them away.
  const unsaved = useRef(false);
  const onUnsaved = useCallback((value: boolean) => { unsaved.current = value; }, []);
  const mayLeave = () => !unsaved.current || window.confirm(settingsTexts[lang].unsaved);
  const mayLeaveRef = useRef(mayLeave);
  mayLeaveRef.current = mayLeave;

  // Language and screen come from the browser; the phone's back button moves between screens.
  useEffect(() => {
    try { const saved = localStorage.getItem(LANG_KEY); if (saved === "uz" || saved === "ru") setLang(saved); } catch { /* default uz */ }
    captureDevToken();
    setOwners(ownersEntrance());
    setView(viewFromUrl());
    const onPop = () => {
      if (mayLeaveRef.current()) setView(viewFromUrl());
      else history.pushState(null, "", urlFor({ name: "settings" }));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const checkAuth = useCallback(async () => {
    if (!ADMIN_API_URL) { setAuth("unconfigured"); return; }
    if (unsaved.current) return; // only the language was switched: "checking" would close the form and lose the text
    setAuth("checking");
    try {
      const who = await api<Me>(lang, "GET", "/api/admin/me");
      setMe(who);
      // Only this workshop's own categories (each workshop has its own list).
      setCategories((await api<{ categories: Category[] }>(lang, "GET", "/api/admin/categories")).categories);
      setAuth("in");
      // The name at the top of the panel; without it the standard one stays.
      const standardName = who.main ? brand.logo : who.workshop.name;
      setLogo(standardName);
      api<{ settings: SiteSettings }>(lang, "GET", "/api/admin/site").then((r) => {
        setLogo(r.settings.logo ?? standardName);
        setNoTexts(!who.main && !r.settings.texts);
      }).catch(() => undefined);
      api<{ unseen: number }>(lang, "GET", "/api/admin/inquiries").then((r) => setUnseen(r.unseen)).catch(() => undefined);
    } catch (e) {
      // The workshop the developer was helping no longer exists: back to their own panel.
      if (e instanceof ApiError && e.status === 400 && actingAs()) { setActingAs(null); void checkAuthRef.current(); return; }
      if (e instanceof ApiError && e.status === 401) { setLoginMode(e.login ?? "access"); setAccounts(Boolean(e.accounts)); setAuth("out"); }
      else setAuth("down");
    }
  }, [lang]);
  // The browser tab shows this panel's own name, not the main site's.
  // On the owners' entrance, until a workshop owner is in, the tab shows the platform's name instead of the main site's.
  const ownerIn = me !== null && !me.main && me.role === "workshop";
  useEffect(() => {
    const name = owners && !(auth === "in" && ownerIn) ? OWNERS_TEXTS[lang].title : logo;
    document.title = `${name} — ${lang === "ru" ? "управление" : "boshqaruv"}`;
  }, [logo, lang, owners, auth, ownerIn]);
  const markSeen = useCallback(() => setUnseen(0), []);
  const checkAuthRef = useRef(checkAuth);
  checkAuthRef.current = checkAuth;
  useEffect(() => { void checkAuth(); }, [checkAuth]);

  const go = (next: View) => {
    if (!mayLeave()) return;
    history.pushState(null, "", urlFor(next));
    setView(next);
    window.scrollTo(0, 0);
  };
  /** Developer: work in another workshop's panel (or back to the main one with null). */
  const actAs = (handle: string | null) => {
    if (!mayLeave()) return;
    setActingAs(handle);
    history.pushState(null, "", urlFor({ name: "list" }));
    setView({ name: "list" });
    void checkAuth();
  };
  const owner = me?.role === "workshop";
  const acting = me?.role === "platform" && actingAs() !== null;
  const logout = () => {
    if (!mayLeave()) return;
    setActingAs(null);
    void api(lang, "POST", "/api/admin/logout").finally(() => { setMe(null); setAuth("out"); });
  };
  // Owners' entrance: someone logged in as the main site (or the developer) sees the owners' form, not that panel.
  const foreign = owners && auth === "in" && me !== null && (me.main || me.role === "platform");
  const shown: Auth = foreign ? "out" : auth;
  const switchLang = () => {
    const next = lang === "uz" ? "ru" : "uz";
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* not remembered */ }
  };

  return (
    <div className="adm" lang={lang}>
      <header className="adm-top">
        <button type="button" className="adm-brand" onClick={() => go({ name: "list" })}>{owners && shown !== "in" ? OWNERS_TEXTS[lang].title : logo}</button>
        <div className="adm-top-actions">
          {shown === "in" && (loginMode === "password" || owner) && (
            <button type="button" className="adm-lang" onClick={logout}>{t.logout}</button>
          )}
          <button type="button" className="adm-lang" onClick={switchLang}>{t.langSwitch}</button>
        </div>
      </header>
      <main className="adm-main">
        {shown === "checking" && <p className="adm-muted">{t.loading}</p>}
        {shown === "unconfigured" && <p className="adm-note">{t.notConfigured}</p>}
        {shown === "down" && (
          <div className="adm-note"><p>{t.serverDown}</p><button type="button" className="adm-btn" onClick={() => void checkAuth()}>{t.retry}</button></div>
        )}
        {shown === "out" && owners && (
          <>
            <p className="adm-note">{OWNERS_TEXTS[lang].note}</p>
            <AccountLogin lang={lang} shared={false} register onDone={() => void checkAuth()} />
          </>
        )}
        {shown === "out" && !owners && (accounts
          ? <AccountLogin lang={lang} shared={loginMode === "password"} register={new URLSearchParams(window.location.search).has("join")}
              onDone={() => void checkAuth()} developer={loginMode === "password" ? undefined : <Login lang={lang} />} />
          : loginMode === "password" ? <PasswordLogin lang={lang} onDone={() => void checkAuth()} /> : <Login lang={lang} />)}
        {shown === "in" && acting && me && (
          <div className="adm-note adm-acting" role="status"><p>{p.actingAs(me.workshop.name)}</p><button type="button" className="adm-btn" onClick={() => actAs(null)}>{p.stopActing}</button></div>
        )}
        {shown === "in" && me && !me.main && !me.approved && view.name === "list" && <p className="adm-note" role="status">{p.pendingNote}</p>}
        {shown === "in" && noTexts && view.name === "list" && (
          <div className="adm-note"><p>{p.textsReminder}</p><button type="button" className="adm-btn" onClick={() => go({ name: "settings" })}>{p.textsButton}</button></div>
        )}
        {shown === "in" && view.name === "list" && (
          <ProjectListView lang={lang} onOpen={(id) => go({ name: "edit", id })} onNew={() => go({ name: "edit", id: null })} onTrash={() => go({ name: "trash" })} onSettings={() => go({ name: "settings" })}>
            <div className="adm-row adm-more">
              <button type="button" className={`adm-btn${unseen ? " adm-btn-primary" : ""}`} onClick={() => go({ name: "inquiries" })}>{p.inquiries(unseen)}</button>
              <button type="button" className="adm-btn" onClick={() => go({ name: "categories" })}>{p.categories}</button>
              {me && <a className="adm-btn" href={siteAddress(me.main ? null : me.workshop.handle, lang)} target="_blank" rel="noreferrer">{p.mySite}</a>}
              {owner && <button type="button" className="adm-btn" onClick={() => go({ name: "password" })}>{p.password}</button>}
              {me?.role === "platform" && !acting && <button type="button" className="adm-btn" onClick={() => go({ name: "workshops" })}>{p.workshops}</button>}
            </div>
          </ProjectListView>
        )}
        {shown === "in" && view.name === "settings" && me && (
          <SiteSettingsView lang={lang} main={me.main} name={me.workshop.name} onBack={() => go({ name: "list" })} onUnsaved={onUnsaved}
            onSaved={(s) => { setLogo(s.logo ?? (me.main ? brand.logo : me.workshop.name)); setNoTexts(!me.main && !s.texts); }} />
        )}
        {shown === "in" && view.name === "categories" && <CategoriesView lang={lang} onBack={() => go({ name: "list" })} onChanged={setCategories} />}
        {shown === "in" && view.name === "password" && (
          <PasswordView lang={lang} onBack={() => go({ name: "list" })}
            onClosed={() => { setMe(null); setAuth("out"); history.replaceState(null, "", urlFor({ name: "list" })); setView({ name: "list" }); }} />
        )}
        {shown === "in" && view.name === "inquiries" && <InquiriesView lang={lang} onBack={() => go({ name: "list" })} onSeen={markSeen} />}
        {shown === "in" && view.name === "workshops" && <WorkshopsView lang={lang} onBack={() => go({ name: "list" })} onManage={(handle) => actAs(handle)} />}
        {shown === "in" && view.name === "trash" && <TrashView lang={lang} onBack={() => go({ name: "list" })} />}
        {shown === "in" && view.name === "edit" && (
          <ProjectEditor
            key={view.id ?? "new"}
            lang={lang}
            id={view.id}
            categories={categories}
            handle={me && !me.main ? me.workshop.handle : undefined}
            onBack={() => go({ name: "list" })}
            onCreated={(id) => { history.replaceState(null, "", urlFor({ name: "edit", id })); }}
          />
        )}
      </main>
    </div>
  );
}

function Login({ lang }: { lang: AdminLang }) {
  const t = adminTexts[lang];
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(ADMIN_API_URL);
  return (
    <section className="adm-card adm-login">
      <h1>{t.loginTitle}</h1>
      {local && !hasDevToken() ? (
        <p>{t.loginLocal}</p>
      ) : (
        <>
          <p>{t.loginText}</p>
          {/* Cloudflare Access asks for the e-mail code, then the API sends the browser back here. */}
          <a className="adm-btn adm-btn-primary" href={`${ADMIN_API_URL}/api/admin/login?to=${encodeURIComponent(window.location.href)}`}>{t.loginButton}</a>
        </>
      )}
    </section>
  );
}

/** Shared admin password: the server sets a 30-day login cookie on success. */
function PasswordLogin({ lang, onDone }: { lang: AdminLang; onDone: () => void }) {
  const t = adminTexts[lang];
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true); setError("");
    try {
      await api(lang, "POST", "/api/admin/login", { password });
      setPassword("");
      onDone();
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : t.serverDown);
      setBusy(false);
    }
  };
  return (
    <section className="adm-card adm-login">
      <h1>{t.loginTitle}</h1>
      <p>{t.passwordText}</p>
      <form className="adm-password" onSubmit={(e) => void submit(e)}>
        {/* A username field (hidden) lets the phone's password manager save and fill the password. */}
        <input type="text" name="username" autoComplete="username" value={`${brand.id}-admin`} readOnly hidden />
        <label>{t.passwordLabel}
          <input type={show ? "text" : "password"} name="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} maxLength={256} required autoFocus disabled={busy} />
        </label>
        <label className="adm-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t.showPassword}</label>
        {error && <p className="adm-error" role="alert">{error}</p>}
        <button type="submit" className="adm-btn adm-btn-primary adm-btn-wide" disabled={busy || !password}>{busy ? t.loggingIn : t.loginButton}</button>
      </form>
    </section>
  );
}

function statusOf(p: ListedProject, t: (typeof adminTexts)[AdminLang]) {
  if (p.visible) return { text: t.onSite, cls: "is-on" };
  if (p.publishedAt && !p.ready) return { text: t.notReady, cls: "is-warn" };
  return { text: t.notOnSite, cls: "is-off" };
}

function ProjectListView({ lang, onOpen, onNew, onTrash, onSettings, children }: { lang: AdminLang; onOpen: (id: string) => void; onNew: () => void; onTrash: () => void; onSettings: () => void; children?: ReactNode }) {
  const t = adminTexts[lang];
  const [data, setData] = useState<ProjectList | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<ProjectList>(lang, "GET", "/api/admin/projects?status=all&limit=100")
      .then(setData)
      .catch((e) => setError(e instanceof ApiError && e.message ? e.message : t.serverDown));
  }, [lang, t.serverDown]);
  return (
    <section>
      <button type="button" className="adm-btn adm-btn-primary adm-btn-wide" onClick={onNew}>{t.addWork}</button>
      <button type="button" className="adm-btn adm-btn-wide adm-open-settings" onClick={onSettings}>{settingsTexts[lang].open}</button>
      {children}
      <h1 className="adm-h1">{t.myWorks}</h1>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {!data && !error && <p className="adm-muted">{t.loading}</p>}
      {data && data.projects.length === 0 && <p className="adm-muted">{t.empty}</p>}
      <ul className="adm-list">
        {data?.projects.map((p) => {
          const status = statusOf(p, t);
          const thumb = thumbUrl(p.cover);
          return (
            <li key={p.id}>
              <button type="button" className="adm-item" onClick={() => onOpen(p.id)}>
                <span className="adm-thumb">{thumb ? <img src={thumb} alt="" /> : null}</span>
                <span className="adm-item-text">
                  <strong>{p.titles[lang] || p.titles.uz || p.titles.ru || t.noTitle}</strong>
                  <small>{t.photosCount(p.imageCount)}</small>
                  <span className={`adm-badge ${status.cls}`}>{status.text}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {data && data.counts.trash > 0 && <button type="button" className="adm-link" onClick={onTrash}>{t.trash(data.counts.trash)}</button>}
    </section>
  );
}

function TrashView({ lang, onBack }: { lang: AdminLang; onBack: () => void }) {
  const t = adminTexts[lang];
  const [items, setItems] = useState<ListedProject[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    api<ProjectList>(lang, "GET", "/api/admin/projects?status=trash&limit=100")
      .then((d) => setItems(d.projects))
      .catch((e) => setError(e instanceof ApiError && e.message ? e.message : t.serverDown));
  }, [lang, t.serverDown]);
  useEffect(load, [load]);
  const restore = async (id: string) => {
    setError("");
    try { await api(lang, "POST", `/api/admin/projects/${id}/restore`); load(); }
    catch (e) { setError(e instanceof ApiError && e.message ? e.message : t.serverDown); }
  };
  return (
    <section>
      <button type="button" className="adm-link" onClick={onBack}>{t.back}</button>
      <h1 className="adm-h1">{t.trashTitle}</h1>
      <p className="adm-muted">{t.trashHint}</p>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <ul className="adm-list">
        {items?.map((p) => (
          <li key={p.id} className="adm-item adm-item-static">
            <span className="adm-thumb">{thumbUrl(p.cover) ? <img src={thumbUrl(p.cover)!} alt="" /> : null}</span>
            <span className="adm-item-text"><strong>{p.titles[lang] || p.titles.uz || t.noTitle}</strong></span>
            <button type="button" className="adm-btn" onClick={() => void restore(p.id)}>{t.restore}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
