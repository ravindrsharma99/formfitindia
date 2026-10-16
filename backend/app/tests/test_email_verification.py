"""Tests for the sign-up email-verification flow.

No real SMTP server is ever contacted: email is either forced off (and the
development ``dev_token`` used instead) or ``send_email`` is monkeypatched, so
the suite stays offline and deterministic.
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
    """Force email off, debug on and verification optional for every test."""
    monkeypatch.setattr(settings, "smtp_enabled", False)
    monkeypatch.setattr(settings, "smtp_host", "")
    monkeypatch.setattr(settings, "smtp_username", "")
    monkeypatch.setattr(settings, "smtp_password", "")
    monkeypatch.setattr(settings, "debug", True)
    monkeypatch.setattr(settings, "email_verification_required", False)
    monkeypatch.setattr(settings, "email_verification_expire_minutes", 60 * 24)
    yield


def _register(client: TestClient, email: str, password: str = "password1") -> dict:
    response = client.post(
        "/api/v1/auth/register", json={"email": email, "password": password}
    )
    assert response.status_code == 201, response.text
    return response.json()


def _auth_header(payload: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {payload['access_token']}"}


def _configure_smtp(monkeypatch) -> dict:
    """Turn SMTP on and capture the message instead of sending it."""
    sent: dict = {}
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")

    async def fake_send(to, subject, body, attachments=None):
        sent.update(to=to, subject=subject, body=body)
        return True

    monkeypatch.setattr(email_service, "send_email", fake_send)
    return sent


# --- registration ---------------------------------------------------------


def test_register_marks_account_unverified_and_returns_dev_token(client):
    payload = _register(client, "unverified@example.com")

    assert payload["user"]["email_verified"] is False
    assert payload["email_verification_sent"] is False
    # debug + SMTP off => the raw token is handed back for local testing only.
    assert payload["dev_token"]
    assert payload["access_token"]


def test_register_sends_verification_email_when_configured(client, monkeypatch):
    sent = _configure_smtp(monkeypatch)

    payload = _register(client, "sent@example.com")

    assert payload["email_verification_sent"] is True
    assert payload["dev_token"] is None
    assert payload["user"]["email_verified"] is False
    assert sent["to"] == "sent@example.com"
    assert "confirm" in sent["subject"].lower()
    assert "/verify-email?token=" in sent["body"]


# --- verifying ------------------------------------------------------------


def test_verify_email_confirms_the_account(client):
    payload = _register(client, "confirm@example.com")
    token = payload["dev_token"]

    verified = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert verified.status_code == 200, verified.text
    body = verified.json()
    assert body["email"] == "confirm@example.com"
    assert body["email_verified"] is True

    me = client.get("/api/v1/auth/me", headers=_auth_header(payload))
    assert me.status_code == 200, me.text
    assert me.json()["email_verified"] is True


def test_verify_email_is_idempotent(client):
    """Mail clients pre-fetch links, so a second hit must not error."""
    payload = _register(client, "idempotent@example.com")
    token = payload["dev_token"]

    first = client.post("/api/v1/auth/verify-email", json={"token": token})
    second = client.post("/api/v1/auth/verify-email", json={"token": token})

    assert first.status_code == 200, first.text
    assert second.status_code == 200, second.text
    assert "already" in second.json()["message"].lower()


def test_verify_email_rejects_an_unknown_token(client):
    response = client.post("/api/v1/auth/verify-email", json={"token": "nope"})
    assert response.status_code == 400


def test_verify_email_rejects_an_expired_token(client, monkeypatch):
    monkeypatch.setattr(settings, "email_verification_expire_minutes", 0)
    payload = _register(client, "expired@example.com")
    token = payload["dev_token"]

    response = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert response.status_code == 400


# --- resending ------------------------------------------------------------


def test_resend_verification_without_a_session_needs_an_email(client):
    """A signed-out caller must say which address to re-send to."""
    response = client.post("/api/v1/auth/resend-verification")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "validation_error"


def test_resend_verification_works_signed_out(client, monkeypatch):
    """The whole point: an unconfirmed user who cannot sign in can still ask
    for a fresh link, using only the address they registered with."""
    sent = _configure_smtp(monkeypatch)
    _register(client, "stranded@example.com")
    sent.clear()  # ignore the message register itself sent

    response = client.post(
        "/api/v1/auth/resend-verification", json={"email": "stranded@example.com"}
    )
    assert response.status_code == 200, response.text
    assert response.json()["delivered"] is True
    assert sent["to"] == "stranded@example.com"


def test_resend_verification_signed_out_hides_unknown_addresses(client, monkeypatch):
    """Unknown and already-confirmed addresses must look identical to a real send."""
    # Confirm an account while mail is off, so the development shortcut hands
    # back the raw token.
    confirmed = _register(client, "already-done@example.com")
    client.post("/api/v1/auth/verify-email", json={"token": confirmed["dev_token"]})

    sent = _configure_smtp(monkeypatch)

    unknown = client.post(
        "/api/v1/auth/resend-verification", json={"email": "nobody@example.com"}
    )
    assert unknown.status_code == 200, unknown.text
    assert unknown.json()["delivered"] is True
    assert sent == {}  # nothing was actually emailed

    second = client.post(
        "/api/v1/auth/resend-verification", json={"email": "already-done@example.com"}
    )
    assert second.status_code == 200, second.text
    assert second.json()["delivered"] is True
    assert sent == {}


def test_resend_verification_issues_a_fresh_link(client):
    payload = _register(client, "resend@example.com")
    first_token = payload["dev_token"]
    headers = _auth_header(payload)

    resent = client.post("/api/v1/auth/resend-verification", headers=headers)
    assert resent.status_code == 200, resent.text
    second_token = resent.json()["dev_token"]
    assert second_token and second_token != first_token

    # Issuing a new link invalidates the previous one.
    stale = client.post("/api/v1/auth/verify-email", json={"token": first_token})
    assert stale.status_code == 400

    fresh = client.post("/api/v1/auth/verify-email", json={"token": second_token})
    assert fresh.status_code == 200, fresh.text


def test_resend_verification_after_confirming(client):
    payload = _register(client, "resend-verified@example.com")
    headers = _auth_header(payload)
    client.post("/api/v1/auth/verify-email", json={"token": payload["dev_token"]})

    response = client.post("/api/v1/auth/resend-verification", headers=headers)
    assert response.status_code == 200, response.text
    assert response.json()["delivered"] is False
    assert "already" in response.json()["message"].lower()


# --- the optional enforcement switch --------------------------------------


def test_login_requires_verification_only_when_enabled_and_smtp_works(
    client, monkeypatch
):
    _configure_smtp(monkeypatch)
    monkeypatch.setattr(settings, "email_verification_required", True)

    payload = _register(client, "gate@example.com")
    assert payload["email_verification_required"] is True
    blocked = client.post(
        "/api/v1/auth/login", json={"email": "gate@example.com", "password": "password1"}
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "email_not_verified"
    assert "confirm" in blocked.json()["error"]["message"].lower()


def test_register_reports_that_confirming_is_optional_by_default(client):
    """With the switch off (or no SMTP) the UI must not claim confirming is required."""
    payload = _register(client, "optional@example.com")
    assert payload["email_verification_required"] is False


def test_login_is_never_blocked_without_smtp(client, monkeypatch):
    """A broken mail setup must not lock anyone out of their account."""
    monkeypatch.setattr(settings, "email_verification_required", True)

    _register(client, "no-smtp-gate@example.com")
    allowed = client.post(
        "/api/v1/auth/login",
        json={"email": "no-smtp-gate@example.com", "password": "password1"},
    )
    assert allowed.status_code == 200, allowed.text
