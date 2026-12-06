# USTA — furniture workshop portfolio and platform

A bilingual (Uzbek / Russian, plus English and Arabic) portfolio website for a furniture workshop, which also works
as a small platform: other workshops open their own page, add their works from a phone and receive inquiries.

- **Public site** — animated home page with a self-assembling 3D room, a catalog of works filtered by category,
  project pages, a contact form that opens WhatsApp or Telegram, and a directory of workshops (`/uz/w`).
- **Admin panel** — a phone-first panel: add a work with photos in three steps, publish or hide it, site settings
  (name, contacts, colours, font, texts), categories, client messages, a trash with 30-day restore.
- **Platform** — workshops register at `/join`, get a page at `/uz/w/<name>` and their own login with a recovery
  code; the site owner approves, blocks or helps them; Telegram notices for new workshops and their inquiries.

## Stack

| Part | Technology |
|---|---|
| Website | Next.js 15 (App Router), React 19, TypeScript, three.js / react-three-fiber, GSAP, Lenis — hosted on Vercel |
| API and admin panel | One Cloudflare Worker codebase (`apps/api`) deployed twice: `usta-admin` (panel + admin API) and `usta-api` (public, read-only API) |
| Data | Cloudflare D1 (SQLite) with SQL migrations in `migrations/`; photos in Cloudflare R2 |
| Admin UI | React, bundled with esbuild (`scripts/build-admin.mjs`) and served by the admin Worker |
| Tests | Node's built-in test runner with an SQLite stand-in for D1 |

```
apps/web      Next.js website (and the admin UI source in components/admin)
apps/api      Cloudflare Worker: public + admin API, auth, uploads, Telegram, backups
packages/     shared code
migrations/   D1 schema migrations
scripts/      admin build, local dev server, Cloudflare config, new-client copy, checks
tests/        unit, core and static tests
docs/         setup guides (Cloudflare, admin panel, new client)
```

## Run it locally

Requires Node.js 22 or newer.

```bash
npm install
npm --prefix apps/web install

# Website with the built-in sample works (no backend needed)
npm run web:dev                 # http://localhost:3000

# Admin panel with a local API and a local SQLite database
npm run admin:api               # prints a http://localhost:3000/admin#token=... link
npm run web:dev                 # in a second terminal, then open that link
```

Checks:

```bash
npm test                        # all Node tests
npm run web:typecheck
npm run web:build
npm run check:secrets           # fails if a secret-looking value is committed
```

## Deploy

The website deploys from `main` on Vercel. The Workers and database are set up once with the steps in
[`docs/CLOUDFLARE.md`](docs/CLOUDFLARE.md) (D1 database, R2 buckets, secrets), then updated with:

```bash
npm run cf:migrate              # when migrations/ has new files
npm run cf:deploy               # builds the admin panel and deploys both Workers
```

Secrets (admin password hash, Telegram bot token and chat ids) live only in Cloudflare
(`wrangler secret put ...`) and in an untracked `.dev.vars` for local work; `.dev.vars.example` lists the names.
Nothing secret is stored in this repository.

To make a copy of the site for another workshop, see [`docs/NEW-CLIENT.md`](docs/NEW-CLIENT.md).

## License

[MIT](LICENSE)
