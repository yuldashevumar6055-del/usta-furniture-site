"use client";

import { useState, type FormEvent } from "react";
import { brand } from "@/lib/brand";
import type { Locale } from "@/lib/content";
import { copy, getContactLinks } from "@/lib/content";

export function InquiryForm({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const links = getContactLinks(brand.contacts);
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const message = String(form.get("message") ?? "").trim();
    if (!name || !phone || !message) {
      setError(t.formRequired);
      return;
    }
    const text = encodeURIComponent(`${name}\n${phone}\n${message}`);
    const url = links.whatsapp
      ? `${links.whatsapp}?text=${text}`
      : links.telegram
        ? `https://t.me/share/url?url=${encodeURIComponent(window.location.origin)}&text=${text}`
        : "";
    if (!url) {
      setError(t.contactMissing);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }
  return (
    <form className="inquiry-form" onSubmit={submit}>
      <label>{t.formName}<input name="name" autoComplete="name" maxLength={100} required /></label>
      <label>{t.formPhone}<input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={32} required /></label>
      <label>{t.formMessage}<textarea name="message" rows={3} maxLength={2000} required /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-dark" type="submit">{t.formSend}</button>
      <p className="form-hint">{t.formHint}</p>
    </form>
  );
}
