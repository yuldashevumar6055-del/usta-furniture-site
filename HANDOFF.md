# HANDOFF: furniture portfolio website (backend, Phase 4, local development only)

Written 2026-11-10 by the previous AI assistant (Claude) at the owner's request, because of usage limits.
**Nothing here is deployed. No Cloudflare account has been connected. All data in this project is fictional.**

---

## 0. Read this first

* The project is **not finished and not approved for production.** The owner has stated these gates explicitly:
  1. The **frontend (Phase 3) is not approved.** The owner will review the full homepage and portfolio **with real photographs** first. Real photos have not been supplied yet.
  2. **Phase 4 may only be developed locally.** No public deployment, no real customer data, no production uploads, no Cloudflare connection until the security, backup and restoration tests (Levels 0-3 below) all pass **and** the owner approves in writing.
  3. **Never claim a test passed unless it was actually executed.** Section 7 says exactly what was and was not run.
* What exists: a tested domain core (statuses, integrity rules, uploads, multipart, verification, audit, auth, Telegram outbox, backup/restore, Uzbek/Russian admin texts) plus an HTTP API and D1/R2 adapters.
* What does not exist: documentation (`docs/` is empty, no README), the Workers-runtime tests, the Next.js frontend, the admin UI, the browser uploader, several scripts. See section 10.
* Test status: **109 of 109 executed tests pass**, all in plain Node with local stand-ins (not on real Cloudflare infrastructure). See section 7.

---

## 1. Product context

The owner builds a website for their father's **custom furniture workshop** (Uzbekistan). It is a **portfolio and lead-generation site, not a shop.** Customers browse categories and completed projects, then contact the workshop by phone, Telegram or WhatsApp, or by a simple inquiry form (name, phone, short description).

Owner's key requirements (condensed):

* **Languages:** Uzbek (Latin script, default) and Russian; URLs `/uz/` and `/ru/`; a Russian browser is redirected to `/ru` on the first visit; the choice is remembered; hreflang SEO; **more languages must be addable later**; each project has separate Uzbek and Russian title and description (never machine-derived from each other); the admin dashboard also supports both.
* **Admin:** the father manages everything from a **smartphone** (mobile-first, also fine on desktop): add/edit/delete projects, upload many photos, pick category, mark featured.
* **Design:** premium, minimalist; ivory, white, beige, charcoal, black, with a very sparing muted bronze accent; elegant serif typography; full-bleed hero photo with subtle dark overlay; light ivory sections for contrast; compact mobile header and a sticky mobile contact bar; 4:5 portfolio image ratio.
* **Photos:** only the real photos of the workshop. **No stock photography and no AI-generated furniture images** to represent real projects.
* **Costs:** free or very low cost; explain any recurring cost before choosing a paid service. Chosen platform: **Cloudflare** (approved by the owner).
* **Security and reliability:** secrets never in the frontend or in Git; Telegram bot token never exposed; admin login simple on smartphones; never lose an inquiry.

### Owner decisions already made
* **Decision A (single uploads):** R2's SHA-256 check on receipt suffices for initial integrity verification of normal single-upload photos, provided the server independently checks the returned checksum, the stored size matches, the method and timestamp are recorded, and **weekly independent SHA-256 audits** run.
* **Decision B (multipart uploads):** both scheduled and on-demand verification ("Verify now" button in admin). **Do not compute large-file SHA-256 inside a Worker if that exceeds its CPU limit.** A separate verification mechanism must be designed, and its infrastructure and costs **explained to the owner before it is implemented** (not yet done, see section 10).
* A multipart original is **never** "fully integrity-verified" until an **independent SHA-256** verification succeeded.
* A project is **never publicly visible** until its public image variants are generated and verified.
* Admin actions (project create/edit/delete/restore, image uploads, etc.) go to an **audit log**.
* Originals are **private data** (separate private bucket, never public). Public versions always have location metadata removed. Originals: GPS removed by default (lossless), with an explicit "keep exactly as taken" setting.
* Back up **both the D1 database and the R2 images**; document and test restoration of both.
* Keep all test data fictional.

### Phase plan and status
| Phase | Content | Status |
|---|---|---|
| 1 | Requirements and architecture | Done, approved |
| 2 | Structure, wireframes, visual direction | Done, approved |
| 3 | Frontend | **Prototype only** (reference HTML, see section 13). **Not approved. Awaiting real photos.** |
| 4 | Database, image storage, admin | **In progress, local only** (this package) |
| 5 | Testing (responsiveness, security, performance) | Not started |
| 6 | Deployment preparation | Not started. Locked until the owner approves in writing |

---

## 2. Architecture

### Chosen stack (approved)
* **Frontend (planned, not built):** Next.js (App Router) + TypeScript + Tailwind + `next-intl`, run on **Cloudflare Workers via OpenNext** (Cloudflare Pages is only suggested for static exports).
* **Backend (this package):** a TypeScript Worker (`apps/api`), plain `fetch` handler without a web framework.
* **Database:** Cloudflare **D1** (SQLite). **Image storage:** Cloudflare **R2**, in **separate buckets**: `ORIGINALS` (private), `PUBLIC_IMAGES` (served via CDN), `BACKUP` (second copy; the plan is to also keep a copy **outside Cloudflare**).
* **Admin login:** **Cloudflare Access** (free tier; e-mail one-time code, and Google sign-in is the planned one-tap option for phones). The Worker re-verifies the Access JWT on every admin request. A fixed dev-token mode exists for local use only.
* **Notifications:** Telegram Bot API, token as an encrypted Worker secret.
* **Spam protection (planned):** Cloudflare Turnstile + honeypot field (honeypot implemented, Turnstile not).

### Why this shape
* **Workers Free limits** (verified from Cloudflare docs during the session; re-verify before relying on them): 10 ms CPU per request, 100,000 requests per day, 50 subrequests per request. Server-side rendering and password hashing are CPU-heavy, so: public pages are to be cached; admin auth is delegated to Access; **image resizing is done in the browser**; large-file hashing is moved off the Worker.
* **Costs found:** hosting/DB/auth/Telegram are $0 at this scale. R2: first 10 GB free, then about $0.015 per GB-month (the owner keeps all originals, so roughly cents per month for thousands of photos). Possible first paid step: Workers Paid, about $5 per month, if measured CPU needs it. Vercel Pro + Supabase (about $45 per month) was rejected. Re-verify all prices before any purchase.
* **D1 free limits noted:** 5 GB per account, 500 MB per database, 5 million rows read and 100,000 rows written per day (hard stops, not overage billing).

### Code architecture: ports and adapters
Domain code depends only on interfaces in `apps/api/src/ports.ts` (`Db`, `ObjectStore`, `MultipartStore`, `Clock`). Adapters implement them:
* Production: `adapters/d1.ts`, `adapters/r2.ts` (thin wrappers over Cloudflare bindings).
* Tests: `tests/support/sqlite-db.ts` (Node's built-in SQLite, **runs the real migrations**) and `tests/support/memory-store.ts` (in-memory R2 emulation).

`createApp(deps)` in `apps/api/src/index.ts` builds the whole HTTP API from its dependencies; the same function is meant to run in tests (Node) and in the Worker.

### The three separate statuses of an original photo
Stored in three separate DB columns; never merge them.
| Status | Values | Meaning |
|---|---|---|
| `upload_status` | pending, uploading, stored, failed | Object exists in the private bucket with the expected size |
| `integrity_status` (+ `integrity_method`, `integrity_verified_at`) | unverified, transport_checked, verified, failed | Whether the bytes are proven correct, and by which method (`r2_put_sha256`, `md5_parts_etag`, `independent_sha256`) |
| `backup_status` | none, copied, verified, failed | A second copy exists and its re-computed SHA-256 matches |

Rules (enforced in code **and** by DB CHECK constraints):
* Single upload: R2 verifies the declared SHA-256 on receipt, then the server re-reads the object metadata and compares checksum and size -> `verified` via `r2_put_sha256`.
* Multipart upload: R2 cannot verify a whole-file SHA-256 (the Workers multipart API has no hash option; part ETags are MD5; final ETag is a composite). So completion yields at most `transport_checked` (per-part MD5 + composite ETag + size match). It becomes `verified` **only** via `independent_sha256` (a re-hash of the stored object). A verification job is queued automatically on completion.
* `backup_status = verified` requires `integrity_status = verified`.
* "Fully backed up" for a project = every original has upload `stored`, integrity `verified`, backup `verified`.

### Visibility rule
SQL view `project_publishability` computes `ready` = all required locales have non-empty title and description AND at least one image AND every image has every width in `required_variant_widths` (480, 960, 1600) with `status = 'verified'`. View `public_projects` shows only ready, published, non-deleted projects (re-checked on every read, so a later failed variant hides the project). Triggers refuse `published_at` on an unready project (defence in depth).

### Planned image pipeline (browser-side; NOT implemented, only a self-test page exists)
* Public variants: 480, 960, 1600 px (plus 2400 px for the homepage hero), WebP ~80%, with a tiny blur placeholder. Detect WebP support by **testing real `canvas.toBlob()` output** (check `blob.type === "image/webp"`), fall back to JPEG only if genuinely unsupported (the owner explicitly does not want an assumption about Safari).
* Original is uploaded untouched to the private bucket (GPS removal by default, lossless for JPEG; setting for "keep exactly as taken"). Public variants always have metadata removed (re-encoding strips it; the server also rejects any public variant that still contains EXIF/XMP).
* Originals below about 25 MB: one PUT with the SHA-256 supplied (R2 verifies). Larger files: multipart with 8 MiB parts (R2 minimum 5 MiB, all parts except the last equal size), resumable; session state kept in the DB and on the device; sessions expire after 7 days.
* Large photos: decode one at a time, directly to a reduced size where supported, release bitmaps immediately, use a Web Worker/OffscreenCanvas where available, warn above about 50 MP. HEIC: native decode where possible, otherwise a lazily loaded decoder library, otherwise store the original and mark web versions "pending" with a clear bilingual message. Preserving HEIC originals on iPhone may depend on the file-picker `accept` setting (to be tested on real devices).
* Upload reliability: visible per-file progress, wake lock, retry with backoff, resume after interruption, project shows "Fully backed up" only when all three statuses are good.

### Verification mechanism for large files (DESIGN PENDING OWNER REVIEW)
Options identified (none implemented; costs to be re-verified): (a) scheduled/on-demand job on a free CI runner (for example GitHub Actions) that streams originals through the R2 S3 API, hashes, and reports back with a signed request; (b) a Worker on the paid plan with a higher CPU limit (about $5 per month); (c) a small always-on machine. The code is deliberately portable: `runVerificationJob()` takes injectable storage and hash functions, so it runs in tests, in a Node script, or in a paid Worker. `Deps.dispatcher` is intentionally **unset** in production wiring; "Verify now" currently only queues a job.

---

## 3. Directory structure (complete)

```
furniture-site/
├── HANDOFF.md                      this file
├── MANIFEST.sha256                 SHA-256 of every file in this archive (except itself)
├── package.json                    scripts only; NO dependencies yet; no lockfile (see section 11)
├── wrangler.jsonc                  LOCAL-ONLY bindings: no account id, no routes, no remote bindings
├── .gitignore                      excludes .dev.vars, .env*, .wrangler/, backups/, node_modules/, sqlite files
├── .dev.vars.example               FICTIONAL placeholder values only
├── .claude/settings.json           Claude Code deny rules (deploy, login, secrets, remote D1, reading .dev.vars/.env)
├── apps/
│   ├── api/src/
│   │   ├── index.ts                HTTP API (createApp), scheduled jobs (runScheduled), Worker entry
│   │   ├── ports.ts                Db / ObjectStore / MultipartStore / Clock interfaces
│   │   ├── audit.ts                append-only audit log helper (redacts secret-looking keys)
│   │   ├── adapters/d1.ts          D1 -> Db (UNEXECUTED here)
│   │   ├── adapters/r2.ts          R2 -> ObjectStore + MultipartStore (UNEXECUTED here)
│   │   ├── auth/access.ts          Cloudflare Access JWT verification; dev-token mode; startup safety checks
│   │   ├── integrity/rules.ts      composite ETag, single/multipart verification rules
│   │   ├── integrity/verifier.ts   independent SHA-256 job, "Verify now", weekly audit selection
│   │   ├── projects/service.ts     project CRUD, trash/restore/purge, publish checks, public listing
│   │   ├── uploads/images.ts       image registration, single original upload, public variant upload
│   │   ├── uploads/multipart.ts    resumable multipart sessions, completion, expiry, abort
│   │   ├── uploads/validate.ts     format detection, metadata detection, lossless JPEG GPS removal
│   │   ├── telegram/notify.ts      inquiry creation + Telegram outbox with leases, retries, duplicate prevention
│   │   ├── telegram/rate-limit.ts  D1-backed public inquiry rate limit
│   │   ├── http/body.ts            bounded streaming HTTP body readers
│   │   ├── backup/backup.ts        DB export/restore, manifest, consistency check, per-original backup status
│   │   └── jobs/                   EMPTY
│   └── web/                        EMPTY (the Next.js site is not started)
├── packages/shared/src/
│   ├── status.ts                   the three status types and transition rules
│   └── admin-messages.ts           Uzbek + Russian admin and error texts, code-to-message mapping
├── migrations/
│   ├── 0001_core.sql               locales (data-driven languages), categories, projects, translations
│   ├── 0002_images.sql             images (3 statuses + CHECKs), variants, publishability view, publish guards
│   ├── 0003_inquiries.sql          inquiries + Telegram outbox state
│   ├── 0004_ops.sql                audit log (append-only triggers), upload sessions/parts, verification jobs, settings, backup runs
│   └── 0005_inquiry_rate_limits.sql short-lived public inquiry rate-limit buckets
├── scripts/
│   └── check-secrets.mjs           secret scanner (also exercised by a test)
├── tests/
│   ├── unit/    status.test.ts  integrity.test.ts  auth.test.ts  i18n.test.ts
│   ├── core/    database.test.ts  projects.test.ts  uploads.test.ts  multipart.test.ts  telegram.test.ts  backup.test.ts
│   ├── static/  config.test.ts
│   ├── support/ fixtures.ts  memory-store.ts  sqlite-db.ts       (test helpers, fictional data)
│   └── workers/                    EMPTY (Level 1b tests were never written)
├── docs/                           EMPTY (no documentation written yet)
└── reference/frontend-preview/
    ├── furniture-site-preview.html     Phase 3 frontend prototype (UZ/RU), placeholder content
    └── photo-pipeline-selftest.html    on-device photo pipeline self-test (nothing is uploaded)
```

---

## 4. Implemented modules

| Module | File | What it does |
|---|---|---|
| Status rules | `packages/shared/src/status.ts` | Event-based transitions for upload, integrity, backup; multipart cannot reach `verified` except via `independent_sha256` |
| Integrity rules | `apps/api/src/integrity/rules.ts` | `compositeEtag` (matches the worked example in Cloudflare's R2 docs), `verifySingle`, `verifyMultipartTransport` |
| Single upload | `uploads/images.ts` | Register image, upload original with declared SHA-256, independent re-check of stored checksum and size, optional "no GPS" enforcement, audit |
| Public variants | `uploads/images.ts`, `validate.ts` | Format/size/metadata validation, content-hashed keys (`public/img/<sha256>-<width>.<ext>`), R2 checksum verification |
| Multipart | `uploads/multipart.ts` | Init, per-part upload with MD5 check against R2's returned ETag, resume state, completion (transport check only), abort, 7-day expiry cleanup |
| Verification | `integrity/verifier.ts` | Portable independent SHA-256 job, atomic claim, "Verify now" request with de-duplication, weekly audit selection |
| Projects | `projects/service.ts` | Create/update/delete (30-day trash)/restore (returns unpublished)/publish with checks/unpublish/purge (public variants only; originals and DB rows kept)/public listing |
| Audit | `audit.ts` | Append-only log written in the same atomic batch as each change; free-text content is never logged |
| Auth | `auth/access.ts` | RS256 JWT verification (issuer, audience, expiry, not-before, key id, e-mail allow-list; rejects `none`/HS256); dev-token mode forbidden in production by startup checks |
| Telegram/inquiries | `telegram/notify.ts`, `telegram/rate-limit.ts` | Save-first inquiries with idempotency key and honeypot; D1-backed limit of 10 new requests per Cloudflare client IP per 10-minute window; outbox with lease claim, exponential backoff (30 s to 1 h), 429 `retry_after`, "blocked" state for bad token/chat, ambiguity flag for lost replies; token never stored |
| Backup/restore | `backup/backup.ts` | JSON database export, restore into an empty database (projects re-published only after variants exist), object manifest, consistency check (missing, size, hash, backup-missing, orphans), per-original copy and verification, restore of objects with SHA-256 checks |
| Admin texts | `packages/shared/src/admin-messages.ts` | Uzbek (Latin, with oʻ gʻ and tutuq ʼ) and Russian texts; every backend error code mapped |
| HTTP API | `apps/api/src/index.ts`, `apps/api/src/http/body.ts` | Public: `GET /health`, `POST /api/public/inquiries`, `GET /api/public/projects`. Admin (authenticated): projects, images, originals, multipart, variants, verify, audit. JSON bodies and uploads are bounded and validated; list limits are finite; admin responses use `Cache-Control: no-store` |
| Scheduled | `index.ts` `runScheduled` | Outbox retry, stale session expiry, audit queueing, trash purge |
| Migrations | `migrations/*.sql` | Five migrations; run by the tests on an empty database |
| Guardrails | `.claude/settings.json`, `scripts/check-secrets.mjs`, `wrangler.jsonc` | Local-only config, secret scanning, deny rules |

---

## 5. Data model highlights
* Languages are **data** (`locales` table, `is_required` flag): adding a language = inserting a row plus a messages file; no schema change. Currently `uz` and `ru`, both required for publishing.
* Translations in `project_translations` / `category_translations` (one row per locale).
* `images` has the three status columns with CHECK constraints (details in section 2).
* `audit_log` is append-only (UPDATE and DELETE are blocked by triggers).
* `inquiries.client_request_id` is UNIQUE (idempotency).

---

## 6. Environment of the recorded results
* Linux sandbox, **Node.js v22.23.4**, npm 10.9.9. **No network access, nothing was installed.**
* Tests use Node's built-in test runner (`node --test`), built-in `node:sqlite`, and Node's built-in TypeScript type stripping (`--experimental-strip-types`, so only "erasable" TypeScript syntax is used; imports carry the `.ts` extension).
* **Never executed on Windows 11**, never executed against workerd/Miniflare, never executed against Cloudflare.

---

## 7. Actual test results

All numbers below come from commands actually run in this session (final run on 2026-11-10).

| Command | Tests | Pass | Fail |
|---|---|---|---|
| `npm run test:level0` | 30 | 30 | 0 |
| `npm run test:level1a` | 79 | 79 | 0 |
| `npm test` (everything) | **109** | **109** | **0** |
| `node scripts/check-secrets.mjs` | | "No secrets found." | |

Per file: unit: `status` 11, `integrity` 5, `auth` 9, `i18n` 5. core: `database` 10, `projects` 11, `uploads` 12, `multipart` 14, `telegram` 16, `backup` 9. static: `config` 7.

### Level definitions (as agreed with the owner, with the honest split made during implementation)
| Level | Meaning | Status |
|---|---|---|
| 0 | Pure-logic unit tests | **Executed, passing (30)** |
| 1a | Domain tests against local stand-ins: SQLite running the real migrations + in-memory R2 emulation + fake Telegram `fetch` | **Executed, passing (79 incl. 7 static config/secret tests)** |
| 1b | Tests inside the real Workers runtime (workerd) with local D1/R2 bindings (`@cloudflare/vitest-pool-workers`) | **NOT written, NOT run** |
| 2 | Manual test through the running local API (upload, kill connection mid-upload, stop fake Telegram) | **NOT done** |
| 3 | Restore drill: back up, destroy local state, restore, consistency check, corruption detection | **Partly done:** the full drill exists as an **in-memory test** (`backup.test.ts`, "FULL RESTORE DRILL") and passes. The on-disk script (`scripts/restore-drill.ts`) was **not written**, and the drill was **not** run on real files or on workerd |
| 4 | Separate Cloudflare dev account | **Forbidden until the owner approves in writing** |

**Levels 0-3 must all pass before any Cloudflare account is connected. They have NOT all passed yet** (1b and 2 not done, 3 partial).

### What testing found during development (so you can trust the history)
* **Real code bug, fixed:** the "cannot publish an unready project" database guard also blocked **restoring** a published project from backup (its photos were not yet restored). `restoreDatabase` now inserts projects unpublished and re-publishes only after variants exist; projects that fail the guard are returned in `unpublished`.
* Several **test-side** mistakes were fixed without weakening assertions: wrong quoting in package scripts; passing a `Headers` object instead of `{ headers }` in auth tests; two backup tests accidentally passing an empty backup store; an over-greedy regex in the i18n error-code scan (now uses exact patterns). No assertion was removed or loosened.

---

## 8. Which tests use mocks and which use real infrastructure

**No test uses real infrastructure.** No test touches Cloudflare, the network, a real R2 bucket, a real D1 database, real Telegram, real Cloudflare Access, or any real photo.

| Test file | What is real | What is mocked / emulated |
|---|---|---|
| `unit/status`, `unit/integrity` | Real code; `compositeEtag` checked against the example in Cloudflare's docs; real Node crypto | Nothing |
| `unit/auth` | Real RSA keys generated with WebCrypto; real RS256 signing and verification | The key set (JWKS) is injected; no call to Cloudflare Access; claims layout is **assumed** |
| `unit/i18n` | Real dictionaries; scans real source files | Nothing |
| `core/database` | **Real migrations** run on Node's built-in SQLite (a faithful SQLite engine, but not D1) | D1 is replaced by `node:sqlite` |
| `core/projects`, `core/uploads`, `core/multipart`, `core/backup` | Real domain code and real SQL | R2 replaced by `tests/support/memory-store.ts`, which **emulates documented R2 behaviour** (put with SHA-256 rejects a mismatch; multipart ETags; 5 MiB part rule). **The real R2 failure mode on a checksum mismatch is unverified.** All photo bytes are synthetic |
| `core/telegram` | Real code, real SQL | `fetch` is a scripted fake (200, 429, 500, 401, network error, timeout); no Telegram call; token is fictional |
| `static/config` | Reads the real project files; runs the real secret scanner | Nothing |

Selected HTTP routes in `apps/api/src/index.ts` are exercised through `createApp` and real `Request` objects by `tests/unit/http.test.ts`. The Workers entry, Cloudflare adapters, and real D1/R2 behavior remain untested.

---

## 9. Known bugs and limitations

### Confirmed bugs (reproduced with a throwaway probe; not fixed)
1. **Audit entries for non-existent targets.** `deleteProject` / `updateProject` / `restoreProject` write an audit row even when no project matched the id (the UPDATE changes 0 rows but the audit statement still runs). Fix: check `changes` and skip or reject.
2. **Variant upload with a malformed checksum throws.** `uploadVariant` with an empty or wrong-length `sha256` reaches `markFailed`, which inserts that value into `image_variants` and violates `CHECK (length(sha256) = 64)`, so the call **throws** (the API would return HTTP 500) instead of returning a clean error code. Fix: validate the checksum format first and return a code such as `checksum_invalid` (also add Uzbek and Russian messages, which the i18n test will demand).

### Broken or missing package scripts
* `test:level1b` references `vitest.workers.config.ts`, which does not exist.
* `drill:restore` references `scripts/restore-drill.ts`, which does not exist.
* `dev` and `db:migrate:local` need Wrangler (not installed) and were never run; `dev` also expects a local fake Telegram server (`scripts/fake-telegram.mjs`, not written) at `http://localhost:8788`.

### Security and robustness gaps
* HTTP tests now cover bounded body reading, request validation, pagination, inquiry rate limiting/idempotency and generic admin errors, but do not cover every route or real Workers/D1/R2 behavior.
* **CSRF remains unverified.** The application verifies `cf-access-jwt-assertion`; it does not read an Access cookie. The local-only `wrangler.jsonc` has no Access application or route configuration, so it cannot establish whether Access cookie-authenticated browser requests can reach bodyless admin POST actions. Do not rely on the current deployment model until the actual Access configuration and browser behavior are checked.
* The public inquiry limit is per Cloudflare-provided `cf-connecting-ip`; it is not a distributed bot defense. A distributed attacker can use many source IPs, and Turnstile is still not implemented.

### HTTP API hardening applied locally (Stage 1)
* JSON bodies are streamed with actual byte counting; `Content-Length` is an early rejection hint only. Inquiry JSON is capped at 16 KiB, admin project JSON at 256 KiB, and image-registration/multipart-init JSON at 4 KiB. JSON endpoints require `application/json`, reject malformed JSON and non-object values, and validate allowed fields before calling services.
* At most 10 project translations are accepted per request (at most 12 statements for project creation including the project and audit rows). Originals are capped at 100 MiB overall; single-request originals at 25 MiB; multipart parts at 16 MiB; public variants remain capped at 3 MiB. Existing image signature, metadata, checksum and multipart verification logic remains in place.
* Public-project pagination is 1–60 (default 24); audit pagination is 1–200 (default 100). Invalid, repeated and unknown query parameters are rejected. Service functions also clamp invalid internal limits to bounded defaults.
* New inquiry requests are limited to 10 per Cloudflare client IP per fixed 10-minute window using D1, with hashed identifiers retained for no more than 20 minutes. Existing request IDs remain idempotent; retries do not retrigger Telegram sends. This does not replace Turnstile or mitigate distributed sources.
* Admin responses set `Cache-Control: no-store`; unexpected exceptions return generic responses. Background outbox failures are logged by error class only.

Before deciding on CSRF enforcement, inspect the real Access application: verify that every admin API path is protected, determine how the browser's Access session cookie results in `cf-access-jwt-assertion` at the Worker, and test cross-site form POSTs against `/api/admin/projects/:id/{restore,publish,unpublish}` and `/api/admin/images/:id/{complete,verify}`. The app has no CORS/OPTIONS handler or Origin validation. If Access cookie-authenticated requests reach these endpoints, require and validate same-origin `Origin` (or an equally strong CSRF token) on every state-changing admin request, then test same-origin, cross-origin, absent and `null` Origin cases. JSON routes now reject form content types, but the bodyless POST actions remain relevant.
* `index.ts` `build()` sets **no `dispatcher`**: in a real deployment "Verify now" and upload-completion jobs would stay `queued` forever (intentional until the verification infrastructure is decided).
* No weekly D1 export or R2-to-second-location copy job exists yet; `runScheduled` does not call backup functions. `backupAllObjects` and `exportDatabase` are library functions only. Exporting a large D1 inside a Worker may exceed the free CPU limit.
* `restoreDatabase` requires an empty target and uses the project's own JSON format; it is **not** the official D1 export. The owner also wants the official Wrangler D1 export documented as the primary disaster-recovery path (not written).
* The audit log has no retention/purge process (append-only by design).
* GPS removal is lossless for **JPEG EXIF only**; GPS in XMP is detected (`xmpGps`) but not removed; HEIC and other formats are not handled.
* Multipart part-1 GPS check only looks at the first part.

### Unverified assumptions (verify against official docs / real runtime before relying on them)
* R2 `put(..., { sha256 })`: accepts a hex string; exact failure behaviour on mismatch; `checksums.sha256` returned as an `ArrayBuffer` (the adapter converts to hex).
* R2 multipart through the Workers binding: `resumeMultipartUpload` usage pattern, equal-size and 5 MiB rules at completion.
* Cloudflare Access: certs URL `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, JWT claims (`iss`, `aud` as array, `email`), header name `cf-access-jwt-assertion`.
* `node:crypto` MD5 and `Buffer` under `nodejs_compat` in workerd.
* `.claude/settings.json` deny-rule syntax: the test only checks that the strings are present, not that Claude Code interprets them. Verify with Claude Code's permissions view.
* Everything about CPU usage on Workers Free (never measured).
* Windows: `npm test` glob quoting, `scripts/check-secrets.mjs` path handling (it derives the root from `import.meta.url` pathname, which would break on paths with spaces or percent-encoded characters; use `fileURLToPath`).
* Node version: developed on v22.23.4. `node:sqlite` is experimental; the exact minimum Node version that runs it without a flag was not verified. `import.meta.dirname` needs Node 20.11 or newer.
* Real-device behaviour (50 MP photos, HEIC on iPhone and Samsung, Safari WebP encoding) is untested; the self-test page exists for that.

### Other limitations
* The in-memory store is the only "R2" the tests have seen.
* No performance, load, or accessibility testing.
* Uzbek texts were written by the AI and need native-speaker review.

---

## 10. Incomplete features (not started unless noted)
1. **Documentation:** `README.md`, `docs/01..11` (Windows setup, architecture, OpenAPI spec, data model, uploads and verification, Telegram, backup and restore runbook, security, local testing, "connecting Cloudflare" (locked), verification infrastructure and costs). The owner explicitly asked for a detailed README with step-by-step **Windows 11** instructions and an API specification. **None written.** `CLAUDE.md` (project rules for Claude Code) not written.
2. **Level 1b tests** (`tests/workers/`, `vitest.workers.config.ts`): not written. Must at least confirm R2 SHA-256 mismatch behaviour, D1 batch atomicity, multipart rules and migrations on workerd.
3. **Level 2 manual test procedure** and **Level 3 on-disk restore drill** (`scripts/restore-drill.ts`, a disk-based object store for it).
4. Scripts: `fake-telegram.mjs`, `seed-placeholder.mjs`, `verify-originals.mjs` (portable verifier runner), `backup-local.mjs`.
5. **Complete HTTP API tests** (all route flows, localized error messages and upload flows through HTTP); current request-validation, pagination, rate-limit and response-hardening tests are partial. The two bug fixes above also remain.
6. **Verification infrastructure for large files:** design and cost explanation for the owner (required **before** implementing), the runner, the dispatcher, the admin "Verify now" wiring.
7. **Backups in production shape:** weekly automated D1 backup, second-location copy of originals, manual "Download backup" in admin, documented and **tested** restore of both D1 and R2, plus a weekly health check that alerts via Telegram.
8. **Browser uploader:** WebP feature detection, multi-size generation, wake lock, retry/resume, per-file progress, large-photo handling, HEIC fallback, GPS removal for JPEG originals.
9. **Admin UI** (mobile-first, UZ/RU, status badges for the three statuses, "Verify now", trash, audit view, settings for brand, contacts, texts, photo-metadata policy).
10. **Public frontend in Next.js** (port of the prototype after the owner approves the design with real photos), `next-intl`, locale routing, hreflang, caching, structured data.
11. Turnstile and verified CSRF protection. Bounded HTTP bodies, basic schema validation, pagination bounds and per-IP inquiry rate limiting were added in Stage 1; CSRF remains pending Access configuration review.
12. Settings screen so brand, contacts and map link are not hardcoded (a `settings` table exists, no code uses it).
13. Production wiring that was deliberately **not** done: no deployment, no Cloudflare account, no domain, no real secrets.

---

## 11. Exact commands: install and run tests

The tests need **no dependency installation** (`package.json` has no dependencies; there is **no lockfile** because nothing was ever installed, the sandbox had no network). They need only **Node.js**.

### Windows 11 (PowerShell)
```powershell
# 1. Node.js (developed on v22.23.4; use a current LTS of 22.x or newer). Package id not verified:
winget install OpenJS.NodeJS.LTS
# Close and reopen PowerShell, then:
node -v

# 2. Unzip somewhere simple (avoid OneDrive/Desktop/Documents)
Expand-Archive -Path .\furniture-site-handoff.zip -DestinationPath C:\dev
cd C:\dev\furniture-site

# 3. Run the tests
npm test                  # expect: tests 109, pass 109, fail 0
npm run test:level0       # expect: tests 30, pass 30
npm run test:level1a      # expect: tests 79, pass 79
npm run check:secrets     # expect: No secrets found.
```

### Linux / macOS
```bash
unzip furniture-site-handoff.zip && cd furniture-site
node -v
npm test
```

### Run a single test file
```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning --test tests/core/backup.test.ts
```

### Verify the archive contents
```bash
# Linux/macOS (from the folder that contains MANIFEST.sha256 after unzipping)
sha256sum -c MANIFEST.sha256
```
```powershell
# Windows PowerShell: compare hashes manually
Get-FileHash .\HANDOFF.md -Algorithm SHA256
```

### Later (NOT run yet; needs internet; will create `package-lock.json`, commit it)
```bash
npm run setup:cloudflare-tools   # installs wrangler, vitest, @cloudflare/vitest-pool-workers, typescript, @cloudflare/workers-types
```
Note: `vitest` and `@cloudflare/vitest-pool-workers` must be compatible versions; check the official Cloudflare Vitest-integration docs when installing. **Do not run `wrangler login`, `wrangler deploy` or anything with `--remote`.**

---

## 12. Rules for whoever continues
* Keep every test file as it is; fix code, not tests, unless a test itself is wrong, and then say so openly. Do not weaken assertions.
* Never put real tokens, account ids, database ids, bucket names, customer data or real photos into the repository. `.dev.vars` stays untracked. `tests/static/config.test.ts` fails the build if `wrangler.jsonc` gains an account id, a route, a `"remote": true` binding or an id-looking value.
* Do not claim a test passed unless you ran it and read the output.
* Verify Cloudflare limits and prices only from **official Cloudflare documentation** (the owner insisted).
* Ask the owner before implementing the large-file verification infrastructure (explain infrastructure and cost first).

### Suggested order of work
1. Write `README.md` and `docs/` (Windows 11 steps first).
2. Fix the two confirmed bugs; add API-level tests through `createApp` (works in plain Node with the existing stand-ins).
3. Write Level 1b tests (needs network for `npm install`) and confirm the unverified R2/D1/Access assumptions.
4. Write the on-disk restore drill and the missing scripts; run Levels 0-3 and report honestly.
5. Present the verification-infrastructure options and costs to the owner; implement the chosen one.
6. Only after the owner approves in writing: Cloudflare **development** account (never production), browser uploader, admin UI, frontend port with real photos.

---

## 13. Frontend reference (Phase 3 prototype)
`reference/frontend-preview/furniture-site-preview.html` is a self-contained prototype (hash routes such as `#uz-portfolio`; production will use `/uz/...`). It has Uzbek/Russian switching, hero with dark overlay (tonal placeholder instead of a photo), dark and ivory sections, category index, featured projects (dark section, kept for comparison with real photos), 4:5 cards, project gallery, about, contact, inquiry form (validation only, sends nothing), compact mobile menu and sticky contact bar. Photo slots are controlled by `const PH = { hero: "", p: [] }` near the top of the script; empty values show placeholders. Brand and contacts are in a `CONFIG` object (placeholders). It was hosted as a private claude.ai artifact (`R2WMyYWnsK37a16zj4ttKm`), which may not be reachable from another environment, hence the copy here.

`photo-pipeline-selftest.html` runs the planned browser pipeline on photos the owner selects (WebP detection, decode at reduced size, multi-size encode, SHA-256, metadata check, freeze timing); **nothing is uploaded**. Its results from real phones (50 MP, HEIC, Samsung, iPhone) have **not** been received yet.

Fonts: Cormorant Garamond (headings) and Inter (body); both cover Cyrillic and Latin Extended (needed for Uzbek oʻ, gʻ). Palette: ivory `#F7F5F0`, sand `#ECE6DA`, line `#D8D0C2`, charcoal `#2A2926`, black `#141413`, bronze `#8C6F47` (used sparingly).

---

## 14. Open questions waiting for the owner
* Approval of the frontend design with **real photographs** (hero photo plus 3-4 photos for several projects, supplied as full-quality files, with Uzbek and Russian titles if available).
* Choice of the large-file verification mechanism after the options and costs are explained.
* Choice of the off-Cloudflare backup destination (for example Backblaze B2 or Google Drive) after official prices are checked.
* Results of the on-device self-test on the owner's phones.
* The father's e-mail (admin login) and the real contact details, domain and Cloudflare account ownership (to be created under the business e-mail with the owner as administrator) come much later.
