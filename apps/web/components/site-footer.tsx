import Link from "next/link";
import type { Locale } from "@/lib/content";
import { copy, getContactLinks } from "@/lib/content";

export function SiteFooter({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const links = getContactLinks();
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <Link href={`/${locale}`} className="wordmark footer-mark">USTA<span>®</span></Link>
        <p>{t.footerLine}</p>
        <div className="footer-links">
          {links.phone && <a href={links.phone}>{t.phone}</a>}
          {links.telegram && <a href={links.telegram} target="_blank" rel="noreferrer">{t.telegram}</a>}
          {links.whatsapp && <a href={links.whatsapp} target="_blank" rel="noreferrer">{t.whatsapp}</a>}
          <Link href={`/${locale}/projects`}>{t.nav.projects}</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} USTA</span>
        <span>{t.footerLocation}</span>
        <span className="demo-disclaimer">{t.demoNotice}</span>
      </div>
    </footer>
  );
}
