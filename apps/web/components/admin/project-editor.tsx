"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, imageComplete, thumbUrl } from "@/lib/admin/api";
import type { AdminImage, AdminProject, Category } from "@/lib/admin/api";
import { preparePhoto, uploadPhoto } from "@/lib/admin/photos";
import type { PreparedPhoto, UploadState } from "@/lib/admin/photos";
import { slugCandidates, slugFromTitle } from "@/lib/admin/slug";
import { completeTexts } from "@/lib/admin/work-texts";
import { adminTexts, type AdminLang } from "@/lib/admin/texts";

type Texts = { uz: { title: string; description: string }; ru: { title: string; description: string } };
type PendingStatus = "waiting" | "preparing" | "uploading" | "done" | "error";
interface Pending { key: string; file: File; preview: string; status: PendingStatus; error?: string; prepared?: PreparedPhoto; upload: UploadState }
type Message = { kind: "ok" | "error"; text: string; list?: string[] } | null;

const EMPTY: Texts = { uz: { title: "", description: "" }, ru: { title: "", description: "" } };
let pendingCounter = 0;

export function ProjectEditor({ lang, id, categories, onBack, onCreated, handle }: {
  lang: AdminLang; id: string | null; categories: Category[]; onBack: () => void; onCreated: (id: string) => void;
  /** A workshop profile's handle: its works' addresses start with it, so two workshops never compete for one address
   * (the site shows the address without it: /w/name/projects/white-kitchen). Undefined for the main site. */
  handle?: string;
}) {
  const t = adminTexts[lang];
  const [projectId, setProjectId] = useState<string | null>(id);
  const [project, setProject] = useState<AdminProject | null>(null);
  const [loading, setLoading] = useState(id !== null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [texts, setTexts] = useState<Texts>(EMPTY);
  // The second language is shown only when the owner wants a translation (or the work already has a different one).
  const [translate, setTranslate] = useState(false);
  const other: AdminLang = lang === "uz" ? "ru" : "uz";
  const [featured, setFeatured] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const errorText = useCallback((e: unknown) => (e instanceof ApiError && e.message ? e.message : t.serverDown), [t.serverDown]);

  const load = useCallback(async (pid: string, fillForm: boolean) => {
    const { project: p } = await api<{ project: AdminProject }>(lang, "GET", `/api/admin/projects/${pid}`);
    setProject(p);
    if (fillForm) {
      setCategoryId(p.categoryId);
      setFeatured(p.featured);
      const loaded = {
        uz: { title: p.translations.uz?.title ?? "", description: p.translations.uz?.description ?? "" },
        ru: { title: p.translations.ru?.title ?? "", description: p.translations.ru?.description ?? "" },
      };
      setTexts(loaded);
      setTranslate(loaded.uz.title !== loaded.ru.title || loaded.uz.description !== loaded.ru.description);
    }
  }, [lang]);

  useEffect(() => {
    if (!id) return;
    load(id, true).catch((e) => setMessage({ kind: "error", text: errorText(e) })).finally(() => setLoading(false));
  }, [id, load, errorText]);

  // Free the preview images when leaving the screen.
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useEffect(() => () => pendingRef.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  const updatePending = (key: string, patch: Partial<Pending>) =>
    setPending((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const added = [...files].map((file) => ({ key: `n${++pendingCounter}`, file, preview: URL.createObjectURL(file), status: "waiting" as const, upload: { doneWidths: [] } }));
    setPending((list) => [...list, ...added]);
    setMessage(null);
    if (fileInput.current) fileInput.current.value = "";
  };
  const removePending = (key: string) => setPending((list) => {
    const item = list.find((p) => p.key === key);
    if (item) URL.revokeObjectURL(item.preview);
    return list.filter((p) => p.key !== key);
  });

  const published = Boolean(project?.publishedAt);
  const onSite = published && project?.blockers.length === 0;
  const existing = project?.images ?? [];
  // The site uses the marked cover, otherwise the first photo — show the admin exactly that.
  const coverId = existing.find((img) => img.isCover)?.id ?? existing[0]?.id;
  // A photo marked as cover always stays first (the server orders it so); only the others can be moved.
  const pinned = existing[0]?.isCover === true;
  const setText = (l: "uz" | "ru", field: "title" | "description", value: string) =>
    setTexts((prev) => ({ ...prev, [l]: { ...prev[l], [field]: value } }));

  // ---------- Save: texts -> photos (one by one) -> publish ----------
  const save = async (publish: boolean) => {
    setMessage(null);
    const textsOk = (["uz", "ru"] as const).some((l) => texts[l].title.trim());
    const problems = [
      ...(categoryId === null ? [t.needCategory] : []),
      ...(!textsOk ? [t.needTexts] : []),
      ...(publish && existing.length + pending.filter((p) => p.status !== "error" || p.prepared).length === 0 ? [t.needPhoto] : []),
    ];
    if (problems.length) { setMessage({ kind: "error", text: problems[0], list: problems.slice(1) }); return; }
    const translations = completeTexts(translate ? texts : { ...texts, [other]: { title: "", description: "" } }, lang);
    try {
      setBusy(t.saving);
      let pid = projectId;
      if (!pid) {
        // New work: the web address is made from the Uzbek title; if it is taken, "-2", "-3", … is added.
        for (const slug of slugCandidates(handle ? `${handle}-${slugFromTitle(translations.uz.title)}` : slugFromTitle(translations.uz.title))) {
          try {
            pid = (await api<{ id: string }>(lang, "POST", "/api/admin/projects", { categoryId, slug, featured, translations })).id;
            break;
          } catch (e) { if (!(e instanceof ApiError && e.code === "slug_taken")) throw e; }
        }
        if (!pid) throw new ApiError(409, "slug_taken", "");
        setProjectId(pid);
        onCreated(pid);
      } else {
        await api(lang, "PATCH", `/api/admin/projects/${pid}`, { categoryId, featured, translations });
      }

      const todo = pending.filter((p) => p.status !== "done");
      let failed = 0;
      for (const [index, item] of todo.entries()) {
        setBusy(t.uploadingN(index + 1, todo.length));
        try {
          let prepared = item.prepared;
          if (!prepared) {
            updatePending(item.key, { status: "preparing", error: undefined });
            prepared = await preparePhoto(item.file);
            updatePending(item.key, { prepared });
          }
          updatePending(item.key, { status: "uploading" });
          await uploadPhoto(lang, pid, prepared, item.upload); // item.upload remembers finished steps for a retry
          updatePending(item.key, { status: "done" });
        } catch (e) {
          failed++;
          const code = e instanceof Error ? e.message : "";
          const text = code === "too_big" ? t.photoTooBig : code === "unreadable" ? t.photoUnreadable : errorText(e);
          updatePending(item.key, { status: "error", error: text });
        }
      }
      setPending((list) => {
        list.filter((p) => p.status === "done").forEach((p) => URL.revokeObjectURL(p.preview));
        return list.filter((p) => p.status !== "done");
      });
      if (failed) { await load(pid, false); setMessage({ kind: "error", text: t.someFailed }); return; }

      if (publish && !published) {
        setBusy(t.publishing);
        try { await api(lang, "POST", `/api/admin/projects/${pid}/publish`); }
        catch (e) {
          await load(pid, false);
          if (e instanceof ApiError && e.code === "publish_blocked") { setMessage({ kind: "error", text: t.cannotPublish, list: e.reasons }); return; }
          throw e;
        }
      }
      await load(pid, false);
      setMessage({ kind: "ok", text: publish || published ? t.savedPublished : t.saved });
    } catch (e) {
      setMessage({ kind: "error", text: errorText(e) });
    } finally {
      setBusy("");
    }
  };

  // ---------- Actions that take effect immediately ----------
  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    setMessage(null); setBusy(t.saving);
    try { await action(); if (projectId) await load(projectId, false); after?.(); }
    catch (e) { setMessage({ kind: "error", text: errorText(e) }); }
    finally { setBusy(""); }
  };
  const move = (index: number, delta: number) => {
    const ids = existing.map((img) => img.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void run(() => api(lang, "PUT", `/api/admin/projects/${projectId}/image-order`, { imageIds: ids }));
  };
  const removeImage = (img: AdminImage) => {
    if (!window.confirm(t.confirmRemovePhoto)) return;
    void run(() => api(lang, "DELETE", `/api/admin/images/${img.id}`));
  };
  const unpublish = () => void run(() => api(lang, "POST", `/api/admin/projects/${projectId}/unpublish`), () => setMessage({ kind: "ok", text: t.saved }));
  const removeWork = () => {
    if (!window.confirm(t.confirmDelete)) return;
    void run(() => api(lang, "DELETE", `/api/admin/projects/${projectId}`), onBack);
  };

  if (loading) return <p className="adm-muted">{t.loading}</p>;

  return (
    <section className="adm-editor">
      <button type="button" className="adm-link" onClick={onBack} disabled={Boolean(busy)}>{t.back}</button>
      <h1 className="adm-h1">{projectId ? t.editWork : t.newWork}</h1>
      {project && <p className={onSite ? "adm-status is-on" : "adm-status is-off"}>{onSite ? t.statusOnSite : t.statusOffSite}</p>}

      <div className="adm-card">
        <h2>{t.step1}</h2>
        <p className="adm-muted">{t.step1Hint}</p>
        <ul className="adm-photos">
          {existing.map((img, index) => {
            const src = thumbUrl(img.variants);
            const complete = imageComplete(img);
            return (
              <li key={img.id} className={img.id === coverId ? "adm-photo is-cover" : "adm-photo"}>
                <div className="adm-photo-img">{src ? <img src={src} alt="" /> : null}</div>
                {!complete && <p className="adm-photo-note is-error">{t.photoBroken}</p>}
                <div className="adm-photo-actions">
                  {img.id === coverId
                    ? <span className="adm-cover-mark">{t.isCover}</span>
                    : <button type="button" onClick={() => void run(() => api(lang, "POST", `/api/admin/images/${img.id}/cover`))} disabled={Boolean(busy)}>★ {t.makeCover}</button>}
                  <span className="adm-photo-row">
                    <button type="button" aria-label={t.moveLeft} onClick={() => move(index, -1)} disabled={Boolean(busy) || index === 0 || (pinned && index <= 1)}>◀</button>
                    <button type="button" aria-label={t.moveRight} onClick={() => move(index, 1)} disabled={Boolean(busy) || index === existing.length - 1 || (pinned && index === 0)}>▶</button>
                    <button type="button" className="adm-danger" onClick={() => removeImage(img)} disabled={Boolean(busy)}>{t.removePhoto}</button>
                  </span>
                </div>
              </li>
            );
          })}
          {pending.map((p) => (
            <li key={p.key} className="adm-photo is-pending">
              <div className="adm-photo-img"><img src={p.preview} alt="" /></div>
              <p className={p.status === "error" ? "adm-photo-note is-error" : "adm-photo-note"}>
                {p.status === "error" ? p.error : p.status === "preparing" ? t.photoPreparing : p.status === "uploading" ? t.photoUploading : p.status === "done" ? t.photoDone : t.photoWaiting}
              </p>
              {(p.status === "waiting" || p.status === "error") && (
                <div className="adm-photo-actions"><button type="button" className="adm-danger" onClick={() => removePending(p.key)} disabled={Boolean(busy)}>{t.removePhoto}</button></div>
              )}
            </li>
          ))}
        </ul>
        <label className="adm-btn adm-btn-wide adm-pick">
          {t.pickPhotos}
          {/* JPEG/PNG/WebP only: iPhones then hand over a JPEG instead of HEIC automatically. */}
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => addFiles(e.target.files)} disabled={Boolean(busy)} />
        </label>
      </div>

      <div className="adm-card">
        <h2>{t.step2}</h2>
        <div className="adm-cats" role="radiogroup" aria-label={t.step2}>
          {categories.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={categoryId === c.id} className={categoryId === c.id ? "adm-cat is-active" : "adm-cat"} onClick={() => setCategoryId(c.id)} disabled={Boolean(busy)}>
              {c.names[lang] ?? c.slug}
            </button>
          ))}
        </div>
      </div>

      <div className="adm-card">
        <h2>{t.step3}</h2>
        <p className="adm-muted">{t.oneLanguageHint}</p>
        {(translate ? [lang, other] : [lang]).map((l: AdminLang) => (
          <fieldset key={l} className="adm-fieldset" disabled={Boolean(busy)}>
            <legend>{l === "uz" ? t.uzBlock : t.ruBlock}</legend>
            <label>{t.titleLabel}
              <input value={texts[l].title} maxLength={200} placeholder={l === "uz" ? t.titlePh : t.titlePhRu} onChange={(e) => setText(l, "title", e.target.value)} lang={l} />
            </label>
            <label>{t.descLabel}
              <textarea value={texts[l].description} maxLength={2000} rows={3} placeholder={l === "uz" ? t.descPh : t.descPhRu} onChange={(e) => setText(l, "description", e.target.value)} lang={l} />
            </label>
          </fieldset>
        ))}
        <button type="button" className="adm-link" onClick={() => setTranslate(!translate)} disabled={Boolean(busy)}>{translate ? t.removeTranslation : t.addTranslation}</button>
        <label className="adm-check">
          <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} disabled={Boolean(busy)} />
          {t.featured}
        </label>
      </div>

      {message && (
        <div className={message.kind === "ok" ? "adm-message is-ok" : "adm-message is-error"} role={message.kind === "ok" ? "status" : "alert"}>
          <p>{message.text}</p>
          {message.list && message.list.length > 0 && <ul>{message.list.map((m) => <li key={m}>{m}</li>)}</ul>}
        </div>
      )}

      <div className="adm-actions">
        {published ? (
          <>
            <button type="button" className="adm-btn adm-btn-primary adm-btn-wide" onClick={() => void save(false)} disabled={Boolean(busy)}>{t.save}</button>
            <button type="button" className="adm-btn adm-btn-wide" onClick={unpublish} disabled={Boolean(busy)}>{t.unpublish}</button>
          </>
        ) : (
          <>
            <button type="button" className="adm-btn adm-btn-primary adm-btn-wide" onClick={() => void save(true)} disabled={Boolean(busy)}>{t.savePublish}</button>
            <button type="button" className="adm-btn adm-btn-wide" onClick={() => void save(false)} disabled={Boolean(busy)}>{t.saveOnly}</button>
          </>
        )}
        {projectId && <button type="button" className="adm-link adm-danger" onClick={removeWork} disabled={Boolean(busy)}>{t.deleteWork}</button>}
      </div>

      {busy && <div className="adm-busy" role="status" aria-live="polite"><p>{busy}</p></div>}
    </section>
  );
}
