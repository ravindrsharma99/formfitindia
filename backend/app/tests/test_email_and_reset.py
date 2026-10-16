"""Tests for email delivery, the email-a-document endpoint and password resets.

No real SMTP server is ever contacted: email is forced off (or ``send_email``
is monkeypatched) so the suite stays offline and deterministic.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core import database
from app.core.config import settings
from app.main import app
from app.services import email_service


@pytest.fixture(scope="module")
def client():
    prev_enabled, prev_url = settings.db_enabled, settings.database_url
    settings.db_enabled = True
    settings.database_url = "sqlite:///:memory:"
    with TestClient(app) as test_client:
        yield test_client
    database.dispose_engine()
    settings.db_enabled, settings.database_url = prev_enabled, prev_url


@pytest.fixture(autouse=True)
def _local_env(monkeypatch):
    """Force email off and debug on for deterministic local tests."""
    monkeypatch.setattr(settings, "smtp_enabled", False)
    monkeypatch.setattr(settings, "smtp_host", "")
    monkeypatch.setattr(settings, "smtp_username", "")
    monkeypatch.setattr(settings, "smtp_password", "")
    monkeypatch.setattr(settings, "debug", True)
    yield


def _register(client: TestClient, email: str, password: str = "password123") -> str:
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "display_name": "Tester"},
    )
    assert r.status_code == 201, r.text
    return r.json()["access_token"]


# --------------------------------------------------------------------------- #
# Forgot / reset password
# --------------------------------------------------------------------------- #

def test_forgot_password_unknown_email_is_generic(client):
    r = client.post(
        "/api/v1/auth/forgot-password", json={"email": "nobody@example.com"}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["message"]
    assert body["dev_token"] is None
    assert body["delivered"] is False


def test_forgot_password_configured_smtp_omits_dev_token(client, monkeypatch):
    _register(client, "configured@example.com")
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")

    sent = {}

    async def fake_send(to, subject, body, attachments=None):
        sent.update(to=to, subject=subject)
        return True

    monkeypatch.setattr(email_service, "send_email", fake_send)

    r = client.post(
        "/api/v1/auth/forgot-password", json={"email": "configured@example.com"}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["delivered"] is True
    assert body["dev_token"] is None
    assert sent["to"] == "configured@example.com"


def test_forgot_password_rejects_invalid_email(client):
    r = client.post("/api/v1/auth/forgot-password", json={"email": "not-an-email"})
    assert r.status_code == 422


def test_reset_password_full_flow(client):
    email = "reset-flow@example.com"
    _register(client, email, "oldpassword1")

    requested = client.post("/api/v1/auth/forgot-password", json={"email": email})
    assert requested.status_code == 200, requested.text
    token = requested.json()["dev_token"]
    assert token  # debug + SMTP off => token returned for local testing

    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "brandnewpass1"},
    )
    assert reset.status_code == 200, reset.text
    assert reset.json()["message"]

    new_login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": "brandnewpass1"}
    )
    assert new_login.status_code == 200, new_login.text

    old_login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": "oldpassword1"}
    )
    assert old_login.status_code == 401


def test_reset_password_is_single_use(client):
    email = "single-use@example.com"
    _register(client, email, "oldpassword1")
    token = client.post(
        "/api/v1/auth/forgot-password", json={"email": email}
    ).json()["dev_token"]

    first = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "firstnewpass1"},
    )
    assert first.status_code == 200, first.text

    second = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "secondnewpass1"},
    )
    assert second.status_code == 400


def test_reset_password_with_bogus_token_fails(client):
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"token": "not-a-real-token", "new_password": "whatever123"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_reset_password_rejects_short_password(client):
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"token": "whatever", "new_password": "short"},
    )
    assert r.status_code == 422


# --------------------------------------------------------------------------- #
# Email a document
# --------------------------------------------------------------------------- #

def test_email_document_without_smtp_is_unavailable(client):
    r = client.post(
        "/api/v1/email/document",
        data={"recipient": "friend@example.com", "text": "Hello from FormFit"},
    )
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "service_unavailable"


def test_email_document_requires_file_or_text(client):
    r = client.post(
        "/api/v1/email/document", data={"recipient": "friend@example.com"}
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_email_document_rejects_invalid_recipient(client):
    r = client.post(
        "/api/v1/email/document",
        data={"recipient": "not-an-email", "text": "Hello"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_email_document_sends_when_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")

    captured = {}

    async def fake_send(to, subject, body, attachments=None):
        captured.update(to=to, subject=subject, body=body, attachments=attachments)
        return True

    monkeypatch.setattr(email_service, "send_email", fake_send)

    r = client.post(
        "/api/v1/email/document",
        data={"recipient": "friend@example.com", "text": "Hello from FormFit"},
    )
    assert r.status_code == 200, r.text
    assert captured["to"] == "friend@example.com"
    assert captured["body"] == "Hello from FormFit"
    assert captured["attachments"] is None
