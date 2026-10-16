# Database

FormFit India stores **metadata only** in PostgreSQL — never the content of the
files you process. The database powers the optional account and background
features:

| Feature                 | Tables used                                        |
| ----------------------- | -------------------------------------------------- |
| Accounts, profile & auth| `users`                                            |
| Password reset          | `password_reset_tokens`                            |
| Email confirmation      | `email_verification_tokens`                        |
| Opt-in saved history    | `processing_records`                               |
| Background job queue    | `jobs`                                             |
| Tool usage analytics    | `tool_usage`                                       |

Processing itself stays stateless: files live in temporary storage with a TTL
and are removed automatically.

## Is the database required?

**No.** The app runs fully without it for every file-processing tool:

```
DB_ENABLED=false          # file processing works; accounts/history/jobs return 503
```

The database is required only if you want the account features (registration,
login, the profile page), saved history, or the background job queue.

## Quick start (local, PostgreSQL)

Prerequisites: PostgreSQL 14+ installed and running, and `psql` able to reach it.

```bash
# One-time: create the role + database and run migrations
make db-setup
```

This runs [`scripts/db_setup.sh`](../scripts/db_setup.sh), which is **idempotent**:
it creates the `formfit` role and `formfit` database if missing, then brings the
schema to head. It uses `DB_NAME`/`DB_USER`/`DB_PASSWORD`/`DB_HOST`/`DB_PORT`
environment overrides (defaults match `backend/.env.example`).

Then point the backend at it in `backend/.env`:

```
DB_ENABLED=true
DATABASE_URL=postgresql+psycopg2://formfit:formfit@localhost:5432/formfit
```

Restart the API. `GET /api/v1/health` should now report `"database": "connected"`.

## Quick start (local, SQLite — zero extra dependencies)

If you don't want to run PostgreSQL at all, SQLite works for local development:

```
DB_ENABLED=true
DATABASE_URL=sqlite:///./formfit.db
```

## Migrations (Alembic)

Schema changes are versioned with Alembic. Config lives in `backend/alembic/`,
and `alembic/env.py` reads the URL from the app's settings, so migrations always
target the same database as the running app.

```bash
make db-revision m="add optional field to users"   # autogenerate a migration
make db-migrate                                    # apply (alembic upgrade head)
make db-current                                    # show the applied revision
```

Equivalent raw commands from `backend/`:

```bash
source venv/bin/activate
alembic revision --autogenerate -m "describe change"
alembic upgrade head
alembic current
```

> **Note on first run.** The app also calls `Base.metadata.create_all()` at
> startup, which is idempotent and convenient for development. For an existing
> database whose tables were created that way, run `alembic stamp head` once so
> Alembic considers it at the current revision before applying future migrations.

## Tables

| Table                | Purpose                                                            |
| -------------------- | ------------------------------------------------------------------ |
| `users`              | Email (unique), bcrypt password hash, `display_name`, `is_active`, the `save_history` opt-in flag and the `email_verified` confirmation flag. |
| `password_reset_tokens` | Single-use, hashed, time-limited password-reset tokens (TTL).   |
| `email_verification_tokens` | Single-use, hashed, time-limited sign-up confirmation tokens (TTL); a new one invalidates any outstanding ones. |
| `processing_records` | One row per opt-in history entry; output bytes stored short-lived. |
| `jobs`               | Background job queue rows (`queued` → `running` → `done`/`error`). |
| `tool_usage`         | Aggregate per-tool run counters used by `/history/analytics`.      |
| `alembic_version`    | Alembic's current schema revision (managed by Alembic).            |

## Retention & privacy

- **History outputs** are kept for `HISTORY_RETENTION_HOURS` (default 72 h) and
  are deleted with their record.
- **Job results** are kept for `JOB_RESULT_TTL_SECONDS` (default 1 h).
- **Temporary processing files** are swept by `TEMP_DIR_TTL_SECONDS` (default
  15 min).
- Nothing is stored unless the user opts in. Set `HISTORY_ENABLED=false` to
  disable saved history entirely.

## Production checklist

- [ ] Use a dedicated PostgreSQL user with a strong password; restrict network
      access to the database.
- [ ] Set a real `AUTH_SECRET_KEY` (the default is dev-only). Generate one with
      `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
- [ ] Run migrations as part of your deploy (`alembic upgrade head`).
- [ ] Point the backend at a single writer or use connection pooling; the app
      opens a SQLAlchemy pool against `DATABASE_URL`.
- [ ] Back up the `users` table if accounts matter to you.
