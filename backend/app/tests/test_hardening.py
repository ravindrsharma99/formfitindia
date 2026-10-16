"""Tests for deployment hardening: security headers, CORS, rate limiting.

The rate limiter keeps module-global state, so the autouse fixture below resets
it around every test. Settings are toggled with ``monkeypatch`` (the app is
built once at import time; the middleware reads the flags per request).
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.middleware import rate_limiter
from app.main import app

client = TestClient(app)

# A cheap GET endpoint that lives under /api/v1/ and is not the health probe.
RATE_LIMITED_PATH = "/api/v1/ai/status"


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    rate_limiter.reset()
    yield
    rate_limiter.reset()


# --- Database outages must not take the service down ---

def test_service_survives_an_unreachable_database(monkeypatch):
    """A dead/paused database must not stop the stateless tools or the probe."""
    from app.core import database

    monkeypatch.setattr(settings, "db_enabled", True)
    # Nothing listens on port 1, so the startup connection is refused.
    monkeypatch.setattr(
        settings,
        "database_url",
        "postgresql+psycopg2://user:pw@127.0.0.1:1/nope",
    )
    database.dispose_engine()
    try:
        database.init_engine()  # must not raise
        assert database.db_status() == "error"

        health = client.get("/api/v1/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"
        assert health.json()["database"] == "error"

        # Stateless endpoints are unaffected.
        assert client.get(RATE_LIMITED_PATH).status_code in (200, 404)
    finally:
        database.dispose_engine()


# --- Security headers ---

def test_security_headers_present_on_normal_response():
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "permissions-policy" in r.headers


def test_hsts_absent_in_development(monkeypatch):
    monkeypatch.setattr(settings, "environment", "development")
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert "strict-transport-security" not in r.headers


def test_hsts_present_in_production(monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert "strict-transport-security" in r.headers
    assert "max-age=" in r.headers["strict-transport-security"]


def test_security_headers_can_be_disabled(monkeypatch):
    monkeypatch.setattr(settings, "security_headers_enabled", False)
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert "x-content-type-options" not in r.headers


# --- CORS ---

def test_cors_reflects_allowed_origin():
    origin = "http://localhost:5173"
    assert origin in settings.cors_origin_list
    r = client.get(RATE_LIMITED_PATH, headers={"Origin": origin})
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == origin


# --- Rate limiting ---

def test_rate_limit_disabled_by_default(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", False)
    for _ in range(10):
        r = client.get(RATE_LIMITED_PATH)
        assert r.status_code != 429


def test_rate_limit_returns_429_with_error_envelope(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "rate_limit_requests", 3)
    monkeypatch.setattr(settings, "rate_limit_window_seconds", 60)

    for _ in range(3):
        r = client.get(RATE_LIMITED_PATH)
        assert r.status_code == 200, r.text

    blocked = client.get(RATE_LIMITED_PATH)
    assert blocked.status_code == 429
    body = r = blocked.json()
    assert body["error"]["code"] == "rate_limited"
    assert body["error"]["message"]
    assert "retry-after" in blocked.headers
    assert int(blocked.headers["retry-after"]) >= 1


def test_rate_limit_skips_health_checks(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "rate_limit_requests", 1)
    monkeypatch.setattr(settings, "rate_limit_window_seconds", 60)
    for _ in range(5):
        r = client.get("/api/v1/health")
        assert r.status_code == 200


def test_rate_limit_skips_cors_preflight(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "rate_limit_requests", 1)
    monkeypatch.setattr(settings, "rate_limit_window_seconds", 60)
    origin = "http://localhost:5173"
    # Preflight must be answered by CORS regardless of the limiter.
    for _ in range(3):
        r = client.options(
            RATE_LIMITED_PATH,
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert r.status_code == 200
        assert r.headers["access-control-allow-origin"] == origin
