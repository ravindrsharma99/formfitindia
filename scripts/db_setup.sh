#!/usr/bin/env bash
#
# FormFit India — one-time database provisioning (idempotent).
#
# Creates the PostgreSQL role + database named in the environment (defaults
# match backend/.env.example) and runs migrations to bring the schema to head.
# Safe to run repeatedly.
#
# Requirements:
#   - PostgreSQL server running and reachable
#   - `psql`/`createdb` able to connect to the `postgres` maintenance DB as a
#     superuser (on macOS Homebrew that is your own login user, e.g. via
#     `psql -d postgres`). Adjust the connection below for other setups.
#
# Environment overrides (defaults align with backend/.env.example):
#   DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, MAINT_DB
set -euo pipefail

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-formfit}"
DB_USER="${DB_USER:-formfit}"
DB_PASSWORD="${DB_PASSWORD:-formfit}"
MAINT_DB="${MAINT_DB:-postgres}"

export PGHOST="$DB_HOST"
export PGPORT="$DB_PORT"

echo "==> Ensuring role '${DB_USER}' exists (password set)"
psql -d "$MAINT_DB" -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';
  ELSE
    ALTER ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';
  END IF;
END
\$\$;
SQL

echo "==> Ensuring database '${DB_NAME}' exists (owner ${DB_USER})"
if psql -d "$MAINT_DB" -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
  echo "    database '${DB_NAME}' already exists — skipping create"
else
  createdb -O "${DB_USER}" "${DB_NAME}"
  echo "    created database '${DB_NAME}'"
fi

echo "==> Running migrations to head (alembic)"
cd "$(dirname "$0")/../backend"
DATABASE_URL="postgresql+psycopg2://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_NAME}" \
  ./venv/bin/alembic upgrade head

echo "==> Done. '${DB_NAME}' is ready."
