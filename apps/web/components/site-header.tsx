"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Locale } from "@/lib/content";
import { copy } from "@/lib/content";
import { PROFILE_LOCALES, siteBase } from "@/lib/site-path";
import { LanguageSwitcher } from "./language-switcher";

/** `handle`: on a workshop profile, every link stays inside that profile. */
export function SiteHeader({ locale, logo, overlay = false, handle }: { locale: Locale; logo: string; overlay?: boolean; handle?: string }) {
  const base = siteBase(locale, handle);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const t = copy[locale];
  // The transparent header over the hero turns into a solid sticky bar once the page is scrolled.
  useEffect(() => {
    if (!overlay) return;
    const update = () => setScrolled(window.scrollY > 40);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [overlay]);
  const className = ["site-header", overlay && "site-header-overlay", overlay && (scrolled || open) && "is-scrolled"].filter(Boolean).join(" ");
  return (
    <header className={className}>
      <div className="header-inner">
        <Link href={base} className="wordmark" aria-label={t.nav.home}>{logo}</Link>
        <button className="menu-toggle" type="button" aria-expanded={open} aria-controls="primary-navigation" aria-label={open ? t.menuClose : t.menuOpen} onClick={() => setOpen(!open)}>
          <span className={open ? "menu-icon is-open" : "menu-icon"} aria-hidden="true"><i /><i /></span>
        </button>
        <nav id="primary-navigation" className={open ? "primary-nav is-open" : "primary-nav"} aria-label={t.navLabel}>
          <Link href={`${base}/projects`} onClick={() => setOpen(false)}>{t.nav.projects}</Link>
          <Link href={`${base}#about`} onClick={() => setOpen(false)}>{t.nav.about}</Link>
          <Link href={`${base}#contact`} onClick={() => setOpen(false)}>{t.nav.contact}</Link>
        </nav>
        <LanguageSwitcher locale={locale} locales={handle ? PROFILE_LOCALES : undefined} />
        <Link className="header-cta" href={`${base}#contact`}>{t.startProject}</Link>
      </div>
    </header>
  );
}
