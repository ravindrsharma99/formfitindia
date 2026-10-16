"""Phase 2 tests: auth, history, jobs, AI/RAG and the new tool pack.

These run against an in-memory SQLite database so the optional DB-backed
features can be exercised without PostgreSQL.
"""
from __future__ import annotations

import time

import fitz
import pytest
from fastapi.testclient import TestClient

from app.core import database
from app.core.config import settings
from app.main import app
from app.tests.conftest import make_image_bytes, make_locked_pdf_bytes, make_pdf_bytes


@pytest.fixture(scope="module")
def client():
    prev_enabled, prev_url = settings.db_enabled, settings.database_url
    settings.db_enabled = True
    settings.database_url = "sqlite:///:memory:"
    with TestClient(app) as test_client:
        yield test_client
    database.dispose_engine()
    settings.db_enabled, settings.database_url = prev_enabled, prev_url


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _register(client: TestClient, email: str, password: str = "password123") -> str:
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "display_name": "Tester"},
    )
    assert r.status_code == 201, r.text
    return r.json()["access_token"]


# --------------------------------------------------------------------------- #
# Auth
# --------------------------------------------------------------------------- #

def test_register_and_me(client):
    token = _register(client, "alice@example.com")
    r = client.get("/api/v1/auth/me", headers=_auth_headers(token))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["email"] == "alice@example.com"
    assert body["save_history"] is False


def test_register_duplicate_email_conflicts(client):
    _register(client, "dup@example.com")
    r = client.post(
        "/api/v1/auth/register",
        json={"email": "dup@example.com", "password": "password123"},
    )
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "conflict"


def test_register_rejects_bad_email(client):
    r = client.post(
        "/api/v1/auth/register", json={"email": "not-an-email", "password": "password123"}
    )
    assert r.status_code == 422


def test_login_success_and_failure(client):
    _register(client, "bob@example.com", "hunter2hunter")
    ok = client.post(
        "/api/v1/auth/login",
        json={"email": "bob@example.com", "password": "hunter2hunter"},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["access_token"]

    bad = client.post(
        "/api/v1/auth/login",
        json={"email": "bob@example.com", "password": "wrong-password"},
    )
    assert bad.status_code == 401
    assert bad.json()["error"]["code"] == "unauthorized"


def test_me_requires_token(client):
    r = client.get("/api/v1/auth/me")
    assert r.status_code == 401


def test_update_profile_toggles_history(client):
    token = _register(client, "carol@example.com")
    r = client.patch(
        "/api/v1/auth/me",
        headers=_auth_headers(token),
        json={"save_history": True, "display_name": "Carol"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["save_history"] is True
    assert r.json()["display_name"] == "Carol"


# --------------------------------------------------------------------------- #
# History + analytics
# --------------------------------------------------------------------------- #

def test_history_roundtrip(client):
    token = _register(client, "hist@example.com")
    client.patch("/api/v1/auth/me", headers=_auth_headers(token), json={"save_history": True})

    pdf = make_pdf_bytes(1, text="History Sample")
    r = client.post(
        "/api/v1/history",
        headers=_auth_headers(token),
        data={"tool_id": "compress-pdf", "status": "success", "result_filename": "out.pdf"},
        files={"file": ("out.pdf", pdf, "application/pdf")},
    )
    assert r.status_code == 201, r.text
    record = r.json()
    assert record["tool_id"] == "compress-pdf"
    assert record["downloadable"] is True

    listing = client.get("/api/v1/history", headers=_auth_headers(token))
    assert listing.status_code == 200
    assert listing.json()["total"] == 1

    download = client.get(
        f"/api/v1/history/{record['id']}/download", headers=_auth_headers(token)
    )
    assert download.status_code == 200
    assert download.content[:4] == b"%PDF"

    deleted = client.delete(f"/api/v1/history/{record['id']}", headers=_auth_headers(token))
    assert deleted.status_code == 204
    assert client.get("/api/v1/history", headers=_auth_headers(token)).json()["total"] == 0


def test_history_isolated_per_user(client):
    token_a = _register(client, "iso-a@example.com")
    token_b = _register(client, "iso-b@example.com")
    client.post(
        "/api/v1/history",
        headers=_auth_headers(token_a),
        data={"tool_id": "merge-pdf", "status": "success"},
    )
    assert client.get("/api/v1/history", headers=_auth_headers(token_b)).json()["total"] == 0


def test_history_requires_auth(client):
    assert client.get("/api/v1/history").status_code == 401


def test_usage_analytics_recorded(client):
    # A successful tool call should increment the analytics counter.
    data = make_image_bytes("JPEG", size=(400, 300))
    r = client.post(
        "/api/v1/image/compress",
        files={"file": ("photo.jpg", data, "image/jpeg")},
        data={"quality": "60"},
    )
    assert r.status_code == 200, r.text
    analytics = client.get("/api/v1/history/analytics")
    assert analytics.status_code == 200
    tools = {e["tool"] for e in analytics.json()["entries"]}
    assert "image/compress" in tools


# --------------------------------------------------------------------------- #
# Job queue
# --------------------------------------------------------------------------- #

def test_jobs_list_tools(client):
    r = client.get("/api/v1/jobs/tools")
    assert r.status_code == 200
    ids = {t["id"] for t in r.json()}
    assert {"merge-pdf", "compress-pdf", "compress-image"} <= ids


def _wait_for_job(client, job_id: str, timeout: float = 10.0) -> dict:
    deadline = time.time() + timeout
    body = {}
    while time.time() < deadline:
        r = client.get(f"/api/v1/jobs/{job_id}")
        assert r.status_code == 200, r.text
        body = r.json()
        if body["status"] in ("done", "error"):
            return body
        time.sleep(0.05)
    raise AssertionError(f"job did not finish in time: {body}")


def test_job_merge_end_to_end(client):
    a = make_pdf_bytes(1, text="A")
    b = make_pdf_bytes(1, text="B")
    r = client.post(
        "/api/v1/jobs",
        data={"tool_id": "merge-pdf", "params": "{}"},
        files=[
            ("files", ("a.pdf", a, "application/pdf")),
            ("files", ("b.pdf", b, "application/pdf")),
        ],
    )
    assert r.status_code == 202, r.text
    job = _wait_for_job(client, r.json()["id"])
    assert job["status"] == "done", job
    assert job["result_filename"].endswith(".pdf")

    result = client.get(f"/api/v1/jobs/{job['id']}/result")
    assert result.status_code == 200
    with fitz.open(stream=result.content, filetype="pdf") as doc:
        assert doc.page_count == 2


def test_job_rejects_unknown_tool(client):
    r = client.post(
        "/api/v1/jobs",
        data={"tool_id": "not-a-tool", "params": "{}"},
        files=[("files", ("a.pdf", make_pdf_bytes(1), "application/pdf"))],
    )
    assert r.status_code == 400


# --------------------------------------------------------------------------- #
# AI / RAG
# --------------------------------------------------------------------------- #

def test_ai_status(client):
    r = client.get("/api/v1/ai/status")
    assert r.status_code == 200
    assert r.json()["enabled"] is False


def test_ocr_uses_pdf_text_layer(client):
    pdf = make_pdf_bytes(2, text="Invoice")
    r = client.post("/api/v1/ai/ocr", files={"file": ("doc.pdf", pdf, "application/pdf")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["engine"] == "pdf-text-layer"
    assert body["pages"] == 2
    assert "Invoice" in body["text"]


def test_ocr_image_without_ai_is_unavailable(client):
    img = make_image_bytes("PNG")
    r = client.post("/api/v1/ai/ocr", files={"file": ("scan.png", img, "image/png")})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "service_unavailable"


def test_smart_name_fallback(client):
    r = client.post(
        "/api/v1/ai/smart-name",
        data={"text": "Electricity bill for March 2024 amount due"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["filename"].endswith(".pdf")
    assert "electricity" in r.json()["filename"]


def test_rag_index_and_search(client):
    text = (
        "FormFit supports image compression and PDF merging. "
        "Passport photos must be 35x45 millimetres. "
        "The signature tool resizes signatures for exam forms."
    )
    indexed = client.post(
        "/api/v1/ai/rag/index",
        data={"document_id": "guide", "text": text},
    )
    assert indexed.status_code == 200, indexed.text
    assert indexed.json()["chunks"] >= 1

    found = client.post("/api/v1/ai/rag/search", data={"query": "passport photo size"})
    assert found.status_code == 200, found.text
    hits = found.json()["hits"]
    assert hits and hits[0]["document_id"] == "guide"
    assert "passport" in hits[0]["text"].lower()


# --------------------------------------------------------------------------- #
# New tool pack
# --------------------------------------------------------------------------- #

def test_watermark_image(client):
    data = make_image_bytes("JPEG", size=(500, 400))
    r = client.post(
        "/api/v1/image/watermark",
        files={"file": ("photo.jpg", data, "image/jpeg")},
        data={"text": "FormFit", "opacity": "0.4", "position": "center"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "image/jpeg"
    assert r.content[:3] == b"\xff\xd8\xff"


def test_watermark_requires_text(client):
    data = make_image_bytes("PNG")
    r = client.post(
        "/api/v1/image/watermark",
        files={"file": ("photo.png", data, "image/png")},
        data={"text": "   "},
    )
    assert r.status_code == 400


def test_enhance_image(client):
    data = make_image_bytes("JPEG", size=(300, 300), color=(120, 120, 120))
    r = client.post(
        "/api/v1/image/enhance",
        files={"file": ("photo.jpg", data, "image/jpeg")},
        data={"contrast": "1.5", "autocontrast": "true"},
    )
    assert r.status_code == 200, r.text
    assert r.content[:3] == b"\xff\xd8\xff"


def test_protect_then_unlock(client):
    pdf = make_pdf_bytes(1)
    protected = client.post(
        "/api/v1/pdf/protect",
        files={"file": ("doc.pdf", pdf, "application/pdf")},
        data={"password": "s3cret"},
    )
    assert protected.status_code == 200, protected.text
    # The output should now require the password.
    with fitz.open(stream=protected.content, filetype="pdf") as doc:
        assert doc.needs_pass

    unlocked = client.post(
        "/api/v1/pdf/unlock",
        files={"file": ("protected.pdf", protected.content, "application/pdf")},
        data={"password": "s3cret"},
    )
    assert unlocked.status_code == 200, unlocked.text
    with fitz.open(stream=unlocked.content, filetype="pdf") as doc:
        assert not doc.needs_pass
        assert doc.page_count == 1


def test_unlock_with_wrong_password(client):
    locked = make_locked_pdf_bytes(1, user_pw="correct")
    r = client.post(
        "/api/v1/pdf/unlock",
        files={"file": ("locked.pdf", locked, "application/pdf")},
        data={"password": "wrong"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_protect_rejects_already_protected(client):
    locked = make_locked_pdf_bytes(1)
    r = client.post(
        "/api/v1/pdf/protect",
        files={"file": ("locked.pdf", locked, "application/pdf")},
        data={"password": "newpass"},
    )
    assert r.status_code in (400, 422)


def test_extract_text(client):
    pdf = make_pdf_bytes(2, text="Extractable")
    r = client.post(
        "/api/v1/pdf/extract-text",
        files={"file": ("doc.pdf", pdf, "application/pdf")},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert "Extractable" in body["meta"]["text"]
    assert body["meta"]["characters"] > 0


def test_redact_pdf(client):
    pdf = make_pdf_bytes(1, text="Confidential")
    r = client.post(
        "/api/v1/pdf/redact",
        files={"file": ("doc.pdf", pdf, "application/pdf")},
        data={"terms": "Confidential"},
    )
    assert r.status_code == 200, r.text
    assert r.content[:4] == b"%PDF"
    # The redacted text should no longer be extractable.
    with fitz.open(stream=r.content, filetype="pdf") as doc:
        assert "Confidential" not in doc[0].get_text()


def test_redact_missing_term_fails(client):
    pdf = make_pdf_bytes(1, text="Hello")
    r = client.post(
        "/api/v1/pdf/redact",
        files={"file": ("doc.pdf", pdf, "application/pdf")},
        data={"terms": "Nonexistent"},
    )
    assert r.status_code == 400


def test_sign_pdf(client):
    pdf = make_pdf_bytes(1)
    sig = make_image_bytes("PNG", size=(240, 80), color=(10, 10, 200))
    r = client.post(
        "/api/v1/pdf/sign",
        files={
            "file": ("doc.pdf", pdf, "application/pdf"),
            "signature": ("sig.png", sig, "image/png"),
        },
        data={"page": "1"},
    )
    assert r.status_code == 200, r.text
    assert r.content[:4] == b"%PDF"
