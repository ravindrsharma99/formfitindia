"""Regression tests for the Alembic environment.

Managed Postgres providers hand out connection strings with a URL-encoded
password (Supabase's pooler URIs routinely contain ``%2F``/``%40``/``%3A``
because generated passwords include ``/``, ``@`` and ``:``). Alembic keeps the
DSN in a ``ConfigParser`` section, where ``%`` starts an interpolation escape,
so a raw encoded password used to abort *every* migration run with
``ValueError: invalid interpolation syntax`` -- while the API itself connected
just fine, since SQLAlchemy parses the same URL without complaint.
"""
from __future__ import annotations

import contextlib
import io
from pathlib import Path

from alembic import command
from alembic.config import Config

from app.core.config import settings

BACKEND_DIR = Path(__file__).resolve().parents[2]

# A DSN shaped exactly like a Supabase Session-pooler URI, with every
# character class that gets percent-encoded in a password.
ENCODED_URL = (
    "postgresql+psycopg2://postgres.abcdefghijklmnop:p%2Fass%40word%3A"
    "@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
)


def test_alembic_upgrade_accepts_url_encoded_password(monkeypatch):
    """Migrations must run when the DSN contains percent-encoded characters."""
    monkeypatch.setattr(settings, "database_url", ENCODED_URL)

    # Offline mode: emits SQL without connecting, but still executes env.py --
    # which is where the URL reaches ConfigParser.
    cfg = Config()
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))

    emitted = io.StringIO()
    with contextlib.redirect_stdout(emitted):
        command.upgrade(cfg, "head", sql=True)

    sql = emitted.getvalue()
    assert "CREATE TABLE users" in sql
    # Proof it walked the whole chain, not just the first revision.
    assert "password_reset_tokens" in sql
    assert "email_verification_tokens" in sql
    # The RLS hardening is static SQL, so it is emitted offline too -- a DO block
    # that queried for role existence would not survive `upgrade --sql`.
    assert "ENABLE ROW LEVEL SECURITY" in sql


def test_alembic_config_round_trip_preserves_the_dsn():
    """What SQLAlchemy reads back must be byte-identical to the original DSN."""
    cfg = Config()
    cfg.set_main_option("sqlalchemy.url", ENCODED_URL.replace("%", "%%"))
    assert cfg.get_main_option("sqlalchemy.url") == ENCODED_URL
