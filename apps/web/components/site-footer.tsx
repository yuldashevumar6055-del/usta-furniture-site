import Link from "next/link";
import type { Locale } from "@/lib/content";
import { getContactLinks, siteCopy } from "@/lib/content";
import { getBrand } from "@/lib/site-brand";
import { siteBase } from "@/lib/site-path";

export async function SiteFooter({ locale, handle }: { locale: Locale; handle?: string }) {
  const brand = await getBrand(handle);
  const base = siteBase(locale, handle);
  const t = siteCopy(locale, brand);
  const links = getContactLinks(brand.contacts);
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <Link href={base} className="wordmark footer-mark">{brand.logo}</Link>
        <p>{t.footerLine}</p>
        <div className="footer-links">
          {links.phone && <a href={links.phone}>{t.phone}</a>}
          {links.telegram && <a href={links.telegram} target="_blank" rel="noreferrer">{t.telegram}</a>}
          {links.whatsapp && <a href={links.whatsapp} target="_blank" rel="noreferrer">{t.whatsapp}</a>}
          <Link href={`${base}/projects`}>{t.nav.projects}</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} {brand.logo}</span>
        <span>{t.footerLocation}</span>
      </div>
    </footer>
  );
}
