import type { Locale } from "@/lib/content";
import { copy, getContactLinks } from "@/lib/content";
import Link from "next/link";
import { getBrand } from "@/lib/site-brand";
import { siteBase } from "@/lib/site-path";

export async function ContactActions({ locale, compact = false, handle }: { locale: Locale; compact?: boolean; handle?: string }) {
  const t = copy[locale];
  const links = getContactLinks((await getBrand(handle)).contacts);
  const items: { label: string; value: string; href: string }[] = [];
  if (links.phone) items.push({ label: t.phone, value: links.phoneLabel, href: links.phone });
  if (links.telegram) items.push({ label: t.telegram, value: links.telegramLabel, href: links.telegram });
  if (links.whatsapp) items.push({ label: t.whatsapp, value: "WhatsApp", href: links.whatsapp });
  // A workshop profile always has its contact form (the inquiry goes to the workshop's admin panel).
  if (!items.length && handle) return <div className={compact ? "contact-actions is-compact" : "contact-actions"}><Link href={`${siteBase(locale, handle)}#contact`}><small>{t.contactLabel}</small><span>{t.startProject}</span></Link></div>;
  if (!items.length) return <p className={compact ? "contact-missing is-compact" : "contact-missing"}>{t.contactMissing}</p>;
  return (
    <div className={compact ? "contact-actions is-compact" : "contact-actions"}>
      {items.map((item) => <a key={item.label} href={item.href} target={item.href.startsWith("http") ? "_blank" : undefined} rel={item.href.startsWith("http") ? "noreferrer" : undefined}><small>{item.label}</small><span>{item.value}</span></a>)}
    </div>
  );
}
