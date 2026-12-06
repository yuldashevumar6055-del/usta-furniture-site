"use client";

// The animated home page. The server page (app/[locale]/page.tsx) passes the language, the works, categories and
// contact links; everything here is presentation and animation. The 3D show at the top plays by itself.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { dirOf, type Locale, type SiteCopy } from "@/lib/content";
import type { HomeCopy } from "./texts";
import { LanguageSwitcher } from "../language-switcher";
import { buildShowTimeline, createStage } from "./models";

const AssemblyScene = dynamic(() => import("./assembly-scene"), { ssr: false });

export interface HomePhoto { src: string; srcSet?: string; alt: string; ratio: string }
export interface HomeWork extends HomePhoto { title: string; kind: string; href: string }
export interface HomeData {
  logo: string;
  /** Background of the 3D show (the palette's darkest colour). */
  night: string;
  texts: HomeCopy;
  copy: SiteCopy;
  works: HomeWork[];
  /** The big picture in "about". */
  aboutPhoto: HomePhoto | null;
  craft: HomePhoto[];
  contacts: { phone: string; phoneLabel: string; telegram: string; telegramLabel: string; whatsapp: string };
  /** Top of the page: "3d" — the furniture show; "photo" — `heroPhoto` (the workshop's best work) on a dark screen. */
  hero: "3d" | "photo";
  heroPhoto: HomePhoto | null;
  /** Where this site's pages live: "/uz" for the main site, "/uz/w/name" for a workshop profile. */
  base: string;
  /** Workshop profile: the contact form sends the inquiry to the workshop's own inbox in its admin panel (this address).
   * Without it (main site) the message opens in WhatsApp or Telegram as before. */
  inquiryUrl?: string;
  /** Languages this site is shown in (the language switcher offers only these). */
  languages?: Locale[];
}

/** Wording of the form when it sends the inquiry itself (workshop profiles). */
const SEND_TEXTS: Record<Locale, { send: string; sending: string; note: string; sent: string; failed: string }> = {
  uz: { send: "Yuborish", sending: "Yuborilmoqda…", note: "Xabaringiz ustaxonaga yuboriladi, ular siz bilan bog‘lanadi.", sent: "Rahmat! Xabaringiz yuborildi, ustaxona tez orada bog‘lanadi.", failed: "Yuborib bo‘lmadi. Birozdan keyin qayta urinib ko‘ring." },
  ru: { send: "Отправить", sending: "Отправляем…", note: "Сообщение уйдёт мастерской, она свяжется с вами.", sent: "Спасибо! Сообщение отправлено, мастерская скоро свяжется с вами.", failed: "Не удалось отправить. Попробуйте ещё раз чуть позже." },
  en: { send: "Send", sending: "Sending…", note: "Your message goes to the workshop; they will contact you.", sent: "Thank you! Your message was sent; the workshop will contact you soon.", failed: "Could not send. Please try again a little later." },
  ar: { send: "إرسال", sending: "جارٍ الإرسال…", note: "ستصل رسالتك إلى الورشة وستتواصل معك.", sent: "شكرًا! تم إرسال رسالتك وستتواصل معك الورشة قريبًا.", failed: "تعذّر الإرسال. حاول مرة أخرى بعد قليل." },
};

const pad = (n: number) => String(n).padStart(2, "0");

function Photo({ photo, sizes, eager = false }: { photo: HomePhoto; sizes: string; eager?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={photo.src} srcSet={photo.srcSet} sizes={photo.srcSet ? sizes : undefined} alt={photo.alt} loading={eager ? "eager" : "lazy"} decoding="async" />;
}

export function Experience({ locale, data }: { locale: Locale; data: HomeData }) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useMemo(createStage, []);
  const [ready, setReady] = useState(false);
  const [mountScene, setMountScene] = useState(false);
  const [sceneOn, setSceneOn] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const send = SEND_TEXTS[locale];
  const { contacts, logo, texts: t, copy: c } = data;
  const photoHero = data.hero === "photo";
  // The giant name at the bottom of the page: sized for up to 4 letters, a longer name is scaled down to fit the width.
  const letters = [...logo].map((ch) => (ch === " " ? "\u00a0" : ch));
  const wordmarkStyle = letters.length > 4 ? { ["--fit" as string]: 4 / letters.length } : undefined;

  // The heading and buttons must not wait for WebGL: start the 3D room only after the first paint, when the browser is
  // idle, and lift the loader after at most 1.4 s even if the room is still being built (it fades in when ready).
  // With a photo at the top there is no 3D scene to wait for.
  useEffect(() => {
    if (photoHero) { setReady(true); return; }
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const start = () => setMountScene(true);
    const useIdle = typeof w.requestIdleCallback === "function";
    const idle = useIdle ? w.requestIdleCallback!(start, { timeout: 1200 }) : window.setTimeout(start, 400);
    const id = window.setTimeout(() => setReady(true), 1400);
    return () => { window.clearTimeout(id); if (useIdle) w.cancelIdleCallback?.(idle); else window.clearTimeout(idle); };
  }, [photoHero]);

  // The furniture show plays by itself as soon as the scene is ready: the visitor does not have to scroll to make it move.
  useEffect(() => {
    const el = root.current;
    if (!ready || !el) return;
    const q = gsap.utils.selector(el);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (photoHero) {
      // Only the heading rises in; there is no furniture show to play.
      const ctx = gsap.context(() => {
        gsap.fromTo(".px-intro .px-line > span", { yPercent: 115 }, { yPercent: 0, duration: reduce ? 0 : 1.5, ease: "expo.out", stagger: 0.12, delay: 0.2 });
        gsap.fromTo(".px-intro-actions", { autoAlpha: 0 }, { autoAlpha: 1, duration: reduce ? 0 : 1.2, delay: 0.8 });
      }, root);
      return () => ctx.revert();
    }

    const { tl, marks } = buildShowTimeline(stage);
    const pieces = q(".px-piece");
    marks.forEach((m, i) => {
      tl.fromTo(pieces[i], { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: "power2.out" }, m.start + 0.2);
      tl.to(pieces[i], { autoAlpha: 0, y: -14, duration: 0.5, ease: "power2.in" }, m.end - 0.7);
    });
    const counter = q(".px-ruler-count")[0] as HTMLElement, fill = q(".px-ruler-fill")[0] as HTMLElement;
    const showBuilt = () => {
      // progress of the whole room, not of one piece
      const built = stage.models.reduce((sum, m) => sum + m.built, 0) / stage.models.length;
      counter.textContent = String(Math.round(built * 100)).padStart(3, "0");
      fill.style.transform = `scaleY(${built})`;
    };
    tl.eventCallback("onUpdate", showBuilt);

    const ctx = gsap.context(() => {
      gsap.to(stage.fx, { intro: 1, duration: 2.8, ease: "power3.out" });
      gsap.fromTo(".px-intro .px-line > span", { yPercent: 115 }, { yPercent: 0, duration: 1.5, ease: "expo.out", stagger: 0.12, delay: 0.35 });
      gsap.fromTo(".px-intro-actions, .px-ruler", { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.4, delay: 1.1 });
    }, root);

    // Visitors who asked for less motion get the finished room, without the loop.
    if (reduce) { tl.seek(marks[marks.length - 1].end - 0.5).pause(); showBuilt(); }
    else tl.play(0);    return () => { tl.kill(); ctx.revert(); };
  }, [ready, stage, photoHero]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let lenis: Lenis | null = null;
    const raf = (time: number) => lenis?.raf(time * 1000);
    if (!reduce) {
      lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1 });
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);
      (window as unknown as { __lenis?: Lenis }).__lenis = lenis;
    }
    // Links to a place on this page scroll smoothly; links to other pages are left alone.
    const onAnchor = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
      if (!a || !el.contains(a)) return;
      const target = a.getAttribute("href")!;
      if (target.length < 2) return;
      e.preventDefault();
      if (lenis) lenis.scrollTo(target, { duration: 1.6 });
      else document.querySelector(target)?.scrollIntoView();
    };
    el.addEventListener("click", onAnchor);

    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(el);

      // ---- page chrome ----
      gsap.to(q(".px-progress"), { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } });

      if (reduce) return;

      // ---- 2. About ----
      gsap.to(q(".px-statement .w"), { opacity: 1, stagger: 0.1, ease: "none", scrollTrigger: { trigger: q(".px-statement")[0], start: "top 82%", end: "bottom 48%", scrub: 0.6 } });
      q(".px-parallax").forEach((frame) => {
        gsap.fromTo(frame.querySelector("img"), { yPercent: -9 }, { yPercent: 9, ease: "none", scrollTrigger: { trigger: frame, start: "top bottom", end: "bottom top", scrub: true } });
      });
      q(".px-rise").forEach((node) => {
        gsap.from(node, { y: 44, autoAlpha: 0, duration: 1.2, ease: "power3.out", scrollTrigger: { trigger: node, start: "top 88%" } });
      });

      // ---- 3. Works: the frame opens from its centre while the photo drifts slower than the page ----
      q(".px-work").forEach((work) => {
        const frame = work.querySelector(".px-work-frame"), photo = work.querySelector("img");
        gsap.fromTo(frame, { clipPath: "inset(16% 11% 16% 11%)" }, { clipPath: "inset(0% 0% 0% 0%)", ease: "power2.out", scrollTrigger: { trigger: work, start: "top 92%", end: "top 38%", scrub: 0.8 } });
        gsap.fromTo(photo, { scale: 1.22, yPercent: -5 }, { scale: 1.04, yPercent: 5, ease: "none", scrollTrigger: { trigger: work, start: "top bottom", end: "bottom top", scrub: true } });
      });

      // ---- 4. Craft: the line grows with the reader; the photo on the left follows the active step ----
      gsap.to(q(".px-steps-line i"), { scaleY: 1, ease: "none", scrollTrigger: { trigger: q(".px-craft-steps")[0], start: "top 62%", end: "bottom 62%", scrub: 0.5 } });
      const shots = q(".px-craft-shot");
      q(".px-craft-step").forEach((step, i) => {
        ScrollTrigger.create({
          trigger: step, start: "top 62%", end: "bottom 62%",
          onToggle: (s) => {
            step.classList.toggle("is-on", s.isActive || s.progress === 1);
            if (s.isActive) shots.forEach((shot, n) => shot.classList.toggle("is-on", n === i));
          },
        });
      });

      // ---- 5. Contact ----
      gsap.to(q(".px-wordmark span"), { y: 0, stagger: 0.08, duration: 1.1, ease: "expo.out", scrollTrigger: { trigger: q(".px-wordmark")[0], start: "top 94%" } });
    }, el);

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh);
    return () => {
      window.removeEventListener("load", refresh);
      el.removeEventListener("click", onAnchor);
      ctx.revert();
      gsap.ticker.remove(raf);
      lenis?.destroy();
    };
  }, [stage]);

  // Main site: as the old inquiry form, nothing is sent by the site; the message opens in WhatsApp or Telegram.
  // Workshop profile: the inquiry is sent to the workshop's own inbox (its admin panel shows it).
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const message = String(form.get("message") ?? "").trim();
    if (!name || !phone || !message) { setError(t.formRequired); return; }
    if (data.inquiryUrl) {
      if (sending) return;
      setSending(true);
      const body = { clientRequestId: crypto.randomUUID(), name, phone, message, lang: locale, website: String(form.get("website") ?? "") };
      fetch(data.inquiryUrl, { method: "POST", headers: { "content-type": "application/json", "x-lang": locale === "uz" ? "uz" : "ru" }, body: JSON.stringify(body) })
        .then(async (res) => {
          if (res.ok) { setSent(true); formEl.reset(); return; }
          const answer = (await res.json().catch(() => ({}))) as { message?: string; errors?: { message?: string }[] };
          setError(answer.errors?.map((x) => x.message).filter(Boolean).join(" ") || answer.message || send.failed);
        })
        .catch(() => setError(send.failed))
        .finally(() => setSending(false));
      return;
    }
    const text = encodeURIComponent(`${name}\n${phone}\n${message}`);
    const url = contacts.whatsapp
      ? `${contacts.whatsapp}?text=${text}`
      : contacts.telegram ? `https://t.me/share/url?url=${encodeURIComponent(window.location.origin)}&text=${text}` : "";
    if (!url) { setError(c.contactMissing); return; }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const contactItems: { label: string; value: string; href: string }[] = [];
  if (contacts.phone) contactItems.push({ label: c.phone, value: contacts.phoneLabel, href: contacts.phone });
  if (contacts.telegram) contactItems.push({ label: c.telegram, value: contacts.telegramLabel, href: contacts.telegram });
  if (contacts.whatsapp) contactItems.push({ label: c.whatsapp, value: "WhatsApp", href: contacts.whatsapp });

  const projectsHref = `${data.base}/projects`;
  const navItems: [string, string][] = [["#about", t.nav.about], ["#craft", t.nav.craft], ["#contact", c.nav.contact]];

  return (
    <div className={`px${ready ? " is-ready" : ""}`} ref={root}>
      <div className="px-loader" aria-hidden="true"><span>{logo}</span><i /></div>
      <div className="px-progress" aria-hidden="true" />

      <header className="px-header">
        <a className="px-logo" href="#top" aria-label={c.nav.home}>{logo}</a>
        <nav className="px-nav" aria-label={t.menu}>{navItems.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
        <div className="px-header-right">
          <LanguageSwitcher locale={locale} className="px-langs" locales={data.languages} />
          <Link className="px-header-projects" href={projectsHref}>{t.nav.works}</Link>
        </div>
      </header>

      <main>
        {/* 1. Self-playing furniture show, one screen high */}
        <section className="px-hero" id="top" aria-label={t.heroLine1 + " " + t.heroLine2}>
          <div className="px-stage">
            {photoHero
              ? <div className="px-canvas px-hero-photo">{data.heroPhoto && <Photo photo={data.heroPhoto} sizes="100vw" eager />}</div>
              : <div className={`px-canvas${sceneOn ? " is-on" : ""}`}>
                  {mountScene && <AssemblyScene night={data.night} stage={stage} unit={t.mm} rtl={dirOf(locale) === "rtl"} onReady={() => { setReady(true); setSceneOn(true); }} />}
                </div>}
            <div className="px-vignette" aria-hidden="true" />

            <div className="px-intro">
              <h1>
                <span className="px-line"><span>{t.heroLine1}</span></span>
                <span className="px-line"><span><em>{t.heroLine2}</em></span></span>
              </h1>
              <div className="px-intro-actions">
                <Link className="px-btn px-btn-brass" href={projectsHref}>{t.seeWorks}</Link>
                <a className="px-link" href="#contact">{t.discuss}</a>
              </div>
            </div>

            {/* name of the piece being assembled right now */}
            {!photoHero && <ol className="px-pieces">
              {t.pieces.map((p, i) => (
                <li className="px-piece" key={p.name}>
                  <span className="px-mono">{pad(i + 1)} / {pad(t.pieces.length)}</span>
                  <p className="px-piece-name">{p.name}</p>
                </li>
              ))}
            </ol>}

            {!photoHero && <div className="px-ruler px-mono" aria-hidden="true">
              <span className="px-ruler-label">{t.rulerLabel}</span>
              <div className="px-ruler-scale"><i className="px-ruler-fill" /></div>
              <span><b className="px-ruler-count">000</b> %</span>
            </div>}
          </div>
        </section>

        {/* 2. About */}
        <section className="px-about" id="about" aria-label={t.aboutLabel}>
          <div className="px-wrap">
            <p className="px-label px-mono"><span>01</span>{t.aboutLabel}</p>
            <p className="px-statement">{c.introText.split(" ").map((w, i) => <span className="w" key={i}>{w} </span>)}</p>
            <div className="px-about-grid">
              {data.aboutPhoto && <figure className="px-about-photo px-parallax"><Photo photo={data.aboutPhoto} sizes="(max-width: 860px) calc(100vw - 36px), 60vw" /></figure>}
              <div className="px-about-side">
                <p className="px-rise">{t.aboutSide}</p>
                <dl className="px-stats">
                  {t.stats.map((s) => <div className="px-rise" key={s.text}><dt>{s.n}</dt><dd>{s.text}</dd></div>)}
                </dl>
                <ul className="px-reasons">{t.reasons.map((r) => <li className="px-rise" key={r}>{r}</li>)}</ul>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Featured works. A new workshop has none yet: the section appears with the first published work. */}
        {data.works.length > 0 && (
          <section className="px-works" id="works" aria-label={t.worksLabel}>
            <div className="px-wrap">
              <div className="px-head">
                <p className="px-label px-mono"><span>02</span>{t.worksLabel}</p>
                <h2>{t.worksTitle} <em>{t.worksTitleEm}</em></h2>
              </div>
              <div className="px-works-grid">
                {data.works.map((w, i) => (
                  <article className="px-work" key={w.href}>
                    <Link href={w.href}>
                      <div className="px-work-frame" style={{ ["--ar" as string]: w.ratio }}><Photo photo={w} sizes="(max-width: 860px) calc(100vw - 36px), 60vw" /></div>
                      <div className="px-work-cap">
                        <span className="px-mono">{pad(i + 1)}</span>
                        <h3>{w.title}</h3>
                        <span className="px-mono">{w.kind}</span>
                      </div>
                    </Link>
                  </article>
                ))}
              </div>
              <Link className="px-btn px-btn-dark px-works-all" href={projectsHref}>{c.allProjects}</Link>
            </div>
          </section>
        )}

        {/* 4. Craft */}
        <section className="px-craft" id="craft" aria-label={t.craftLabel}>
          <div className="px-wrap px-craft-grid">
            <div className="px-craft-side">
              <p className="px-label px-mono"><span>{data.works.length ? "03" : "02"}</span>{t.craftLabel}</p>
              <h2>{t.craftTitle} <em>{t.craftTitleEm}</em></h2>
              {data.craft.length > 0 && (
                <div className="px-craft-shots" aria-hidden="true">
                  {data.craft.map((p, i) => <img className={`px-craft-shot${i === 0 ? " is-on" : ""}`} key={p.src} loading="lazy" src={p.src} srcSet={p.srcSet} sizes="420px" alt="" />)}
                </div>
              )}
            </div>
            <ol className="px-craft-steps">
              <li className="px-steps-line" aria-hidden="true"><i /></li>
              {c.steps.map((title, i) => (
                <li className="px-craft-step" key={title}>
                  <span className="px-mono">{pad(i + 1)}</span>
                  <h3>{title}</h3>
                  <p>{t.craftSteps[i]}</p>
                  {data.craft[i] && <div className="px-craft-inline"><Photo photo={data.craft[i]} sizes="100vw" /></div>}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 5. Contact */}
        <section className="px-contact" id="contact" aria-label={t.contactLabel}>
          <div className="px-wrap">
            <p className="px-label px-mono"><span>{data.works.length ? "04" : "03"}</span>{t.contactLabel}</p>
            <div className="px-contact-grid">
              <div>
                <h2>{c.contactTitle}</h2>
                <p className="px-contact-text">{c.contactText}</p>
                {contactItems.length > 0
                  ? (
                    <ul className="px-contact-list px-mono">
                      {contactItems.map((item) => (
                        <li key={item.label}>
                          <span>{item.label}</span>
                          <a href={item.href} {...(item.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>{item.value}</a>
                        </li>
                      ))}
                    </ul>
                  )
                  : !data.inquiryUrl && <p className="px-form-note">{c.contactMissing}</p>}
              </div>
              <form className="px-form" onSubmit={submit}>
                <label><span>{c.formName}</span><input name="name" autoComplete="name" maxLength={100} required /></label>
                <label><span>{c.formPhone}</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={32} required /></label>
                <label><span>{c.formMessage}</span><textarea name="message" rows={3} maxLength={2000} required /></label>
                {/* Left empty by people; bots that fill every field are ignored by the server. */}
                {data.inquiryUrl && <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="px-trap" />}
                {error && <p className="px-form-error" role="alert">{error}</p>}
                {sent && <p className="px-form-note" role="status">{send.sent}</p>}
                <button className="px-btn px-btn-brass" type="submit" disabled={sending}>{data.inquiryUrl ? (sending ? send.sending : send.send) : c.formSend}</button>
                <p className="px-form-note">{data.inquiryUrl ? send.note : t.formNote}</p>
              </form>
            </div>
            <div className="px-wordmark" aria-hidden="true" style={wordmarkStyle}>{letters.map((letter, i) => <span key={i}>{letter}</span>)}</div>
            <div className="px-foot px-mono"><span>© {new Date().getFullYear()} {logo}</span><span>{c.footerLocation}</span><a href="#top">{t.top}</a></div>
          </div>
        </section>
      </main>
    </div>
  );
}
