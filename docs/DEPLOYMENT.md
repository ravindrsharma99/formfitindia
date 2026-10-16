# Deployment

This guide covers deploying FormFit's backend and frontend to production.

## Architecture

```
[ Browser ]  ──HTTP(S)──▶  Frontend (static SPA)
                                │  fetch/XHR
                                ▼
                          Backend (FastAPI, /api/v1)
                                │
                        (optional) PostgreSQL  — metadata only
```

- **Frontend**: static assets produced by `npm run build` (in `frontend/dist`).
  Serve from any static host or CDN.
- **Backend**: ASGI app `app.main:app` served by Uvicorn/Gunicorn behind a
  reverse proxy (Nginx/Caddy/Traefik).
- **PostgreSQL**: optional. If disabled, the backend is stateless.

## Backend

### Install

```bash
python3.12 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### Environment

Copy `.env.example` to `.env` and set production values:

```
ENVIRONMENT=production
DEBUG=false
CORS_ORIGINS=https://yourdomain.com
# Comma-separated allow-list of Host headers accepted by the app.
TRUSTED_HOSTS=yourdomain.com,www.yourdomain.com
MAX_UPLOAD_SIZE_MB=25
MAX_FILES_PER_REQUEST=20
TEMP_DIR_TTL_SECONDS=900

# Security / hardening (see the sections below)
SECURITY_HEADERS_ENABLED=true
RATE_LIMIT_ENABLED=true
RATE_LIMIT_REQUESTS=120
RATE_LIMIT_WINDOW_SECONDS=60

# Database — required for accounts / history / jobs
DB_ENABLED=true
DATABASE_URL=postgresql+psycopg2://user:pass@host:5432/formfit

# Auth — set a strong, unique secret
AUTH_SECRET_KEY=<run: python -c "import secrets; print(secrets.token_urlsafe(48))">
ACCESS_TOKEN_EXPIRE_MINUTES=10080

# Saved history (opt-in per user)
HISTORY_ENABLED=true
HISTORY_RETENTION_HOURS=72
HISTORY_STORE_OUTPUTS=true

# Background job queue
JOBS_ENABLED=true
JOB_RESULT_TTL_SECONDS=3600
JOB_WORKER_CONCURRENCY=2

# AI / RAG (optional)
AI_ENABLED=false
AI_API_KEY=
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini

# Email / SMTP (optional — enables password-reset and email-confirmation mail,
# plus the email-a-document tool)
SMTP_ENABLED=false
SMTP_HOST=
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM=FormFit India <no-reply@yourdomain.com>
SMTP_USE_TLS=true
PASSWORD_RESET_EXPIRE_MINUTES=30
# Email confirmation: links stay valid for this long, and (only when SMTP works)
# EMAIL_VERIFICATION_REQUIRED can make a confirmed address mandatory to sign in.
EMAIL_VERIFICATION_EXPIRE_MINUTES=1440
EMAIL_VERIFICATION_REQUIRED=false
FRONTEND_BASE_URL=https://yourdomain.com
```

Important production notes:

- Restrict `CORS_ORIGINS` to your real frontend domain(s). It is a
  comma-separated list of exact origins (`scheme://host[:port]`) — no wildcards,
  no trailing slashes. CORS is the outermost middleware, so preflight
  (`OPTIONS`) requests are always answered even when rate limiting is on.
- Set `TRUSTED_HOSTS` to the hostnames the API is served under. `*` (the dev
  default) allows any `Host` header and disables host checking entirely; in
  production an allow-list protects against Host-header attacks. `TrustedHost`
  middleware is only registered when the value is not `*`.
- Set `DEBUG=false` to disable the `/docs` pages. With `DEBUG=false`, password
  reset links are never returned in the API response — email must be configured.
- Set `ENVIRONMENT=production` to enable HSTS (see *Security headers* below).
- Set `FRONTEND_BASE_URL` to your public site origin so password-reset links
  point at the right host.
- Update the domain in `frontend/public/sitemap.xml` and
  `frontend/public/robots.txt` to match your production domain.
- **Always set a real `AUTH_SECRET_KEY`** — the default is dev-only and would
  let anyone forge tokens.
- Point `TMPDIR` at a fast local (ideally tmpfs) volume for processing.
- A supervisor (systemd/systemd) or container runtime should restart on failure.

### Email delivery (SMTP) — Brevo recipe

Email is optional and off by default (`SMTP_ENABLED=false`). It powers the
password-reset flow, the email-a-document tool and the sign-up confirmation
link. A free [Brevo](https://www.brevo.com/) account (300 messages/day) works
well for a small Indian deployment:

1. In Brevo, go to **Senders, Domains & Dedicated IPs → Senders** and add the
   `From` address you intend to use (e.g. `no-reply@formfitindia.in`). Confirm
   the verification email Brevo sends — an unverified sender is rejected at
   send time. Using your own domain also means adding the DKIM/SPF records Brevo
   shows you; a plain Gmail sender works without DNS changes.
2. Go to **SMTP & API → SMTP** and copy the *SMTP server*, *port*, *login* and
   *SMTP key* (Brevo calls the password the "master password" / SMTP key).
3. Set these on the API:

```
SMTP_ENABLED=true
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=2525                                 # see the note below
SMTP_USERNAME=<the SMTP login Brevo shows, e.g. 91a2b3c4@smtp-brevo.com>
SMTP_PASSWORD=<the SMTP key>
SMTP_FROM=FormFit India <no-reply@formfitindia.in>
SMTP_USE_TLS=true
FRONTEND_BASE_URL=https://formfitindia.in      # links in the emails point here
EMAIL_VERIFICATION_EXPIRE_MINUTES=1440         # confirmation link TTL (24h)
EMAIL_VERIFICATION_REQUIRED=false              # see below
```

> **Use port `2525`, not `587`.** Render's *free* web services block outbound
> traffic to SMTP ports `25`, `465` and `587`, so the connection just times out
> and sign-up reports `"email_verification_sent": false` (the warning
> `Could not send email: timed out` shows up in the logs). Brevo also listens on
> `2525`, which is not blocked, so mail works without upgrading the instance.
> Paid instance types are unrestricted and can use `587`.

Two behaviours worth knowing:

- **Delivery is best-effort.** Sign-up, login and password reset never fail
  because mail is down; the confirmation step simply reports that the message
  could not be sent (and, with `DEBUG=true`, logs the link instead).
- **`EMAIL_VERIFICATION_REQUIRED=true` blocks sign-in until the address is
  confirmed** — but *only while SMTP is actually configured*, so a wedged mail
  server can never lock the whole user base out. Before enabling it on an
  existing deployment, grandfather the accounts that predate the feature:

  ```sql
  UPDATE users SET email_verified = true
   WHERE email_verified = false
     AND created_at < TIMESTAMPTZ '2026-10-16 16:04:21+00';  -- f0f0aac4a9d6
  ```

  A user who never confirmed is not stranded: `POST /auth/resend-verification`
  also works **signed out**, taking the registered address in the body, and the
  sign-in page shows a "Resend confirmation email" button when a sign-in is
  refused with the `email_not_verified` code. The signed-out response is
  identical for unknown, pending and already-confirmed addresses, so it cannot
  be used to discover who has an account. To let absolutely everyone back in at
  once, unset the flag and restart.

### Security headers & HSTS

When `SECURITY_HEADERS_ENABLED=true` (the default) every response carries:

| Header | Value |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `geolocation=(), microphone=(), camera=()` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |

HSTS is sent **only** when `environment == "production"`, so development and
staging over plain HTTP are not accidentally pinned to HTTPS. It must be served
over TLS to have any effect — terminate TLS at the reverse proxy (see below).

### Rate limiting

`RATE_LIMIT_ENABLED=true` turns on a fixed-window, **per-client-IP** limiter for
`/api/v1/*` (default: `RATE_LIMIT_REQUESTS=120` per
`RATE_LIMIT_WINDOW_SECONDS=60`). Health checks and CORS preflight are always
skipped. When the limit is exceeded the API returns `429 Too Many Requests` with
the standard error envelope and a `Retry-After` header:

```json
{ "error": { "code": "rate_limited", "message": "Too many requests. Please try again shortly." } }
```

> **Single-process caveat.** The limiter stores counters in process memory. With
> `uvicorn --workers N` (or several replicas) each worker enforces its own limit,
> so the effective limit is roughly `N × RATE_LIMIT_REQUESTS`, and a restart
> clears all counters. For a strict, cluster-wide limit use a shared store
> (e.g. Redis) or your reverse proxy / ingress's own rate-limiting feature. The
> built-in limiter is a lightweight backstop, not a substitute for that.

### Reverse proxy & TLS

Terminate TLS at the proxy (Nginx/Caddy/Traefik) and forward plain HTTP to
Uvicorn on the loopback interface. Make sure the proxy passes the original
client address (`X-Forwarded-For`) and run Uvicorn with `--proxy-headers` so
logs and the rate limiter see real client IPs. Run multiple Uvicorn workers to
use all cores (file processing is CPU-bound).

### Database migrations

Run migrations as part of your deploy, before starting the new app version:

```bash
cd backend && source venv/bin/activate
alembic upgrade head
```

See [`DATABASE.md`](DATABASE.md) for provisioning and the schema overview.

> The background job worker is an **in-process asyncio task** (started in the
> FastAPI lifespan). Run a single worker process, or ensure only one replica
> processes a given queue; for horizontal scale, front the queue with an
> external broker. See the scaling notes below.

### Run (single node)

```bash
# --proxy-headers makes Uvicorn trust X-Forwarded-* from the local proxy, so
# logs and the rate limiter see the real client IP.
uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 4 --proxy-headers
```

Bind Uvicorn to the loopback interface and put the TLS-terminating reverse proxy
in front of it (below). Use `--workers` equal to your available cores; remember
the in-process job worker and the in-memory rate limiter are per-process.

### Example readiness check

```bash
curl -fsS http://localhost:8000/api/v1/health
```

`/api/v1/health` (and the `/health` alias) is always exempt from rate limiting,
so it is safe to poll from a load balancer / uptime monitor.

### systemd unit (example)

```ini
[Unit]
Description=FormFit India API
After=network.target postgresql.service

[Service]
User=formfit
WorkingDirectory=/srv/formfit/backend
EnvironmentFile=/srv/formfit/backend/.env
ExecStart=/opt/formfit/venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 4
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

### Nginx reverse proxy (example)

```nginx
server {
    listen 443 ssl;
    server_name api.yourdomain.com;

    client_max_body_size 30m;   # slightly above MAX_UPLOAD_SIZE_MB

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

## Frontend

### Build

```bash
cd frontend
npm ci
# VITE_API_BASE_URL is usually NOT needed — the Worker proxies /api to the
# backend (see "API calls & CORS"). Set it only for a host that does not proxy.
npm run build      # type-check + bundle, output in dist/
npm run sitemap    # regenerate sitemap.xml into public/ (and dist/ after rebuild)
```

`npm run build` runs `tsc -b && vite build`; `npm run sitemap` regenerates
`sitemap.xml` from your routes/config. Run the sitemap step, then re-run the
build (or copy the generated file into `dist/`) so it ships with the bundle.

Deploy `frontend/dist` to Netlify, Vercel, Cloudflare Pages, S3+CloudFront, or
any static host. Serve it over HTTPS only.

### SPA routing

Because routes are client-side, configure the host to return `index.html` for
unknown paths:

- **Cloudflare Pages**: nothing to configure. When the build output has **no**
  top-level `404.html`, Pages treats the project as a SPA and serves `/` for any
  path that does not match a static asset. Do **not** add a `_redirects`
  catch-all (`/* /index.html 200`) — Cloudflare applies redirect rules even when
  a static asset matches, which would shadow the hashed JS/CSS bundles. If you
  run the pre-render step instead, `dist/404.html` exists and Pages serves it
  for unknown paths; every real route is still a static file, so routing works.
- **Netlify**: `redirects` file or `_redirects` with `/*  /index.html  200`.
- **Vercel**: `vercel.json` rewrite of `/(.*)` to `/`.
- **Nginx**:
  ```nginx
  location / {
    try_files $uri $uri/ /index.html;
  }
  ```

### API calls & CORS

The app requests `/api/v1/...` **relative to its own origin**, so whatever hosts
the frontend must forward those paths to FastAPI:

| Hosting | How `/api` reaches FastAPI |
| --- | --- |
| Cloudflare Worker (this repo) | `frontend/worker/index.ts` reverse-proxies `/api/*` to `vars.API_ORIGIN`. Same-origin ⇒ **no CORS configuration at all**. |
| Vite dev server | `vite.config.ts` proxies `/api` to `http://127.0.0.1:8000`. |
| Netlify / Vercel / Nginx | Add a rewrite (`location /api/ { proxy_pass http://127.0.0.1:8000; }` on Nginx), **or** set `VITE_API_BASE_URL` to the API origin and list the frontend origin in the backend's `CORS_ORIGINS`. |

Because the Worker proxies, `VITE_API_BASE_URL` stays unset for this deployment
and the site keeps working when the Worker is reached by a different hostname
(`*.workers.dev` today, a custom domain later).

### Worker API proxy

`frontend/worker/index.ts` is deployed alongside the assets. `wrangler.jsonc`
sets `assets.run_worker_first: ["/api/*"]`, so:

- `/api/*` → the Worker forwards path, query, method, headers and body to
  `vars.API_ORIGIN` and streams the response back (the Worker's own `Host` is
  dropped, since the backend validates it with TrustedHost);
- everything else → served straight from `dist/`, with the same
  `html_handling` / SPA fallback as before.

Retarget the backend by editing `vars.API_ORIGIN`, or per deploy:

```bash
npx wrangler deploy --var API_ORIGIN:https://my-api.example.com
```

If the API is asleep (free Render plan) the proxy returns `502` with a JSON
`detail` the UI renders instead of a network error; a cold start can take ~1
minute.

## Free managed deployment (Cloudflare Pages + Render)

The lowest-friction way to get FormFit online for ₹0/month: the static frontend
on **Cloudflare Pages** (free CDN + HTTPS) and the FastAPI backend on
**Render**'s free web-service tier. PostgreSQL stays off for the first deploy —
every image/PDF/Excel/Word tool works with `DB_ENABLED=false`.

> The backend is a **separate origin** from the frontend here (unlike the nginx
> same-origin setup above), so the client must be told the API URL and the API
> must allow the frontend origin via CORS.

### 1. Backend on Render

`render.yaml` in the repository root is a [Blueprint ↗](https://render.com/docs/blueprint-spec)
that describes the service, so you can use **New → Blueprint** and let Render
read it. Everything below can equally be entered by hand via **New → Web
Service**.

| Setting | Value |
| --- | --- |
| Repository | your `formfitindia` repo |
| Root Directory | `backend` |
| Runtime | Python |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/health` |
| Plan | Free |

Environment variables (Render → Environment):

```
PYTHON_VERSION=3.12.11          # same interpreter as local development
ENVIRONMENT=production          # enables HSTS
DEBUG=false                     # disables /docs
SECURITY_HEADERS_ENABLED=true
DB_ENABLED=false
AI_ENABLED=false
SMTP_ENABLED=false
RATE_LIMIT_ENABLED=true         # single free instance == single process
CORS_ORIGINS=https://<your-site>.pages.dev,https://formfitindia.in
TRUSTED_HOSTS=<your-service>.onrender.com
FRONTEND_BASE_URL=https://formfitindia.in
AUTH_SECRET_KEY=<paste a long random string>
# Optional sign-up email confirmation. Links are always issued; they only *gate*
# sign-in when this is true AND SMTP is actually configured.
EMAIL_VERIFICATION_REQUIRED=false
EMAIL_VERIFICATION_EXPIRE_MINUTES=1440
```

- `CORS_ORIGINS` is an exact-match allow-list — include the `pages.dev` host and
  your custom domain (no trailing slash, no wildcards). Cloudflare **preview**
  deploys get random subdomains and will *not* match, so previews can't call the
  API; use the production URL for testing tool calls.
- `TRUSTED_HOSTS` should be the Render hostname (and your API custom domain if
  you add one). Do not leave it at `*` in production.
- The free instance **sleeps after ~15 minutes** of inactivity, so the first
  request after a pause takes ~30s to wake. Its filesystem is **ephemeral**;
  files are processed in memory/temp and deleted, which matches the
  privacy-first design.
- `PYTHON_VERSION` pins the same interpreter (`3.12.11`) used in development, so
  the compiled wheels for Pillow / PyMuPDF install cleanly.

Confirm the deploy with the health check:

```bash
curl -fsS https://<your-service>.onrender.com/health
```

(`/docs` is intentionally disabled in production by `DEBUG=false`.)

### 2. Frontend on Cloudflare Pages

Dashboard → **Workers & Pages → Create → Pages → Connect to Git**, pick the same
repository, then:

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Root directory | `frontend` |
| Build command | `npm run build` |
| Build output directory | `dist` |

Environment variables (Settings → Environment variables, for **Production**):

```
VITE_API_BASE_URL=https://<your-service>.onrender.com
VITE_SITE_URL=https://formfitindia.in
```

- `VITE_API_BASE_URL` is read at build time and baked into the bundle — it must
  be the real Render URL, and you must redeploy after changing it.
- `VITE_SITE_URL` drives canonical URLs, Open Graph tags and the sitemap origin.
  Leave it as the default production domain **only if** you are pointing
  `formfitindia.in` at Cloudflare DNS. If you are launching on the `*.pages.dev`
  URL first, set `VITE_SITE_URL=https://<your-site>.pages.dev`, change the build
  command to `npm run sitemap && npm run build` (so `public/sitemap.xml` and
  `public/robots.txt` are regenerated for that host), and switch it back once
  the custom domain is live.
- **No SPA rewrite is needed** — with no `404.html` in the output, Cloudflare
  Pages serves `index.html` for unknown paths automatically. Do not add a
  `_redirects` catch-all (see *SPA routing* above).

### 2b. Frontend on Cloudflare Workers (static assets)

Cloudflare is unifying Pages into Workers, and the dashboard now also creates a
Worker with a `*.workers.dev` URL for static sites. The rules are different from
Pages, and one mistake produces a **blank page**.

> **Upload the build output, never the source tree.** `frontend/index.html` is a
> Vite *source* file — it points at `/src/main.tsx`, which a browser cannot
> execute. Uploading `frontend/` (or the repo root) therefore serves TypeScript
> sources and renders nothing. Always build first and deploy **`frontend/dist`**.

Configuration lives in [`frontend/wrangler.jsonc`](../frontend/wrangler.jsonc):

```jsonc
{
  "name": "formfitindia",
  "main": "worker/index.ts",          // /api/* ──▶ FastAPI proxy
  "compatibility_date": "2026-10-16",
  "assets": {
    "directory": "./dist",
    "html_handling": "drop-trailing-slash",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]     // only API paths reach the Worker
  },
  "vars": { "API_ORIGIN": "https://formfitindia.onrender.com" }
}
```

- `assets.directory: "./dist"` — only the build output is uploaded.
- `assets.html_handling: "drop-trailing-slash"` — serves `/pdf/merge` at that
  exact URL instead of redirecting to `/pdf/merge/`, matching the canonical tags
  and sitemap. The default (`auto-trailing-slash`) adds the slash and would make
  every canonical URL a redirect.
- `assets.not_found_handling: "single-page-application"` — a navigation to an
  unknown path is served `index.html`, so deep links and refreshes work. Without
  it, `/pdf/merge` returns 404.
- `main` + `assets.run_worker_first: ["/api/*"]` — API requests are proxied to
  the backend; every other path is untouched by the Worker.
- `name` must match the existing Worker (`formfitindia` here) so a deploy updates
  it instead of creating a second one.

**Deploy from your machine** (Wrangler needs **Node.js 22+** — `nvm use 22`):

```bash
cd frontend
npm run deploy          # = npm run build:seo && npx wrangler deploy
# or, step by step:
npm run build           # tsc -b && vite build       →  dist/
npx wrangler login      # once per machine
npx wrangler deploy     # uploads ./dist using wrangler.jsonc
```

**Or let Cloudflare build it** — connect the repository to the Worker
(**Workers Builds**), then set:

| Setting | Value |
| --- | --- |
| Root directory | `frontend` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Build variable | `NODE_VERSION=22` |
| Build variable | `VITE_SITE_URL=https://formfitindia.in` |
| Build variable | `VITE_API_BASE_URL=https://<your-service>.onrender.com` — only if you are *not* using the Worker proxy |

**Or upload manually**: open the Worker → *Upload assets* (or delete the current
files first) and drag the **contents** of `frontend/dist` — `index.html`,
`assets/`, `image/`, `pdf/`, … — not the `frontend` folder itself.

> ⚠️ **Prefer `npm run deploy` (or the GitHub Action).** A manual asset upload
> replaces the whole Worker version, so the `main` script — the `/api/*` proxy —
> is dropped with it, and every file tool breaks. Likewise, do **not** use the
> dashboard's *Rollback*: rolling back to an earlier version restores whatever
> that version contained (an early one served the TypeScript source, which
> renders as a **blank page**). Roll *forward* by deploying the current code.

After a source-tree upload has happened, redeploying `dist/` overwrites it; the
old `/src/...`, `/package.json` and `/public/...` paths disappear.

### 3. Pre-rendered SEO (optional upgrade)

`npm run build` ships the client-rendered SPA shell. For fully static,
crawler-ready HTML on every route, run the pre-render step at build time:

```bash
npm run build:seo   # sitemap → build → prerender → verify
```

This needs a headless Chrome. On a Mac, `npm run deploy` picks up the installed
Google Chrome and pre-renders automatically, so the Worker serves static HTML for
every route.

The **Cloudflare build image has no Chrome**, so a Git-connected Cloudflare build
skips this step (it warns and continues). To keep full static SEO *and* deploy on
every push, use the committed GitHub Action — see below.

### 3b. Auto-deploy on push (GitHub Actions)

[`.github/workflows/deploy-frontend.yml`](../.github/workflows/deploy-frontend.yml)
runs on every push to `main` that touches `frontend/**`:

```
checkout → Node 22 → npm ci → npm run lint
        → npm run build:seo   (runs on ubuntu-latest, which ships Chrome)
        → npx wrangler deploy (uploads frontend/dist)
```

It deploys with `PRERENDER_STRICT=1`, so a missing browser fails the build
rather than silently shipping an un-pre-rendered site.

**One-time setup:**

1. Cloudflare → **My Profile → API Tokens → Create Token** → use the
   **"Edit Cloudflare Workers"** template → *Continue → Create Token* → copy it.
2. GitHub repo → **Settings → Secrets and variables → Actions** →
   *New repository secret* → name `CLOUDFLARE_API_TOKEN`, paste the token.
3. *(optional)* Add these **Variables** (same screen, *Variables* tab):
   - `VITE_SITE_URL` — the canonical origin if it differs from the repo default
     `https://formfitindia.in`.
   - `VITE_API_BASE_URL` — **not needed** here: the deployed Worker proxies
     `/api/*` to the backend, so the app uses same-origin calls. Set it only if
     you deliberately bypass the proxy.
   - `CLOUDFLARE_ACCOUNT_ID` — only if you move to a different account.

Until the secret exists the workflow still runs, builds successfully, and emits
a warning instead of deploying. Add the secret and re-run it (or push again) to
publish.

### 4. Post-deploy checklist

- [ ] Homepage and all tool categories load over HTTPS.
- [ ] Image, PDF, Excel and Word tools process a file and return a download.
- [ ] A direct deep link (e.g. `/pdf/merge`) works on refresh.
- [ ] Oversized/invalid uploads are rejected with a clear message.
- [ ] Canonical/OG tags and `sitemap.xml` show the **live** host.
- [ ] `/docs` is disabled (`DEBUG=false`) and CORS only allows your origin.

### 5. Enabling the database later (Supabase)

Optional. Nothing on the site needs it: the tools are stateless, and accounts,
saved history and the job queue stay off while `DB_ENABLED=false`. Do this only
when you want sign-in or opt-in history.

> **Skip Supabase's "Connect GitHub" step.** It deploys SQL found in
> `supabase/migrations/` on every push, but this project versions its schema with
> **Alembic** (`backend/alembic/versions/`, see [DATABASE.md](DATABASE.md)). Two
> tools owning one schema drift apart — let Alembic own it.

1. Create the Supabase project, then **Project Settings → Database → Connection
   string → Session pooler** and copy the URI. Use the **pooler** (IPv4), not the
   direct `db.<ref>.supabase.co` host, which is IPv6-only and not reliably
   reachable from Render.

   ```text
   postgresql://postgres.<ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```

   - Port **5432** (session mode). Port 6543 is the transaction pooler, which
     breaks prepared statements.
   - Keep the `postgres.<ref>` username; a bare `postgres` is rejected by the
     pooler.
   - The password is **percent-encoded** in the URI (`/` → `%2F`, `@` → `%40`,
     `:` → `%3A`). Generated Supabase passwords often contain those characters,
     so copy the string from the dashboard instead of typing it. `alembic/env.py`
     escapes `%` before handing the DSN to Alembic, so migrations accept it.
   - `<region>` must match the project's region (`ap-northeast-1` for Tokyo,
     `ap-southeast-1` for Singapore, …). Create the project in the region closest
     to your Render service — the API talks to the database on every request.
2. Add these to the Render service (Environment):
   - `DATABASE_URL=<pooler URI>`
   - `DB_ENABLED=true`
   - `AUTH_SECRET_KEY=<strong random value>` — sessions/tokens are signed with it
     (`python -c "import secrets; print(secrets.token_urlsafe(48))"`)
   - `FRONTEND_BASE_URL=https://formfitindia.ravindrsharma99.workers.dev`
   - optionally `CORS_ORIGINS` — only needed if a browser calls the API
     directly; the Worker proxy makes it same-origin
3. Apply the schema, pointed at Supabase:

   ```bash
   cd backend
   DATABASE_URL='<pooler URI>' ./venv/bin/alembic upgrade head
   ```

   The API also creates missing tables on startup, but Alembic owns the schema
   history — run this so `alembic_version` is correct.

   That same command also **locks down Supabase's Data API** (migration
   `8f2c41d7b9a3`). Supabase publishes the `public` schema through PostgREST,
   grants `anon`/`authenticated` full table privileges, and leaves row level
   security *off* on tables created with SQL — so the publishable key, the one
   Supabase tells you to ship in front-end code, can read **and write** every
   table, including `users.password_hash` and the account-takeover tokens in
   `password_reset_tokens`. The migration enables RLS and revokes both roles
   (plus the matching default privileges, so future tables stay closed — the
   later `email_verification_tokens` table is born without public grants and gets
   RLS enabled by its own migration). This
   API talks to Postgres directly as the table owner, and the owner bypasses
   RLS, so nothing about the application changes. `service_role` keeps its
   grants by design — it is a server-side credential, so rotate it if it leaks
   rather than relying on RLS to contain it.

   Verify it took effect:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' \
     'https://<ref>.supabase.co/rest/v1/users?select=*&limit=1' \
     -H 'apikey: <publishable key>'   # 401 (was 200)
   ```
4. Restart and check:

   ```bash
   curl -s https://formfitindia.onrender.com/api/v1/health
   # {"status":"ok",...,"database":"connected"}
   ```

   `disabled` → `DB_ENABLED=false` or no `DATABASE_URL`; `not_initialized` → the
   engine never started; `error` → cannot connect (usually a wrong password, or
   the IPv6-only direct host instead of the pooler).

## Containerisation

Out of scope for now. This guide targets a traditional process deployment
(systemd + a reverse proxy). A `backend/Dockerfile` exists in the tree but is not
maintained as part of this document; if you adopt containers, remember that the
in-process job worker and the in-memory rate limiter assume a **single** app
process — scale the API behind a shared queue/limiter rather than naively adding
replicas.

## Privacy & security checklist

- [ ] Serve over HTTPS only (TLS terminated at the proxy).
- [ ] Set `ENVIRONMENT=production` (enables HSTS) and `DEBUG=false`.
- [ ] Restrict `CORS_ORIGINS` to known origins (exact match, no wildcards).
- [ ] Set `TRUSTED_HOSTS` to your real hostnames (not `*`).
- [ ] Decide on rate limiting (`RATE_LIMIT_ENABLED`) and, if you need a strict
      cluster-wide limit, back it with a shared store or the proxy.
- [ ] Set a strong `AUTH_SECRET_KEY` (never ship the default).
- [ ] Enforce upload limits at the proxy level as well.
- [ ] Run `alembic upgrade head` on deploy (metadata schema only). With Supabase
      this also closes the Data API (RLS + revoked `anon`/`authenticated`); check
      once that the publishable key gets a `401` from `/rest/v1/`.
- [ ] Rotate the Supabase keys if the publishable or secret key has ever been
      shared, and keep the secret/`service_role` key off the client.
- [ ] Schedule `TempStorage.cleanup_expired()` (runs automatically on startup
      and opportunistically; add a cron if you want a hard guarantee).
- [ ] Confirm history/job TTLs match your privacy policy
      (`HISTORY_RETENTION_HOURS`, `JOB_RESULT_TTL_SECONDS`).
- [ ] Never log file contents.

## Scaling notes

- With `DB_ENABLED=false` the backend is fully stateless — run as many replicas
  as you like behind a load balancer.
- With `DB_ENABLED=true`, use connection pooling and a single writer. Accounts,
  history and jobs all read/write this database.
- The in-process job worker is intended for a single node. To scale the queue
  horizontally, replace `app/core/worker.py` with an external broker/worker
  (Celery, RQ, etc.) — `app/services/job_service.py` is queue-agnostic.
- The in-memory rate limiter is also per-process: with several workers/replicas
  the effective limit multiplies. Use a shared store or the reverse proxy's
  limiter for a strict cluster-wide cap.
- File processing is CPU-bound; size workers to available cores.
- Offload large batches to the job queue (`POST /api/v1/jobs`) instead of
  holding long HTTP requests open.
