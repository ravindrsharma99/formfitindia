# FormFit India

A responsive, mobile-first Indian online **image, PDF, Excel, Word, AI and
utility tools** website. Free, fast and private: files are processed in
temporary storage and removed automatically — nothing is persisted about your
content.

## Tech stack

| Layer       | Technology                                             |
| ----------- | ------------------------------------------------------ |
| Frontend    | React 19 + TypeScript + Vite, React Router             |
| Backend     | Python + FastAPI, Uvicorn                              |
| Database    | PostgreSQL (optional, metadata only) + Alembic         |
| Image / PDF | Pillow, PyMuPDF (fitz), pypdf, ReportLab               |
| Office      | openpyxl, xlrd, xlwt, python-docx, mammoth, htmldocx   |
| Utilities   | qrcode                                                 |
| Client-side | Canvas / object URLs for previews and light work       |
| Jobs        | DB-backed queue + in-process async worker              |
| Auth        | bcrypt + JWT (`python-jose`)                           |
| AI (opt.)   | OpenAI-compatible provider, with local fallbacks       |

## Tools

The tool registry in
[`frontend/src/constants/tools.ts`](frontend/src/constants/tools.ts) is the
single source of truth for the catalogue. It currently holds **65 tools** (all
`available`), spread across six categories — **image (12)**, **pdf (33)**,
**excel (4)**, **word (4)**, **ai (6)** and **utility (6)**. The registry drives
the homepage, the searchable directory at `/tools`, the category pages,
breadcrumbs and the sitemap; the top-bar toolbar exposes **Image, PDF, Excel,
Word, AI** and **All Tools**.

Every tool ships with drag-and-drop upload, type/size validation, progress and
status feedback, clear settings, preview where applicable, robust error handling
and one-click download.

### Image (12)

| Tool | Path | What it does |
| ---- | ---- | ------------ |
| Image Compressor | `/image/compress` | Reduce file size and hit a target KB. |
| Photo Resizer | `/image/resize` | Resize to exact pixel dimensions. |
| Image to PDF | `/image/to-pdf` | Combine images into a single PDF. |
| Print Sheet Maker | `/image/print-sheet` | Lay multiple photos on a printable sheet. |
| Passport Photo Maker | `/image/passport-photo` | Passport, visa and stamp-size photos. |
| Image Converter | `/image/convert` | Convert between JPG, PNG, WebP, BMP and TIFF. |
| Signature Resizer | `/image/signature-resize` | Resize scanned signatures for forms. |
| Image Cropper | `/image/crop` | Crop to a chosen area or aspect ratio. |
| Rotate & Flip Image | `/image/rotate` | Rotate or flip any photo. |
| DPI Changer | `/image/dpi` | Change an image's DPI. |
| Watermark Image | `/image/watermark` | Stamp a text watermark on photos. |
| Enhance Photo | `/image/enhance` | Brightness, contrast, colour and sharpness. |

Image tools open a **live two-pane editor** — a canvas preview beside the
controls — so you can see the result while you adjust settings.

### PDF (33)

| Tool | Path | What it does |
| ---- | ---- | ------------ |
| Merge PDF | `/pdf/merge` | Merge two or more PDFs into one. |
| Compress PDF | `/pdf/compress` | Shrink a PDF while keeping quality. |
| Split PDF | `/pdf/split` | Split by ranges or one file per page. |
| PDF to JPG | `/pdf/to-jpg` | Render pages to JPG images. |
| JPG to PDF | `/pdf/from-jpg` | Build a PDF from JPG/PNG images. |
| Rotate PDF Pages | `/pdf/rotate` | Rotate all or selected pages. |
| Reorder PDF Pages | `/pdf/reorder` | Rearrange page order. |
| Delete PDF Pages | `/pdf/delete-pages` | Remove unwanted pages. |
| Add Page Numbers | `/pdf/page-numbers` | Number pages with position/format. |
| Add Watermark | `/pdf/watermark` | Text or image watermark. |
| Extract PDF Pages | `/pdf/extract` | Pull selected pages into a new PDF. |
| Unlock PDF | `/pdf/unlock` | Remove a known password. |
| Protect PDF | `/pdf/protect` | Encrypt with a password and permissions. |
| Redact PDF | `/pdf/redact` | Permanently black out words/phrases. |
| Extract PDF Text | `/pdf/extract-text` | Copy the text layer out. |
| Sign PDF | `/pdf/sign` | Stamp a signature image. |
| PDF Metadata | `/pdf/metadata` | View and edit title/author/subject/etc. |
| Crop PDF | `/pdf/crop` | Crop pages to a rectangle. |
| Annotate PDF | `/pdf/annotate` | Add free-text notes. |
| Grayscale PDF | `/pdf/grayscale` | Convert every page to black and white. |
| N-up PDF | `/pdf/n-up` | Multiple pages per sheet. |
| Flatten PDF | `/pdf/flatten` | Burn annotations/forms into the page. |
| Remove Annotations | `/pdf/remove-annotations` | Strip annotations from pages. |
| Extract Images | `/pdf/extract-images` | Extract embedded images as a ZIP. |
| Convert Page Size | `/pdf/page-size` | Rescale to A4/Letter/Legal + orientation. |
| PDF to Word | `/pdf/to-word` | Turn the text layer into a DOCX. |
| PDF to Excel | `/pdf/to-excel` | Extract tables into an XLSX. |
| Header & Footer | `/pdf/header-footer` | Add headers/footers with `{page}`/`{total}`. |
| Bates Numbering | `/pdf/bates` | Stamp sequential legal Bates numbers. |
| Compare PDFs | `/pdf/compare` | Diff two PDFs page by page. |
| Repair PDF | `/pdf/repair` | Rebuild and clean up a damaged PDF. |
| PDF Attachments | `/pdf/attachments` | Embed or extract files inside a PDF. |
| Edit PDF Bookmarks | `/pdf/bookmarks` | Read and write the outline/TOC. |

Most PDF tools render a **live page preview**, and the page-oriented tools
(extract, delete, reorder, rotate) use a **visual thumbnail grid** so you act on
a specific page instead of typing page numbers.

### Excel (4)

| Tool | Path | What it does |
| ---- | ---- | ------------ |
| Spreadsheet Editor | `/excel/sheets` | Open, edit and save XLSX/XLS/CSV in a live grid. |
| Spreadsheet Converter | `/excel/convert` | Convert between XLSX, XLS, CSV, PDF and JSON. |
| Excel to PDF | `/excel/to-pdf` | Turn a spreadsheet into a tidy PDF table. |
| Excel to JSON | `/excel/to-json` | Convert rows (first row as keys) to JSON. |

The in-browser spreadsheet editor supports cell formatting — bold/italic/
underline, font size, text and fill colour, alignment, number formats, column
widths and frozen rows — with `xlsx` round-tripping. It can write spreadsheets
as `xlsx`, `csv`, `xls`, `pdf` or `json`.

### Word (4)

| Tool | Path | What it does |
| ---- | ---- | ------------ |
| Document Editor | `/word/document` | Open, edit and save DOCX with rich text. |
| Document Converter | `/word/convert` | Convert between DOCX, HTML and text. |
| Word to PDF | `/word/to-pdf` | Turn a DOCX into a PDF. |
| Word to Markdown | `/word/to-markdown` | Convert DOCX to Markdown. |

Document writing supports `docx`, `html`, `txt`, `pdf` and `markdown`.

### AI (6, opt-in)

| Tool | Path | What it does |
| ---- | ---- | ------------ |
| OCR | `/ai/ocr` | Read text from images and scanned PDFs. |
| Summarize | `/ai/summarize` | Condense a document into key sentences. |
| Ask | `/ai/ask` | Q&A over a document, with sources. |
| Caption & Tags | `/ai/caption` | Caption and tag an image. |
| Translate | `/ai/translate` | Translate text between languages. |
| Classify | `/ai/classify` | Detect a document's type. |

### Utility (6)

| Tool | Path | What it does |
| ---- | ---- | ------------ |
| Email a Document | `/utility/email-document` | Send a file to any address (needs SMTP). |
| QR Code Generator | `/utility/qr-code` | Create a QR code PNG from text or a link. |
| JSON Formatter | `/utility/json` | Format, validate and minify JSON. |
| Base64 Encoder | `/utility/base64` | Encode or decode Base64 text. |
| Text Case Converter | `/utility/text-case` | Change text case in one click. |
| Word Counter | `/utility/word-count` | Count words, characters and reading time. |

The utility text tools (JSON, Base64, text case, word count) run entirely in
the browser and work offline.

## Phase 2 features

Phase 2 builds on the same privacy-first foundation. Everything is **opt-in**
and degrades gracefully when a dependency (database, AI key, SMTP) is missing.

- **Accounts + saved history** — email/password sign-up (bcrypt + JWT). When a
  user opts in, tool runs are saved to `/history` (metadata always; result bytes
  only for a short TTL). Browse, re-download and delete your entries at
  `/history`.
- **Email confirmation** — sign-up always succeeds and, when SMTP is configured,
  sends a single-use confirmation link (idempotent, redeemed at `/verify-email`,
  re-sendable from `/profile`). Confirming is optional unless
  `EMAIL_VERIFICATION_REQUIRED=true` and mail actually works.
- **Profile** — manage your account at `/profile`: view your details, confirm
  your email, edit your display name and change your password. Backed by
  `PATCH /api/v1/auth/me` and `POST /api/v1/auth/change-password`.
- **Password reset** — request a reset link at `/forgot-password`; a single-use,
  time-limited token is emailed (or, when `DEBUG=true` and SMTP is off, returned
  as a `dev_token`) and redeemed at `/reset-password`.
- **Email a document** — send a file and/or a note to any address from
  `/utility/email-document`. Requires SMTP to be configured; returns a clear
  `503` otherwise.
- **Background jobs** — submit heavy operations (merge, compress, pdf→jpg,
  compress image, image→pdf) to a queue and poll/retrieve results later at
  `/jobs`, instead of holding the request open.
- **Usage analytics** — successful tool runs are counted per tool and surfaced
  at `/api/v1/history/analytics`.
- **Visual editors** — image tools use a live two-pane canvas editor; PDF tools
  render a live preview and a visual page-thumbnail grid for acting on a
  specific page (delete, extract, rotate, reorder).
- **Excel & Word** — an in-browser spreadsheet editor (cell formatting + `xlsx`
  round-trip) and a rich-text document editor, plus converters to/from PDF,
  JSON, Markdown, HTML and text.
- **Extended PDF tools** — PDF→Word, PDF→Excel, header/footer, Bates
  numbering, compare, repair, attachments (add/extract) and bookmarks
  (get/set), plus `/api/v1/pdf/preview` (single-page PNG) and
  `/api/v1/pdf/thumbnails` (all-page thumbnails) for the live editors.
- **Offline utilities** — a QR code generator (`POST /api/v1/utility/qr`) and
  client-side text/data tools (JSON, Base64, text case, word count).
- **AI / RAG (optional)** — OCR, summarisation, document Q&A, image captioning,
  classification and translation. Requires `AI_ENABLED=true` + an
  OpenAI-compatible `AI_API_KEY`; without it, summarise/ask/caption/classify
  fall back to local heuristics and translate returns a clear `503`.

### Quick links

- Category pages: `/image`, `/pdf`, `/excel`, `/word`, `/ai`, `/utility` and the
  full searchable directory at `/tools`.
- Newer tool pages: `/pdf/to-word`, `/pdf/to-excel`, `/pdf/header-footer`,
  `/pdf/bates`, `/pdf/compare`, `/pdf/repair`, `/pdf/attachments`,
  `/pdf/bookmarks`, `/excel/sheets`, `/excel/convert`, `/excel/to-pdf`,
  `/excel/to-json`, `/word/document`, `/word/convert`, `/word/to-pdf`,
  `/word/to-markdown`, `/utility/qr-code`, `/utility/json`, `/utility/base64`,
  `/utility/text-case`, `/utility/word-count`.
- Account pages: `/login`, `/register`, `/verify-email`, `/forgot-password`,
  `/reset-password`, `/history`, `/profile`, `/jobs`.
- API docs: `/docs` (dev only).

## Project layout

```
formfit/
├── backend/            FastAPI app
│   ├── app/
│   │   ├── api/v1/     Routers + endpoints
│   │   ├── core/       config, storage, DB, auth, queue, worker
│   │   ├── models/     SQLAlchemy metadata models
│   │   ├── schemas/    Pydantic schemas
│   │   ├── services/   image/pdf/office/usage/history/job/AI/email services
│   │   ├── utils/      validation, upload helpers
│   │   └── tests/      pytest suite
│   ├── alembic/        DB migrations (versions/)
│   ├── requirements.txt
│   └── .env.example
├── frontend/           React + Vite + TS app
│   ├── scripts/        generate-sitemap.mjs
│   ├── public/         robots.txt, sitemap.xml, manifest.webmanifest, icons
│   └── src/
│       ├── components/ shared UI, layout, image/pdf/office editors
│       ├── constants/  tool registry, site URL
│       ├── context/    auth + toast contexts
│       ├── hooks/      selection, run, auth, AI status, toast, SEO
│       ├── pages/      home, directory, image, pdf, excel, word, ai, utility, auth, account, jobs
│       ├── seo/        JSON-LD structured-data builders
│       ├── styles/     global.css + per-feature styles
│       └── utils/      api client, auth storage, formatting, validation
├── scripts/            db_setup.sh
├── docs/               setup, database, deployment + phase guides
└── Makefile
```

## Quick start

The `Makefile` wraps the common commands (`make help` lists them).

```bash
make backend-install     # python3.12 venv + pip install -r requirements.txt
make frontend-install    # npm install

cp backend/.env.example backend/.env     # leave DB_ENABLED=false
cp frontend/.env.example frontend/.env   # leave VITE_API_BASE_URL unset to use the dev proxy

make backend-run         # uvicorn --reload  → http://localhost:8000
make frontend-run        # vite              → http://localhost:5173
```

Or run the steps by hand:

```bash
# Backend
cd backend
python3.12 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload        # http://localhost:8000

# Frontend (in a new terminal)
cd frontend
npm install
cp .env.example .env
npm run dev                          # http://localhost:5173
```

### Optional: enable the database (accounts / history / jobs)

Phase 2 features need a database. It's optional — file processing works
without it. To enable PostgreSQL locally:

```bash
make db-setup        # create the role + database and run migrations
# then set DB_ENABLED=true in backend/.env and restart the API
```

Zero-dependency alternative — use SQLite instead:

```
DB_ENABLED=true
DATABASE_URL=sqlite:///./formfit.db
```

See [`docs/DATABASE.md`](docs/DATABASE.md) for full details, Alembic migration
commands and a production checklist.

See [`docs/LOCAL_SETUP.md`](docs/LOCAL_SETUP.md) and
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for details.

## Deployment (free tier)

The lowest-cost way to run this is the frontend on **Cloudflare Pages** and the
backend on **Render**, with the database off for the first launch:

- **Frontend** — Cloudflare (Pages, or the Worker with static assets that
  `frontend/wrangler.jsonc` defines). Never upload the `frontend/` source folder
  — only the built `dist/`. `npm run deploy` builds with pre-rendering and
  uploads `dist/` plus `worker/index.ts`, which proxies `/api/*` to the backend
  (`vars.API_ORIGIN`) so there is no CORS to configure; it needs Node.js 22+.
- **Backend** — Render web service, root `backend`, build
  `pip install -r requirements.txt`, start
  `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/health`.
  [`render.yaml`](render.yaml) is a Blueprint for this. The Worker reaches it
  server-side, so `CORS_ORIGINS` does not need the frontend origin.
- **Database** — optional. Leave `DB_ENABLED=false`; add Supabase Postgres later
  (use its **Session pooler** URI, and keep Alembic as the schema owner — skip
  Supabase's "Connect GitHub").
- **Auto-deploy** — pushes to `main` that touch `frontend/**` build with
  pre-rendering and publish to Cloudflare Workers via
  [`.github/workflows/deploy-frontend.yml`](.github/workflows/deploy-frontend.yml)
  (needs the `CLOUDFLARE_API_TOKEN` repo secret).

Step-by-step settings and the environment variables are in
[`docs/DEPLOYMENT.md` → *Free managed deployment*](docs/DEPLOYMENT.md#free-managed-deployment-cloudflare-pages--render).

## Testing

The backend suite (**263 tests**) covers the API, file validation, image/PDF
services, the PDF editing + extended packs, previews/thumbnails, the office
(spreadsheet/document) tools, auth + change-password, email + password reset,
AI features and end-to-end Phase 2 flows:

```bash
cd backend
./venv/bin/python -m pytest -o addopts= -p no:cacheprovider -q
```

> `pytest.ini` sets `addopts=-q`; passing `-o addopts=` overrides it so the final
> summary line is shown.

Frontend checks:

```bash
cd frontend
npx tsc -b          # type-check the project references
npm run lint        # eslint
npm run build       # tsc -b + production build
```

## Privacy model

- Uploads are sniffed by **magic bytes**, never by file extension alone.
- Size and pixel limits are enforced while streaming.
- Temporary files use random names and are swept on a TTL (15 min default).
- No file contents are ever sent to the database; DB is metadata only.
- Files are **not stored**: outputs are streamed back and temporary files are
  swept on a TTL. The database is metadata only.
- Saved history is **opt-in** per user and short-lived (default 72 h); results
  and job outputs are deleted on a TTL.
- The app runs fully with `DB_ENABLED=false`, no AI key and no SMTP — accounts,
  history, jobs, AI and email simply degrade gracefully (clear `503`s or local
  fallbacks).
- AI/RAG is optional and off by default; without `AI_API_KEY` the app still
  falls back to local PDF text extraction.

## Phase 1 + Phase 2 status

See [`docs/PHASE2.md`](docs/PHASE2.md) for the full checklist.

### Phase 1 checklist

#### Foundation
- [x] Project structure (frontend + backend + docs)
- [x] Frontend Vite + React + TypeScript setup
- [x] Backend FastAPI with routers / schemas / services / config
- [x] PostgreSQL connection layer (metadata only, optional)
- [x] Environment configuration (`.env.example` for both apps)
- [x] Test infrastructure (backend pytest suite, 263 tests total)

#### Image tools
- [x] Image compressor with target KB
- [x] Photo resizer
- [x] Image to PDF
- [x] Multiple-photo print sheet maker
- [x] Passport photo maker
- [x] Image converter
- [x] Signature resizer
- [x] Image cropper
- [x] Rotate & flip image
- [x] DPI changer

#### PDF tools
- [x] Merge PDF
- [x] Compress PDF
- [x] Split PDF
- [x] PDF to JPG
- [x] JPG to PDF
- [x] Rotate PDF pages
- [x] Reorder PDF pages
- [x] Delete PDF pages
- [x] Add page numbers
- [x] Add watermarks
- [x] Extract selected PDF pages

#### UX & design
- [x] Drag-and-drop upload on every tool
- [x] File validation (type + size) on client and server
- [x] Progress / status indicators
- [x] Clear, accessible settings
- [x] Previews where applicable
- [x] Error handling and empty states
- [x] Download controls
- [x] Mobile-first responsive design
- [x] Homepage + category pages for Image, PDF, Excel, Word, AI and Utility
- [x] Toolbar navigation (Image, PDF, Excel, Word, AI, All Tools)
- [x] Searchable tool directory
- [x] SEO-friendly routes, titles, descriptions, canonicals
- [x] Accessibility (labels, roles, focus states, skip link)
- [x] Reserved ad slots (never overlapping controls/downloads)

#### Backend, security & privacy
- [x] Router / schema / service / config organisation
- [x] Content-based file type validation (magic bytes)
- [x] File and pixel size limits
- [x] Random temporary filenames
- [x] Automatic temp cleanup (TTL)
- [x] No persistence of user files by default
- [x] Tests for invalid files, oversized files and processing failures
- [x] AI/RAG-ready configuration (unused in Phase 1)

#### Documentation
- [x] README
- [x] Local setup guide
- [x] Database guide (PostgreSQL + SQLite + Alembic)
- [x] Deployment guide
- [x] `.env.example` files
- [x] Dockerfiles + Nginx config

### Phase 2 checklist

#### Accounts + saved history + analytics
- [x] Email/password accounts (bcrypt) with JWT access tokens
- [x] Register / login / me endpoints
- [x] Opt-in saved history (list / download / delete)
- [x] Per-tool usage analytics
- [x] Auth context, login/register page, account menu, history page
- [x] Profile page (view details, edit display name, change password)
- [x] `PATCH /auth/me` + `POST /auth/change-password` endpoints

#### New tool pack
- [x] Image watermark + auto-enhance
- [x] PDF unlock, protect, extract-text, redact, sign
- [x] Dedicated page, settings, validation and download for each

#### PDF editing pack
- [x] PDF metadata (view / edit)
- [x] Crop, annotate, grayscale, N-up, flatten
- [x] Remove annotations, extract images (ZIP), page-size conversion
- [x] Dedicated page, settings, validation and download for each

#### Extended PDF pack
- [x] PDF to Word (`/pdf/to-word`) and PDF to Excel (`/pdf/to-excel`)
- [x] Header & footer with `{page}` / `{total}` placeholders
- [x] Bates numbering (prefix, suffix, start, digits, position)
- [x] Compare PDFs (page-level) and Repair PDF
- [x] Attachments: add and extract
- [x] Bookmarks: get and set the outline
- [x] `POST /api/v1/pdf/preview` (single-page PNG) + `POST /api/v1/pdf/thumbnails`

#### Excel & Word pack
- [x] Spreadsheet editor with cell formatting and xlsx round-tripping
- [x] Spreadsheet converter / to-PDF / to-JSON (`xlsx|xls|csv|pdf|json`)
- [x] Rich-text document editor with `docx|html|txt|pdf|markdown` output
- [x] Document converter / to-PDF / to-Markdown

#### Visual editors
- [x] Two-pane live image editor (canvas preview + controls)
- [x] Live PDF page preview
- [x] Visual PDF page-thumbnail grid (delete / extract / rotate / reorder)

#### Utils, email & password reset
- [x] Email-a-document tool at `/utility/email-document`
- [x] QR code generator (`POST /api/v1/utility/qr`)
- [x] Sign-up email confirmation (`/verify-email`, optional, graceful without SMTP)
- [x] Offline text/data tools: JSON formatter, Base64, text case, word count
- [x] Forgot-password + reset-password flow with single-use tokens
- [x] SMTP service with a clear 503 when unconfigured
- [x] Toast notifications (incl. sign-out confirmation)

#### UI/UX polish
- [x] Shared client-side validation layer (`utils/validation.ts`, `FieldError`)
- [x] Interactive image cropper (drag, resize, aspect ratios, keyboard)
- [x] Crop-before-resize chaining
- [x] Category-aware breadcrumbs for every tool
- [x] Category split: `docs` → `excel` (`/excel`) + `word` (`/word`)
- [x] `robots.txt`, `manifest.webmanifest`, Open Graph/Twitter meta, favicon + OG image
- [x] `scripts/generate-sitemap.mjs` + `npm run sitemap`

#### Queue + scale
- [x] DB-backed `jobs` table + in-process async worker
- [x] Enqueue / status / result endpoints with TTL cleanup
- [x] Background-jobs page in the UI

#### AI / RAG (behind `AI_ENABLED`)
- [x] OpenAI-compatible provider abstraction + guarded endpoints
- [x] OCR (local PDF text fallback), smart filename, RAG index + search
- [x] OCR tool page
- [x] Summarize, Ask (with sources), Caption & tags, Translate, Classify
- [x] Dedicated tool pages with graceful local fallbacks

#### Database
- [x] PostgreSQL role + database provisioning script (`make db-setup`)
- [x] Alembic migrations + `make db-migrate` / `db-revision` / `db-current`
- [x] SQLite fallback for zero-dependency local dev
- [x] Live end-to-end verification against PostgreSQL

## Roadmap (post Phase 2)

- External queue/worker (Celery/RQ) for horizontal scale
- AI-assisted cropping and background removal
- Team accounts and shared history
- Gujarati / Marathi / Hindi UI localisation

## SEO

The frontend is a client-rendered SPA, so on-page metadata is managed at runtime
by [`src/hooks/useSeo.ts`](frontend/src/hooks/useSeo.ts) — document title,
description, canonical, robots (`index`/`noindex`), keywords, Open Graph and
Twitter cards, plus JSON-LD. Every page sets its own title/description/canonical.

Structured data:

- `index.html` embeds site-wide `Organization` and `WebSite` (with a
  `SearchAction` target of `/tools?q={search_term_string}`) JSON-LD.
- Each tool page (`ToolLayout`) adds a `BreadcrumbList` and a
  `SoftwareApplication` (`price: 0`, `priceCurrency: INR`).
- Each category page adds a `BreadcrumbList` and a `CollectionPage` containing an
  `ItemList` of the tools.
- Builders live in [`src/seo/structuredData.ts`](frontend/src/seo/structuredData.ts).

### Site URL (`VITE_SITE_URL`)

Absolute URLs (canonical, Open Graph image/url, sitemap) are built from
`SITE_URL` in [`src/constants/site.ts`](frontend/src/constants/site.ts), which
reads `VITE_SITE_URL` and falls back to `https://formfitindia.in` (trailing
slash stripped). Set it for staging/preview deploys so canonical URLs point at
the right host:

```
VITE_SITE_URL=https://staging.formfitindia.in
```

### Sitemap

`frontend/public/sitemap.xml` is generated from the tool registry — do not edit
it by hand:

```bash
cd frontend
npm run sitemap        # node scripts/generate-sitemap.mjs
```

The script reads `src/constants/tools.ts`, keeps every available tool path
(skipping `status: "coming-soon"`), adds the static/category routes
(`/`, `/tools`, `/image`, `/pdf`, `/excel`, `/word`, `/ai`, `/utility`), excludes
auth/account routes (`/login`, `/register`, `/forgot-password`,
`/reset-password`, `/verify-email`, `/profile`, `/history`, `/jobs`), and writes
a sorted, de-duplicated sitemap with `lastmod` set to the build date. Re-run it
after adding or removing tools.

`frontend/public/robots.txt` allows everything except those auth/account flows
and points at the sitemap, and `frontend/public/manifest.webmanifest` provides
the PWA name, theme colour icons and install metadata.
