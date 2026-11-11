"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Locale } from "@/lib/content";

export function LanguageSwitcher({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const path = pathname.replace(/^\/(uz|ru)(?=\/|$)/, "");
  return (
    <div className="language-switch" aria-label={locale === "uz" ? "Tilni tanlang" : "Выберите язык"}>
      {(["uz", "ru"] as const).map((nextLocale) => (
        <Link
          href={`/${nextLocale}${path}`}
          key={nextLocale}
          onClick={() => { document.cookie = `usta_locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`; }}
          aria-current={locale === nextLocale ? "true" : undefined}
          className={locale === nextLocale ? "is-current" : ""}
        >
          {nextLocale.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}
