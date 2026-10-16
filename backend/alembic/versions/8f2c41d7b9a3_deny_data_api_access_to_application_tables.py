"""Deny Data API access to application tables.

Supabase exposes the ``public`` schema through PostgREST, grants ``anon`` and
``authenticated`` full table privileges, and leaves row level security *disabled*
on tables created with SQL (only the Table Editor turns it on). The net effect is
that the publishable key -- the one Supabase expects you to ship in front-end
code -- can read *and write* every table here, including ``users.password_hash``
and ``password_reset_tokens`` (account-takeover tokens).

This API never uses the Data API: it connects straight to Postgres as the table
owner. The owner bypasses RLS, so enabling RLS (which denies every policy-less
role by default) and revoking anon/authenticated closes the exposure without
affecting the application.

Two details make the migration safe to run against a live managed database:

* everything happens inside a ``DO`` block built from static SQL, so the
  migration also works in offline mode (``alembic upgrade --sql`` has no
  connection to query for role existence) and is a no-op where the Supabase
  roles are absent;
* a single ``LOCK TABLE`` takes every table lock in one ordered step. Looping
  ``ALTER TABLE``/``REVOKE`` acquires them incrementally, which can deadlock
  against the background workers a managed Postgres runs (Supabase's Realtime
  and autovacuum both touch these tables). If the lock still cannot be had
  within 15s the transaction aborts cleanly and can simply be re-run.

Non-Postgres backends, such as the SQLite used by the test suite, skip it.

Revision ID: 8f2c41d7b9a3
Revises: c3f1a9b27e10
"""
from __future__ import annotations

from alembic import op

revision = "8f2c41d7b9a3"
down_revision = "c3f1a9b27e10"
branch_labels = None
depends_on = None

# Every table this project owns in the public schema.
TABLES = (
    "users",
    "tool_usage",
    "processing_records",
    "password_reset_tokens",
    "jobs",
    "alembic_version",
)

# Roles reachable with a key that is safe to publish (anon) or by any signed-in
# user (authenticated). service_role is deliberately left alone: it is a
# server-side credential that bypasses RLS by design, so rotate it if it leaks.
PUBLIC_ROLES = ("anon", "authenticated")

_TABLES_SQL = ", ".join(f'"{table}"' for table in TABLES)
_TABLE_ARRAY = ", ".join(f"'{table}'" for table in TABLES)
_ROLE_ARRAY = ", ".join(f"'{role}'" for role in PUBLIC_ROLES)

_UPGRADE_SQL = f"""
SET LOCAL lock_timeout = '15s';
LOCK TABLE {_TABLES_SQL} IN ACCESS EXCLUSIVE MODE;

DO $formfit$
DECLARE
    tbl text;
    public_role text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[{_TABLE_ARRAY}]
    LOOP
        EXECUTE 'ALTER TABLE ' || quote_ident(tbl) || ' ENABLE ROW LEVEL SECURITY';
    END LOOP;
    FOREACH public_role IN ARRAY ARRAY[{_ROLE_ARRAY}]
    LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = public_role) THEN
            EXECUTE 'REVOKE ALL ON TABLE {_TABLES_SQL} FROM ' || quote_ident(public_role);
            EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM '
                    || quote_ident(public_role);
        END IF;
    END LOOP;
END
$formfit$;
"""

_DOWNGRADE_SQL = f"""
SET LOCAL lock_timeout = '15s';
LOCK TABLE {_TABLES_SQL} IN ACCESS EXCLUSIVE MODE;

DO $formfit$
DECLARE
    tbl text;
    public_role text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[{_TABLE_ARRAY}]
    LOOP
        EXECUTE 'ALTER TABLE ' || quote_ident(tbl) || ' DISABLE ROW LEVEL SECURITY';
    END LOOP;
    FOREACH public_role IN ARRAY ARRAY[{_ROLE_ARRAY}]
    LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = public_role) THEN
            EXECUTE 'GRANT ALL ON TABLE {_TABLES_SQL} TO ' || quote_ident(public_role);
            EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO '
                    || quote_ident(public_role);
        END IF;
    END LOOP;
END
$formfit$;
"""


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(_UPGRADE_SQL)


def downgrade() -> None:
    """Restore Supabase's defaults (Data API access to every table)."""
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(_DOWNGRADE_SQL)
