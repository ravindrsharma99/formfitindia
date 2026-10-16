"""Tests for the authenticated profile + change-password endpoints."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core import database
from app.core.config import settings
from app.main import app


@pytest.fixture(scope="module")
def client():
    prev_enabled, prev_url = settings.db_enabled, settings.database_url
    settings.db_enabled = True
    settings.database_url = "sqlite:///:memory:"
    with TestClient(app) as test_client:
        yield test_client
    database.dispose_engine()
    settings.db_enabled, settings.database_url = prev_enabled, prev_url


def _register(client: TestClient, email: str, password: str = "password123") -> str:
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "display_name": "Tester"},
    )
    assert r.status_code == 201, r.text
    return r.json()["access_token"]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# --------------------------------------------------------------------------- #
# Profile
# --------------------------------------------------------------------------- #

def test_me_returns_profile_details(client):
    token = _register(client, "profile1@example.com")
    r = client.get("/api/v1/auth/me", headers=_auth(token))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["email"] == "profile1@example.com"
    assert body["display_name"] == "Tester"
    assert body["save_history"] is False
    assert body["created_at"]


def test_update_display_name(client):
    token = _register(client, "profile2@example.com")
    r = client.patch(
        "/api/v1/auth/me", json={"display_name": "  Renamed  "}, headers=_auth(token)
    )
    assert r.status_code == 200, r.text
    assert r.json()["display_name"] == "Renamed"


# --------------------------------------------------------------------------- #
# Change password
# --------------------------------------------------------------------------- #

def test_change_password_happy_path(client):
    email = "changepw1@example.com"
    token = _register(client, email, "password123")

    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "password123", "new_password": "newpassword456"},
        headers=_auth(token),
    )
    assert r.status_code == 200, r.text
    assert r.json()["message"]

    # Old password no longer works, the new one does.
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": email, "password": "password123"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": email, "password": "newpassword456"}
        ).status_code
        == 200
    )


def test_change_password_wrong_current_password(client):
    token = _register(client, "changepw2@example.com", "password123")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "not-the-password", "new_password": "newpassword456"},
        headers=_auth(token),
    )
    assert r.status_code == 401, r.text


def test_change_password_rejects_same_password(client):
    token = _register(client, "changepw3@example.com", "password123")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "password123", "new_password": "password123"},
        headers=_auth(token),
    )
    assert r.status_code == 400, r.text


def test_change_password_rejects_short_new_password(client):
    token = _register(client, "changepw4@example.com", "password123")
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "password123", "new_password": "short"},
        headers=_auth(token),
    )
    assert r.status_code == 422, r.text


def test_change_password_requires_auth(client):
    r = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "password123", "new_password": "newpassword456"},
    )
    assert r.status_code in (401, 403), r.text
