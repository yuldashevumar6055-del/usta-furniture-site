import Link from "next/link";
import { brand } from "@/lib/brand";
import type { Locale } from "@/lib/content";
import { copy, getContactLinks } from "@/lib/content";

export function SiteFooter({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const links = getContactLinks();
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <Link href={`/${locale}`} className="wordmark footer-mark">{brand.logo}</Link>
        <p>{t.footerLine}</p>
        <div className="footer-links">
          {links.phone && <a href={links.phone}>{t.phone}</a>}
          {links.telegram && <a href={links.telegram} target="_blank" rel="noreferrer">{t.telegram}</a>}
          {links.whatsapp && <a href={links.whatsapp} target="_blank" rel="noreferrer">{t.whatsapp}</a>}
          <Link href={`/${locale}/projects`}>{t.nav.projects}</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} {brand.logo}</span>
        <span>{t.footerLocation}</span>
      </div>
    </footer>
  );
}
