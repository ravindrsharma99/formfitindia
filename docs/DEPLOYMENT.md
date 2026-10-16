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

# Email / SMTP (optional — enables password-reset emails and email-a-document)
SMTP_ENABLED=false
SMTP_HOST=
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM=FormFit India <no-reply@yourdomain.com>
SMTP_USE_TLS=true
PASSWORD_RESET_EXPIRE_MINUTES=30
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
# Point the app at your deployed API
echo "VITE_API_BASE_URL=https://api.yourdomain.com" > .env.production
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

- **Netlify**: `redirects` file or `_redirects` with `/*  /index.html  200`.
- **Vercel**: `vercel.json` rewrite of `/(.*)` to `/`.
- **Nginx**:
  ```nginx
  location / {
    try_files $uri $uri/ /index.html;
  }
  ```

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
- [ ] Run `alembic upgrade head` on deploy (metadata schema only).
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
