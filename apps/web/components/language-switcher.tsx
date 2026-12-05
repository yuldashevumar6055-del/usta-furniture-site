"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { copy, LOCALE_NAMES, LOCALES, type Locale } from "@/lib/content";

/** Remembers the visitor's choice, so the bare "/" brings them back to it (see middleware.ts). */
export const rememberLocale = (locale: Locale) => {
  document.cookie = `usta_locale=${locale}; path=/; max-age=31536000; samesite=lax`;
};

const LOCALE_PREFIX = new RegExp(`^/(${LOCALES.join("|")})(?=/|$)`);

/** UZ · RU · EN · AR: the same page in another language. `className` lets the home page use its own styling. */
export function LanguageSwitcher({ locale, className = "language-switch", locales = LOCALES }: { locale: Locale; className?: string; locales?: readonly Locale[] }) {
  const pathname = usePathname();
  const path = pathname.replace(LOCALE_PREFIX, "");
  return (
    <div className={className} role="group" aria-label={copy[locale].chooseLanguage}>
      {locales.map((nextLocale) => (
        <Link
          href={`/${nextLocale}${path}`}
          key={nextLocale}
          hrefLang={nextLocale}
          lang={nextLocale}
          title={LOCALE_NAMES[nextLocale]}
          onClick={() => rememberLocale(nextLocale)}
          aria-current={locale === nextLocale ? "true" : undefined}
          className={locale === nextLocale ? "is-current" : ""}
        >
          {nextLocale.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}
