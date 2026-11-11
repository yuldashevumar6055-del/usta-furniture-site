# Furniture portfolio frontend

The bilingual Next.js site lives in `apps/web`. From the repository root:

```sh
npm run web:dev
npm run web:typecheck
npm run web:build
```

The site is available at `/uz` and `/ru`; `/` redirects to Uzbek. The catalog,
project details, translations, and illustrations currently use fictional sample
content. The illustrations are concepts, not photographs or completed client
work. Replace these with approved project information and private originals
before launch; publish only separately prepared public images.

Optional public contact links can be configured at build/dev time:

- `NEXT_PUBLIC_CONTACT_PHONE` — phone number used for the call link.
- `NEXT_PUBLIC_TELEGRAM_URL` — a `https://t.me/<username>` link.
- `NEXT_PUBLIC_WHATSAPP_URL` — a `https://wa.me/<digits>` link.

Without these values, the site does not show contact links. The inquiry form
opens a prepared message for the visitor to review and send; it does not submit
to the backend or send messages automatically.
