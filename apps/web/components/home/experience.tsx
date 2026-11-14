"use client";

// The animated home page. The server page (app/[locale]/page.tsx) passes the language, the works, categories and
// contact links; everything here is presentation and scroll animation.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { copy, type Locale } from "@/lib/content";
import { homeTexts } from "./texts";
import { buildAssemblyTimeline, createStage } from "./sideboard";

const AssemblyScene = dynamic(() => import("./assembly-scene"), { ssr: false });

export interface HomePhoto { src: string; srcSet?: string; alt: string; ratio: string }
export interface HomeWork extends HomePhoto { title: string; kind: string; href: string }
export interface HomeCategory extends HomePhoto { title: string; href: string }
export interface HomeData {
  works: HomeWork[];
  categories: HomeCategory[];
  craft: HomePhoto[];
  gallery: HomePhoto[][];
  contacts: { phone: string; phoneLabel: string; telegram: string; telegramLabel: string; whatsapp: string };
}

// When each assembly caption is on screen, in timeline units (see buildAssemblyTimeline).
const STEP_TIMES = [[13, 39.5], [41, 55.5], [56.5, 68.5], [69.5, 81], [81.5, 87.5]];

// The assembly finishes at HOLD_FROM of the hero scroll; the rest (more than one full screen of scrolling)
// keeps the finished piece on screen, so the page does not rush on the moment the last part lands.
const HOLD_FROM = 0.84;

const pad = (n: number) => String(n).padStart(2, "0");

function Photo({ photo, sizes, eager = false }: { photo: HomePhoto; sizes: string; eager?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={photo.src} srcSet={photo.srcSet} sizes={photo.srcSet ? sizes : undefined} alt={photo.alt} loading={eager ? "eager" : "lazy"} decoding="async" />;
}

export function Experience({ locale, data }: { locale: Locale; data: HomeData }) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useMemo(createStage, []);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const t = homeTexts[locale];
  const c = copy[locale];
  const other: Locale = locale === "uz" ? "ru" : "uz";
  const { contacts } = data;

  // If WebGL never starts, do not leave the visitor behind the loader.
  useEffect(() => { const id = window.setTimeout(() => setReady(true), 7000); return () => window.clearTimeout(id); }, []);

  useEffect(() => {
    if (!ready) return;
    const ctx = gsap.context(() => {
      gsap.to(stage.fx, { intro: 1, duration: 2.8, ease: "power3.out" });
      gsap.fromTo(".px-intro .px-line > span", { yPercent: 115 }, { yPercent: 0, duration: 1.5, ease: "expo.out", stagger: 0.12, delay: 0.35 });
      gsap.fromTo(".px-intro-meta, .px-cue > span, .px-ruler", { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.4, delay: 1.1 });
    }, root);
    return () => ctx.revert();
  }, [ready, stage]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let lenis: Lenis | null = null;
    const raf = (time: number) => lenis?.raf(time * 1000);
    if (!reduce) {
      lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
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
      const stageEl = q(".px-stage")[0] as HTMLElement;
      const counter = q(".px-ruler-count")[0] as HTMLElement;
      const fill = q(".px-ruler-fill")[0] as HTMLElement;

      // ---- 1. Hero: one timeline of 100 units, scrubbed by the scroll through the tall hero section ----
      const tl = buildAssemblyTimeline(stage);
      tl.to(q(".px-intro"), { autoAlpha: 0, yPercent: -12, duration: 7, ease: "power2.in" }, 2.5);
      tl.to(q(".px-cue"), { autoAlpha: 0, duration: 3 }, 2);
      q(".px-step").forEach((step, i) => {
        const [from, to] = STEP_TIMES[i];
        tl.fromTo(step, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 2.4, ease: "power2.out" }, from);
        tl.to(step, { autoAlpha: 0, y: -22, duration: 1.8, ease: "power2.in" }, to - 1.8);
      });
      tl.fromTo(q(".px-final > *"), { autoAlpha: 0, y: 36 }, { autoAlpha: 1, y: 0, duration: 3.6, stagger: 0.9, ease: "power3.out" }, 91.5);

      const apply = (v: number) => {
        const p = Math.min(1, v / HOLD_FROM);
        tl.progress(p);
        stageEl.style.setProperty("--dawn", stage.fx.light.toFixed(3));
        const built = Math.min(1, Math.max(0, (p * 100 - 12) / 76));
        counter.textContent = String(Math.round(built * 100)).padStart(3, "0");
        fill.style.transform = `scaleY(${built})`;
      };
      const proxy = { v: 0 };
      gsap.to(proxy, {
        v: 1, ease: "none", onUpdate: () => apply(proxy.v),
        scrollTrigger: { trigger: q(".px-hero")[0], start: "top top", end: "bottom bottom", scrub: reduce ? true : 0.8 },
      });
      apply(0);

      // ---- page chrome ----
      gsap.to(q(".px-progress"), { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } });
      const header = q(".px-header")[0];
      ScrollTrigger.create({
        trigger: q(".px-about")[0], start: "top 60%", end: "max",
        onUpdate: (s) => header.classList.toggle("is-hidden", s.direction === 1),
        onLeaveBack: () => header.classList.remove("is-hidden"),
      });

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

      const mm = gsap.matchMedia();
      // ---- 4. Categories: vertical scroll moves the track sideways (desktop). Phones swipe natively. ----
      mm.add("(min-width: 861px)", () => {
        const track = q(".px-cats-track")[0] as HTMLElement;
        const distance = () => Math.max(0, track.scrollWidth - window.innerWidth);
        gsap.timeline({ scrollTrigger: { trigger: q(".px-cats")[0], start: "top top", end: () => "+=" + distance(), scrub: 0.8, pin: true, invalidateOnRefresh: true } })
          .to(track, { x: () => -distance(), ease: "none" }, 0)
          .to(q(".px-cats-bar i"), { scaleX: 1, ease: "none" }, 0);
        // ---- 6. Gallery: the middle column travels against the outer two ----
        q(".px-gallery-col").forEach((col, i) => {
          gsap.fromTo(col, { yPercent: i === 1 ? -9 : 5 }, { yPercent: i === 1 ? 5 : -7, ease: "none", scrollTrigger: { trigger: q(".px-gallery-grid")[0], start: "top bottom", end: "bottom top", scrub: true } });
        });
      });

      // ---- 5. Craft: the line grows with the reader; the photo on the left follows the active step ----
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

      // ---- 7. Contact ----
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

  // Same behaviour as the old inquiry form: nothing is sent by the site; the message opens in WhatsApp or Telegram.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const message = String(form.get("message") ?? "").trim();
    if (!name || !phone || !message) { setError(t.formRequired); return; }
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

  const navItems: [string, string][] = [["#about", t.nav.about], ["#works", t.nav.works], ["#categories", t.nav.categories], ["#craft", t.nav.craft], ["#gallery", t.nav.gallery]];
  const stats = [
    { n: t.stats.since, text: t.stats.sinceText },
    { n: t.stats.projects, text: t.stats.projectsText },
    { n: String(data.categories.length), text: t.stats.areasText },
  ];

  return (
    <div className={`px${ready ? " is-ready" : ""}`} ref={root}>
      <div className="px-loader" aria-hidden="true"><span>USTA</span><i /></div>
      <div className="px-progress" aria-hidden="true" />

      <header className="px-header">
        <a className="px-logo" href="#top" aria-label={c.nav.home}>USTA</a>
        <nav className="px-nav" aria-label={t.menu}>{navItems.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
        <div className="px-header-right">
          <Link className="px-lang" href={`/${other}`} hrefLang={other} onClick={() => { document.cookie = `usta_locale=${other}; path=/; max-age=31536000; samesite=lax`; }}>{other.toUpperCase()}</Link>
          <a className="px-header-cta" href="#contact">{c.startProject}</a>
        </div>
      </header>

      <main>
        {/* 1. Cinematic assembly */}
        <section className="px-hero" id="top" aria-label={t.heroLine1 + " " + t.heroLine2}>
          <div className="px-stage">
            <div className="px-canvas"><AssemblyScene stage={stage} unit={t.mm} onReady={() => setReady(true)} /></div>
            <div className="px-vignette" aria-hidden="true" />

            <div className="px-intro">
              <p className="px-intro-meta px-mono">{t.meta}</p>
              <h1>
                <span className="px-line"><span>{t.heroLine1}</span></span>
                <span className="px-line"><span><em>{t.heroLine2}</em></span></span>
              </h1>
            </div>
            <p className="px-cue px-mono" aria-hidden="true"><span><i />{t.cue}</span></p>

            <ol className="px-step-list">
              {t.steps.map((s, i) => (
                <li className="px-step" key={s.title}>
                  <span className="px-mono">{pad(i + 1)} / {pad(t.steps.length)}</span>
                  <h2>{s.title}</h2>
                  <p>{s.spec}</p>
                </li>
              ))}
            </ol>

            <div className="px-ruler px-mono" aria-hidden="true">
              <span className="px-ruler-label">{t.rulerLabel}</span>
              <div className="px-ruler-scale"><i className="px-ruler-fill" /></div>
              <span><b className="px-ruler-count">000</b> %</span>
            </div>

            <div className="px-final">
              <p className="px-mono">{t.finalCaption}</p>
              <h2>{t.finalTitle} <em>{t.finalTitleEm}</em></h2>
              <div className="px-final-actions">
                <a className="px-btn px-btn-dark" href="#works">{t.seeWorks}</a>
                <a className="px-link" href="#contact">{t.discuss}</a>
              </div>
            </div>
          </div>
        </section>

        {/* 2. About */}
        <section className="px-about" id="about" aria-label={t.aboutLabel}>
          <div className="px-wrap">
            <p className="px-label px-mono"><span>01</span>{t.aboutLabel}</p>
            <p className="px-statement">{c.introText.split(" ").map((w, i) => <span className="w" key={i}>{w} </span>)}</p>
            <div className="px-about-grid">
              {data.gallery[0]?.[0] && <figure className="px-about-photo px-parallax"><Photo photo={data.gallery[0][0]} sizes="(max-width: 860px) 100vw, 60vw" /></figure>}
              <div className="px-about-side">
                <p className="px-rise">{t.aboutSide}</p>
                <dl className="px-stats">
                  {stats.map((s) => <div className="px-rise" key={s.text}><dt>{s.n}</dt><dd>{s.text}</dd></div>)}
                </dl>
                <ul className="px-reasons">{t.reasons.map((r) => <li className="px-rise" key={r}>{r}</li>)}</ul>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Featured works */}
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
                    <div className="px-work-frame" style={{ ["--ar" as string]: w.ratio }}><Photo photo={w} sizes="(max-width: 860px) 100vw, 60vw" /></div>
                    <div className="px-work-cap">
                      <span className="px-mono">{pad(i + 1)}</span>
                      <h3>{w.title}</h3>
                      <span className="px-mono">{w.kind}</span>
                    </div>
                  </Link>
                </article>
              ))}
            </div>
            <Link className="px-link px-works-all" href={`/${locale}/projects`}>{c.allProjects}</Link>
          </div>
        </section>

        {/* 4. Categories */}
        <section className="px-cats" id="categories" aria-label={t.categoriesLabel}>
          <div className="px-cats-inner">
            <div className="px-cats-head">
              <div>
                <p className="px-label px-mono"><span>03</span>{t.categoriesLabel}</p>
                <h2>{t.categoriesTitle} <em>{t.categoriesTitleEm}</em></h2>
              </div>
              <p>{t.categoriesText}</p>
            </div>
            <div className="px-cats-scroller">
              <div className="px-cats-track">
                {data.categories.map((cat, i) => (
                  <Link className="px-cat" key={cat.href} href={cat.href}>
                    <div className="px-cat-img"><Photo photo={cat} sizes="(max-width: 860px) 74vw, 26vw" /></div>
                    <div className="px-cat-cap"><span className="px-mono">{pad(i + 1)}</span><h3>{cat.title}</h3></div>
                  </Link>
                ))}
              </div>
            </div>
            <div className="px-cats-bar" aria-hidden="true"><i /></div>
          </div>
        </section>

        {/* 5. Craft */}
        <section className="px-craft" id="craft" aria-label={t.craftLabel}>
          <div className="px-wrap px-craft-grid">
            <div className="px-craft-side">
              <p className="px-label px-mono"><span>04</span>{t.craftLabel}</p>
              <h2>{t.craftTitle} <em>{t.craftTitleEm}</em></h2>
              <div className="px-craft-shots" aria-hidden="true">
                {data.craft.map((p, i) => <img className={`px-craft-shot${i === 0 ? " is-on" : ""}`} key={p.src} loading="lazy" src={p.src} srcSet={p.srcSet} sizes="420px" alt="" />)}
              </div>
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

        {/* 6. Gallery */}
        <section className="px-gallery" id="gallery" aria-label={t.galleryLabel}>
          <div className="px-wrap">
            <div className="px-head">
              <p className="px-label px-mono"><span>05</span>{t.galleryLabel}</p>
              <h2>{t.galleryTitle} <em>{t.galleryTitleEm}</em></h2>
            </div>
          </div>
          <div className="px-gallery-grid">
            {data.gallery.map((col, i) => (
              <div className="px-gallery-col" key={i}>
                {col.map((p) => <figure key={p.src} style={{ aspectRatio: p.ratio }}><Photo photo={p} sizes="(max-width: 860px) 50vw, 33vw" /></figure>)}
              </div>
            ))}
          </div>
        </section>

        {/* 7. Contact */}
        <section className="px-contact" id="contact" aria-label={t.contactLabel}>
          <div className="px-wrap">
            <p className="px-label px-mono"><span>06</span>{t.contactLabel}</p>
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
                  : <p className="px-form-note">{c.contactMissing}</p>}
              </div>
              <form className="px-form" onSubmit={submit}>
                <label><span>{c.formName}</span><input name="name" autoComplete="name" maxLength={100} required /></label>
                <label><span>{c.formPhone}</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={32} required /></label>
                <label><span>{c.formMessage}</span><textarea name="message" rows={3} maxLength={2000} required /></label>
                {error && <p className="px-form-error" role="alert">{error}</p>}
                <button className="px-btn px-btn-brass" type="submit">{c.formSend}</button>
                <p className="px-form-note">{t.formNote}</p>
              </form>
            </div>
            <div className="px-wordmark" aria-hidden="true"><span>U</span><span>S</span><span>T</span><span>A</span></div>
            <div className="px-foot px-mono"><span>© {new Date().getFullYear()} USTA</span><span>{c.footerLocation}</span><a href="#top">{t.top}</a></div>
          </div>
        </section>
      </main>
    </div>
  );
}
