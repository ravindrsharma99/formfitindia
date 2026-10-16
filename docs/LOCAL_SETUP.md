# Local Setup

## Prerequisites

| Tool       | Version  | Notes                                   |
| ---------- | -------- | --------------------------------------- |
| Node.js    | 18+      | 20+ recommended                         |
| Python     | 3.11-3.12| 3.12 recommended (3.13/3.14 may lag)    |
| PostgreSQL | 14+      | Optional — only for persistent metadata |

## Quick start (`make`)

The `Makefile` at the repo root wraps the common tasks (`make help` lists them
all):

```bash
make backend-install    # python3.12 -m venv venv + install requirements
make frontend-install   # npm install

cp backend/.env.example backend/.env    # leave DB_ENABLED=false to run standalone
cp frontend/.env.example frontend/.env  # leave VITE_API_BASE_URL unset to use the dev proxy

make backend-run        # uvicorn app.main:app --reload  → http://localhost:8000
make frontend-run       # vite                          → http://localhost:5173
```

The two `run` targets are separate long-running processes, so use two terminals.
The manual equivalents are below.

## 1. Backend (FastAPI)

```bash
cd backend

# Create and activate a virtual environment
python3.12 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate

# Install dependencies
pip install --upgrade pip
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env if needed. Leave DB_ENABLED=false to run without PostgreSQL.

# Run the API (hot reload)
uvicorn app.main:app --reload
```

The API is available at <http://localhost:8000>. Interactive docs:
<http://localhost:8000/docs>.

See [`backend/.env.example`](../backend/.env.example) for every setting. The
ones you are most likely to change locally are upload/processing limits
(`MAX_UPLOAD_SIZE_MB`, `MAX_FILES_PER_REQUEST`, `MAX_IMAGE_PIXELS`),
`DB_ENABLED`/`DATABASE_URL`, `AUTH_SECRET_KEY`, and the optional `AI_*` and
`SMTP_*` blocks — each of which can stay off and the app still works.

### Run the backend tests

```bash
cd backend
./venv/bin/python -m pytest -o addopts= -p no:cacheprovider -q
```

`pytest.ini` sets `addopts=-q`; passing `-o addopts=` overrides it so the final
summary line is shown. The suite is **263 tests** covering the API, validation,
image/PDF/office services, previews, auth, email/AI and Phase 2 flows.

All tests must pass before starting new tool work.

## 2. Frontend (React + Vite)

```bash
cd frontend
npm install
cp .env.example .env      # leave VITE_API_BASE_URL unset to use the dev proxy
npm run dev
```

Open <http://localhost:5173>.

The client calls the API on its **own origin** using relative `/api/...` paths,
and Vite proxies them to the backend (see `vite.config.ts`, default target
`http://127.0.0.1:8000`). This means there is no cross-origin request and no
CORS to configure in development. To point the proxy elsewhere, set
`VITE_PROXY_TARGET` in `frontend/.env`.

### Type-check, lint and build

```bash
npx tsc -b         # type-check (project references)
npm run lint       # eslint
npm run build      # tsc -b + vite build, output in dist/
npm run preview    # preview the production build
```

### Sitemap & site URL

`frontend/public/sitemap.xml` is generated from the tool registry — never edit
it by hand:

```bash
npm run sitemap    # node scripts/generate-sitemap.mjs
```

Absolute URLs (canonical, Open Graph, sitemap) come from `VITE_SITE_URL` and
fall back to `https://formfitindia.in`. Set `VITE_SITE_URL` in `frontend/.env`
for staging/preview deploys.

## 3. PostgreSQL (optional)

A database is optional. It is required only for the account features —
registration/login, the profile page, saved history and the background job
queue. Every file-processing tool works without it.

### One-time setup

From the repository root:

```bash
make db-setup
```

This idempotently creates the `formfit` role + database and runs migrations
(`scripts/db_setup.sh`). Then set in `backend/.env`:

```
DB_ENABLED=true
DATABASE_URL=postgresql+psycopg2://formfit:formfit@localhost:5432/formfit
```

Restart the API. `GET /api/v1/health` should report `"database": "connected"`.

### Manual equivalent

```bash
psql -d postgres -c "CREATE USER formfit WITH PASSWORD 'formfit';"
psql -d postgres -c "CREATE DATABASE formfit OWNER formfit;"
cd backend && source venv/bin/activate && alembic upgrade head
```

### Zero-dependency alternative (SQLite)

Prefer not to run PostgreSQL? SQLite works for local dev:

```
DB_ENABLED=true
DATABASE_URL=sqlite:///./formfit.db
```

### Migrations

Schema changes are versioned with Alembic:

```bash
make db-migrate                    # alembic upgrade head
make db-revision m="what changed"  # autogenerate a migration
make db-current                    # show the applied revision
```

On startup the API also runs an idempotent `create_all` for convenience. For a
database created that way, run `alembic stamp head` once before applying future
migrations.

See [`DATABASE.md`](DATABASE.md) for the schema, retention rules and a
production checklist.

## 4. Email (optional)

Email powers the **sign-up confirmation** step, the **forgot-password** flow and
the **email-a-document** tool. It is entirely optional — every other feature
works without it, and sign-up succeeds whether or not mail is configured.

To enable it, set the `SMTP_*` variables in `backend/.env`:

```
SMTP_ENABLED=true
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USERNAME=you@example.com
SMTP_PASSWORD=your-app-password
SMTP_FROM=FormFit India <no-reply@example.com>
SMTP_USE_TLS=true
FRONTEND_BASE_URL=http://localhost:5173
```

Sign-up, reset and confirmation links are built from `FRONTEND_BASE_URL`, so set
it to the origin users actually visit (it is `http://localhost:5173` in dev).
`EMAIL_VERIFICATION_REQUIRED=true` additionally requires a confirmed email to
sign in — but only when SMTP is configured, so it can never lock you out locally.
A signed-out user can always request a fresh confirmation link (the sign-in page
offers a "Resend confirmation email" button), so an expired link is recoverable.

If mail times out on port `587` in production, the host is probably blocking
outbound SMTP (Render's free tier blocks `25`, `465` and `587`); switch
`SMTP_PORT` to `2525`.

While email is **not** configured (`SMTP_ENABLED=false`), the backend logs the
reset link to the console and, when `DEBUG=true`, also returns it in the
`/api/v1/auth/forgot-password` response as a `dev_token`. The UI surfaces this
as a one-click reset link, so you can test the whole flow locally without a mail
server. The email-a-document endpoint returns a clear `503` until SMTP is set.

## Troubleshooting

- **`pip install` fails building `pydantic-core` on Python 3.13/3.14** — use
  Python 3.12.
- **"Network error. Is the backend running?"** — the browser could not reach the
  API. Quick check: open <http://localhost:5173/api/v1/health> in the browser; it
  should return JSON via the dev proxy. If you set an absolute
  `VITE_API_BASE_URL`, use `127.0.0.1` rather than `localhost` (macOS may resolve
  `localhost` to IPv6 `::1`, which an IPv4-bound backend does not serve). After
  changing `frontend/.env`, restart `npm run dev` and hard-refresh the tab.
- **CORS errors in the browser** — only relevant if you bypass the dev proxy with
  an absolute `VITE_API_BASE_URL`; then ensure `CORS_ORIGINS` in `backend/.env`
  includes the frontend origin (`http://localhost:5173`).
- **Uploads rejected** — check `MAX_UPLOAD_SIZE_MB` (default 25).
