# Furniture portfolio frontend

The bilingual Next.js site lives in `apps/web`. From the repository root:

```sh
npm run web:dev
npm run web:typecheck
npm run web:build
```

The site is available at `/uz` and `/ru`; `/` redirects to the remembered or
browser language (Uzbek by default). The catalog shows the workshop's real
projects (`lib/content.ts`). Photos in `public/images/projects` are public copies
of the owner's phone photos: re-encoded to WebP (max 2000 px) with all metadata
removed. The originals are not stored in this repository. Project titles and
descriptions were written from what each photo shows and should be checked by
the owner.

The workshop's name, facts, contacts, colours and own texts are in `brand/brand.json`, the icon in `brand/icon.svg`.
What the owner saves in the admin panel ("Site settings") wins over them when `SITE_API_URL` is set.
How to set the site up for another workshop: [`docs/NEW-CLIENT.md`](../../docs/NEW-CLIENT.md).

Contacts can also be set at build/dev time; these settings win over `brand.json`:

- `NEXT_PUBLIC_CONTACT_PHONE` — phone number used for the call link.
- `NEXT_PUBLIC_TELEGRAM_URL` — a `https://t.me/<username>` link.
- `NEXT_PUBLIC_WHATSAPP_URL` — a `https://wa.me/<digits>` link.

Without contacts in either place, the site does not show contact links. The inquiry form
opens a prepared message for the visitor to review and send; it does not submit
to the backend or send messages automatically.
