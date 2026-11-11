"use client";

import Link from "next/link";
import { useState } from "react";
import type { Locale } from "@/lib/content";
import { copy } from "@/lib/content";
import { LanguageSwitcher } from "./language-switcher";

export function SiteHeader({ locale, overlay = false }: { locale: Locale; overlay?: boolean }) {
  const [open, setOpen] = useState(false);
  const t = copy[locale];
  return (
    <header className={overlay ? "site-header site-header-overlay" : "site-header"}>
      <div className="header-inner">
        <Link href={`/${locale}`} className="wordmark" aria-label={t.nav.home}>USTA<span>®</span></Link>
        <button className="menu-toggle" type="button" aria-expanded={open} aria-controls="primary-navigation" aria-label={locale === "uz" ? (open ? "Menyuni yopish" : "Menyuni ochish") : (open ? "Закрыть меню" : "Открыть меню")} onClick={() => setOpen(!open)}>
          <span className={open ? "menu-icon is-open" : "menu-icon"} aria-hidden="true"><i /><i /></span>
        </button>
        <nav id="primary-navigation" className={open ? "primary-nav is-open" : "primary-nav"} aria-label={locale === "uz" ? "Asosiy navigatsiya" : "Основная навигация"}>
          <Link href={`/${locale}/projects`} onClick={() => setOpen(false)}>{t.nav.projects}</Link>
          <Link href={`/${locale}/projects`} onClick={() => setOpen(false)}>{t.nav.categories}</Link>
          <Link href={`/${locale}#about`} onClick={() => setOpen(false)}>{t.nav.about}</Link>
          <Link href={`/${locale}#contact`} onClick={() => setOpen(false)}>{t.nav.contact}</Link>
        </nav>
        <LanguageSwitcher locale={locale} />
        <Link className="header-cta" href={`/${locale}#contact`}>{t.startProject}</Link>
      </div>
    </header>
  );
}
