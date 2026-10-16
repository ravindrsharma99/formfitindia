# FormFit India — Phase 2

Phase 1 shipped the stateless image/PDF foundation. Phase 2 turned FormFit into
a full **six-category, 65-tool** toolkit — image, PDF, Excel, Word, AI and
utility — with optional accounts, saved history, background jobs and AI. Every
capability below is **opt-in** and degrades gracefully when a dependency (DB, AI
key, SMTP) is absent.

## Where we are now

- **65 tools** registered in
  [`frontend/src/constants/tools.ts`](../frontend/src/constants/tools.ts) — all
  `available`:
  **image (12)**, **pdf (33)**, **excel (4)**, **word (4)**, **ai (6)**,
  **utility (6)**.
- The top-bar toolbar exposes **Image, PDF, Excel, Word, AI** and **All Tools**;
  the old single `docs` category was split into `excel` (`/excel`) and `word`
  (`/word`).
- The registry is the source of truth — adding an entry wires up the homepage,
  the directory, the category page, breadcrumbs and the sitemap.

## Guiding principles

- **Privacy first.** Files are still never required to be stored. Saving history
  is opt-in and metadata-first; stored outputs are short-lived and user-scoped.
- **Optional infrastructure.** The app must keep working with `DB_ENABLED=false`,
  no AI key and no SMTP.
- **Test everything.** Each area ships with pytest coverage and a clean
  `npm run build` + `npm run lint`.

## Areas

### 1. Auth + saved history + analytics + profile

- Email/password accounts (bcrypt), JWT access tokens (`python-jose`).
- Optional DB (PostgreSQL in prod; SQLite supported for dev/tests).
- Models: `User`, `ProcessingRecord` (history), `ToolUsage` (analytics),
  `PasswordResetToken`, `EmailVerificationToken`, `Job`.
- Endpoints: `POST /auth/register` (also emails a confirmation link),
  `POST /auth/login`, `POST /auth/verify-email`,
  `POST /auth/resend-verification`, `GET /auth/me`,
  `PATCH /auth/me` (display name / history opt-in),
  `POST /auth/change-password`, `GET /history`, `POST /history`,
  `GET /history/{id}/download`, `DELETE /history/{id}`,
  `GET /history/analytics`.
- UI: `/login`, `/register`, `/verify-email`, `/history`, and `/profile` — view
  your details, confirm your email, edit your display name and change your
  password.
- Sign-up always succeeds: a confirmation email is sent when SMTP is configured
  and skipped (or logged, in `DEBUG`) when it is not. Confirming is optional
  unless `EMAIL_VERIFICATION_REQUIRED=true` *and* SMTP works.
- Saved history is opt-in per user; outputs are kept for a configurable TTL.

### 2. The tool pack

**Image (12)** — Compressor, Resizer, Image→PDF, Print Sheet Maker, Passport
Photo Maker, Converter, Signature Resizer, Cropper, Rotate & Flip, DPI Changer,
Watermark, Enhance.

**PDF (33)** — Merge, Compress, Split, PDF→JPG, JPG→PDF, Rotate, Reorder,
Delete Pages, Page Numbers, Watermark, Extract Pages, Unlock, Protect, Redact,
Extract Text, Sign, Metadata, Crop, Annotate, Grayscale, N-up, Flatten, Remove
Annotations, Extract Images, Page Size, PDF→Word, PDF→Excel, Header & Footer,
Bates, Compare, Repair, Attachments (add/extract), Bookmarks (get/set).

**Excel (4)** — Spreadsheet Editor, Spreadsheet Converter, Excel→PDF,
Excel→JSON. The editor supports cell formatting (bold/italic/underline, font
size, text/fill colour, alignment, number formats, column widths, frozen rows)
with `xlsx` round-tripping; writes `xlsx|csv|xls|pdf|json`.

**Word (4)** — Document Editor (rich text), Document Converter, Word→PDF,
Word→Markdown. Writes `docx|html|txt|pdf|markdown`.

**AI (6, opt-in)** — OCR, Summarize, Ask (with sources), Caption & Tags,
Translate, Classify.

**Utility (6)** — Email a Document, QR Code Generator, JSON Formatter, Base64
Encoder, Text Case Converter, Word Counter. The text/data tools run entirely in
the browser and work offline.

Same conventions for every tool: service → endpoint → page → registry entry →
route.

### 3. Visual editors

- **Image tools** use a live two-pane editor: a canvas preview beside the
  controls, updating as settings change.
- **PDF tools** render a live page preview and a visual page-thumbnail grid so
  users can act on a *specific* page — delete, extract, rotate and reorder.
- Backed by `POST /api/v1/pdf/preview` (single-page PNG, with an `X-Page-Count`
  header) and `POST /api/v1/pdf/thumbnails` (all-page thumbnails as data URLs,
  capped at 100 pages).

### 4. PDF extras

- Conversions: `POST /pdf/to-word` (DOCX) and `POST /pdf/to-excel` (XLSX).
- Assembly & stamping: `/pdf/header-footer` (`{page}` / `{total}` placeholders),
  `/pdf/bates` (prefix, suffix, start, digits, position).
- Maintenance: `/pdf/compare` (page-level diff) and `/pdf/repair`.
- Portfolio: `/pdf/attachments/add` and `/pdf/attachments/extract`.
- Navigation: `/pdf/bookmarks` (get the outline, or set it from JSON).

### 5. Office (Excel & Word)

- `POST /office/spreadsheet/read` parses XLSX/XLS/CSV into editable sheet data;
  `POST /office/spreadsheet/write` re-serializes it (xlsx/xls/csv/pdf/json).
- `POST /office/document/read` parses a DOCX into HTML + plain text;
  `POST /office/document/write` re-serializes it (docx/html/txt/pdf/markdown).

### 6. Queue + scale

- DB-backed `Job` table + in-process async worker.
- Endpoints: `GET /jobs/tools`, `POST /jobs` (enqueue), `GET /jobs/{id}`
  (status), `GET /jobs/{id}/result`.
- Automatic result cleanup on TTL.

### 7. AI / RAG (behind `AI_ENABLED`)

- Provider abstraction (OpenAI-compatible) with clear "not configured" errors.
- `GET /ai/status`; `POST /ai/ocr` — text from images/scanned PDFs (falls back
  to embedded PDF text locally); `POST /ai/smart-name`;
  `POST /ai/rag/index` + `POST /ai/rag/search`.
- `POST /ai/summarize`, `POST /ai/ask`, `POST /ai/caption`,
  `POST /ai/translate`, `POST /ai/classify` — summarisation, Q&A with sources,
  image captions, translation and document classification. Summarise / Ask /
  Caption / Classify fall back to local heuristics; Translate returns `503` when
  AI is disabled.

### 8. Email, sign-up confirmation + password reset

- `app/services/email_service.py` — SMTP sender (stdlib `smtplib`), clear `503`
  when `SMTP_ENABLED` is false, dev-mode logging of the message.
- `POST /auth/forgot-password` — always returns a generic message; sends a link
  or (when `DEBUG=true` without SMTP) returns a `dev_token`.
- `POST /auth/reset-password` — redeems a single-use, time-limited hashed token.
- `POST /auth/verify-email` — redeems a sign-up confirmation link (idempotent);
  `POST /auth/resend-verification` issues a fresh one, and also accepts the
  registered email in the body when the caller is **signed out** (a user who
  cannot sign in must still be able to request a new link).
  Sign-up never depends on mail: delivery is best-effort and only gates login
  when `EMAIL_VERIFICATION_REQUIRED=true` *and* SMTP is configured.
- `POST /email/document` — email an attached file and/or a note.

### 9. SEO & discovery

- Runtime metadata via `src/hooks/useSeo.ts`: title, description, canonical,
  robots, keywords, Open Graph, Twitter cards and JSON-LD.
- Structured data: site-wide `Organization` + `WebSite` (`SearchAction`), a
  `BreadcrumbList` + `SoftwareApplication` per tool, and a `CollectionPage` with
  an `ItemList` per category (`src/seo/structuredData.ts`).
- `scripts/generate-sitemap.mjs` + `npm run sitemap` generate
  `public/sitemap.xml` from the registry; `VITE_SITE_URL` sets the origin.
- `public/robots.txt` and `public/manifest.webmanifest`.

## Status checklist

### Foundations
- [x] Config for auth / history / jobs / AI / SMTP
- [x] DB layer supports SQLite (dev/tests) and PostgreSQL
- [x] User / history / usage / job / password-reset models
- [x] Security helpers (hashing + JWT) and auth dependencies

### Database (PostgreSQL)
- [x] Provisioning script (`scripts/db_setup.sh`, `make db-setup`)
- [x] Alembic migrations (`make db-migrate` / `db-revision` / `db-current`)
- [x] Guide: [`DATABASE.md`](DATABASE.md)
- [x] Live end-to-end verification against PostgreSQL (auth, history, jobs,
      analytics)

### Area 1 — Auth + history + profile
- [x] Register / login / me endpoints
- [x] `PATCH /auth/me` + `POST /auth/change-password`
- [x] History list / create / download / delete / analytics
- [x] Profile page in the UI
- [x] Tests (`test_change_password.py`, `test_phase2.py`)

### Area 2 — Tools
- [x] Image watermark, auto-enhance, live two-pane editor
- [x] PDF security + editing pack (unlock, protect, redact, sign, metadata,
      crop, annotate, grayscale, n-up, flatten, remove-annotations,
      extract-images, page-size)
- [x] Extended PDF pack (to-word, to-excel, header-footer, bates, compare,
      repair, attachments, bookmarks)
- [x] Excel pack (editor, converter, to-pdf, to-json)
- [x] Word pack (editor, converter, to-pdf, to-markdown)
- [x] Utility tools (email, QR, JSON, Base64, text case, word count)
- [x] Frontend pages + registry + routes
- [x] Tests (`test_extended_tools.py`, `test_pdf_extended.py`,
      `test_pdf_edit.py`, `test_office.py`, `test_office_extended.py`)

### Area 3 — Visual editors
- [x] `POST /pdf/preview` + `POST /pdf/thumbnails`
- [x] `PdfPreview` live preview and `PdfPageGrid` thumbnail grid
      (delete / extract / rotate / reorder)
- [x] Live image preview canvas
- [x] Tests (`test_pdf_preview.py`, `test_pdf_thumbnails.py`)

### Area 4 — Queue
- [x] Job model + worker + endpoints (`GET /jobs/tools`, enqueue, status, result)
- [x] Tests

### Area 5 — AI/RAG
- [x] Provider abstraction + guarded endpoints
- [x] OCR / smart-name / RAG index + search
- [x] Summarize / Ask / Caption / Translate / Classify
- [x] Frontend tool pages (with AI status banner)
- [x] Tests (`test_ai_features.py`)

### Area 6 — Email + password reset
- [x] SMTP email service with graceful fallback
- [x] Forgot / reset password endpoints + tokens (single-use, hashed, TTL)
- [x] Email-a-document endpoint
- [x] Frontend `/forgot-password`, `/reset-password`, `/utility/email-document`
- [x] Tests (`test_email_and_reset.py`)

### Area 7 — SEO & discovery
- [x] `robots.txt`, `manifest.webmanifest`, favicon + OG image
- [x] `scripts/generate-sitemap.mjs` + `npm run sitemap`
- [x] JSON-LD (Organization, WebSite, BreadcrumbList, SoftwareApplication,
      CollectionPage) + canonical / OG / Twitter meta
- [x] `VITE_SITE_URL` for per-environment canonical URLs

### Frontend
- [x] Auth context + login/register page
- [x] Account menu + history page + profile page
- [x] New tool pages
- [x] Shared validation layer + inline field errors
- [x] Toast notifications (incl. sign-out confirmation)
- [x] Interactive image cropper (crop → resize chaining)
- [x] Spreadsheet grid + rich-text editor components

## Testing

Backend (**263 tests**) — note that `pytest.ini` sets `addopts=-q`, so override
it to see the summary line:

```bash
cd backend
./venv/bin/python -m pytest -o addopts= -p no:cacheprovider -q
```

Frontend checks:

```bash
cd frontend
npx tsc -b && npm run lint && npm run build
```

## Privacy model

- Files are never required to be stored; the database holds metadata only.
- Saved history is opt-in, user-scoped and short-lived; job results expire on a
  TTL.
- The app runs fully with `DB_ENABLED=false`, no AI key and no SMTP.
- AI/RAG is optional and off by default; without a key the app still falls back
  to local PDF text extraction and heuristics.
