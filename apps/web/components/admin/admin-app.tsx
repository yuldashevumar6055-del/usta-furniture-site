"use client";

import { useCallback, useEffect, useState } from "react";
import { ADMIN_API_URL, ApiError, api, captureDevToken, hasDevToken, thumbUrl } from "@/lib/admin/api";
import type { Category, ListedProject, ProjectList } from "@/lib/admin/api";
import { brand } from "@/lib/brand";
import { adminTexts, type AdminLang } from "@/lib/admin/texts";
import { ProjectEditor } from "./project-editor";

type View = { name: "list" } | { name: "trash" } | { name: "edit"; id: string | null };
type Auth = "checking" | "in" | "out" | "down" | "unconfigured";

const LANG_KEY = "usta_admin_lang";

function viewFromUrl(): View {
  const q = new URLSearchParams(window.location.search);
  if (q.get("new")) return { name: "edit", id: null };
  const id = q.get("p");
  if (id && /^[\w-]{1,64}$/.test(id)) return { name: "edit", id };
  if (q.get("trash")) return { name: "trash" };
  return { name: "list" };
}
function urlFor(view: View): string {
  if (view.name === "edit") return view.id ? `/admin?p=${encodeURIComponent(view.id)}` : "/admin?new=1";
  if (view.name === "trash") return "/admin?trash=1";
  return "/admin";
}

export function AdminApp() {
  const [lang, setLang] = useState<AdminLang>("uz");
  const [auth, setAuth] = useState<Auth>("checking");
  const [loginMode, setLoginMode] = useState<string>("access");
  const [view, setView] = useState<View>({ name: "list" });
  const [categories, setCategories] = useState<Category[]>([]);
  const t = adminTexts[lang];

  // Language and screen come from the browser; the phone's back button moves between screens.
  useEffect(() => {
    try { const saved = localStorage.getItem(LANG_KEY); if (saved === "uz" || saved === "ru") setLang(saved); } catch { /* default uz */ }
    captureDevToken();
    setView(viewFromUrl());
    const onPop = () => setView(viewFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const checkAuth = useCallback(async () => {
    if (!ADMIN_API_URL) { setAuth("unconfigured"); return; }
    setAuth("checking");
    try {
      await api(lang, "GET", "/api/admin/me");
      setCategories((await api<{ categories: Category[] }>(lang, "GET", "/api/public/categories")).categories);
      setAuth("in");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { setLoginMode(e.login ?? "access"); setAuth("out"); }
      else setAuth("down");
    }
  }, [lang]);
  useEffect(() => { void checkAuth(); }, [checkAuth]);

  const go = (next: View) => {
    history.pushState(null, "", urlFor(next));
    setView(next);
    window.scrollTo(0, 0);
  };
  const switchLang = () => {
    const next = lang === "uz" ? "ru" : "uz";
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* not remembered */ }
  };

  return (
    <div className="adm" lang={lang}>
      <header className="adm-top">
        <button type="button" className="adm-brand" onClick={() => go({ name: "list" })}>{brand.logo}</button>
        <div className="adm-top-actions">
          {auth === "in" && loginMode === "password" && (
            <button type="button" className="adm-lang" onClick={() => void api(lang, "POST", "/api/admin/logout").finally(() => setAuth("out"))}>{t.logout}</button>
          )}
          <button type="button" className="adm-lang" onClick={switchLang}>{t.langSwitch}</button>
        </div>
      </header>
      <main className="adm-main">
        {auth === "checking" && <p className="adm-muted">{t.loading}</p>}
        {auth === "unconfigured" && <p className="adm-note">{t.notConfigured}</p>}
        {auth === "down" && (
          <div className="adm-note"><p>{t.serverDown}</p><button type="button" className="adm-btn" onClick={() => void checkAuth()}>{t.retry}</button></div>
        )}
        {auth === "out" && (loginMode === "password" ? <PasswordLogin lang={lang} onDone={() => void checkAuth()} /> : <Login lang={lang} />)}
        {auth === "in" && view.name === "list" && <ProjectListView lang={lang} onOpen={(id) => go({ name: "edit", id })} onNew={() => go({ name: "edit", id: null })} onTrash={() => go({ name: "trash" })} />}
        {auth === "in" && view.name === "trash" && <TrashView lang={lang} onBack={() => go({ name: "list" })} />}
        {auth === "in" && view.name === "edit" && (
          <ProjectEditor
            key={view.id ?? "new"}
            lang={lang}
            id={view.id}
            categories={categories}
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

function ProjectListView({ lang, onOpen, onNew, onTrash }: { lang: AdminLang; onOpen: (id: string) => void; onNew: () => void; onTrash: () => void }) {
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
