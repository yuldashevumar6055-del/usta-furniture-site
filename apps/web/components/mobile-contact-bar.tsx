import type { Locale } from "@/lib/content";
import { copy, getContactLinks } from "@/lib/content";

// Phone-only bar fixed to the bottom of the screen (hidden on wider screens by CSS).
// Shows only the contact links the owner configured; renders nothing when none are set.
export function MobileContactBar({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const links = getContactLinks();
  const items: { label: string; href: string; external: boolean }[] = [];
  if (links.phone) items.push({ label: t.phone, href: links.phone, external: false });
  if (links.whatsapp) items.push({ label: t.whatsapp, href: links.whatsapp, external: true });
  if (links.telegram) items.push({ label: t.telegram, href: links.telegram, external: true });
  if (!items.length) return null;
  return (
    <>
      <div className="mobile-contact-spacer" aria-hidden="true" />
      <nav className="mobile-contact-bar" aria-label={t.nav.contact}>
        {items.map((item) => (
          <a key={item.label} href={item.href} {...(item.external ? { target: "_blank", rel: "noreferrer" } : {})}>{item.label}</a>
        ))}
      </nav>
    </>
  );
}
