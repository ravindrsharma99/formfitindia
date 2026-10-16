"""Tests for the Phase 2 AI features: summarise, ask, caption, translate, classify.

AI is disabled by default, so these exercise the local/offline fallbacks (and
the clear 503 for translation, which has no offline engine).
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import ai_service
from app.tests.conftest import make_image_bytes

client = TestClient(app)


@pytest.fixture(autouse=True)
def _clean_index():
    """Keep the in-memory RAG index from leaking into other test modules."""
    ai_service.reset_index()
    yield
    ai_service.reset_index()


def test_ai_status_still_works():
    r = client.get("/api/v1/ai/status")
    assert r.status_code == 200
    assert r.json()["enabled"] is False


def test_summarize_from_text_uses_local_fallback():
    text = (
        "FormFit India compresses images quickly. "
        "FormFit India merges PDF files offline. "
        "Image compression reduces file size for forms. "
        "PDF merging combines many documents into one."
    )
    r = client.post("/api/v1/ai/summarize", data={"text": text, "max_sentences": "2"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["engine"] == "local"
    assert body["summary"]
    assert body["words"] > 0
    assert isinstance(body["truncated"], bool)


def test_summarize_without_input_is_rejected():
    r = client.post("/api/v1/ai/summarize", data={"max_sentences": "3"})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_ask_returns_answer_and_sources():
    text = (
        "Passport photos must be 35 by 45 millimetres. "
        "Signature images should have a white background. "
        "FormFit resizes documents for exam forms."
    )
    r = client.post(
        "/api/v1/ai/ask",
        data={"question": "What size must passport photos be?", "text": text},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["answer"]
    assert body["engine"] in ("local", "ai")
    assert body["sources"]
    assert any(s["document_id"].startswith("inline-") for s in body["sources"])
    assert "score" in body["sources"][0]


def test_caption_on_image_uses_local_fallback():
    data = make_image_bytes("PNG", size=(120, 60), color=(10, 120, 220))
    r = client.post(
        "/api/v1/ai/caption",
        files={"file": ("photo.png", data, "image/png")},
        data={"max_tags": "6"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["engine"] == "local"
    assert body["caption"]
    assert isinstance(body["tags"], list)
    assert body["tags"]
    assert len(body["tags"]) <= 6


def test_caption_rejects_non_image():
    r = client.post(
        "/api/v1/ai/caption",
        files={"file": ("note.txt", b"hello world", "text/plain")},
    )
    assert r.status_code in (400, 415)
    assert r.json()["error"]["code"] in ("unsupported_file_type", "validation_error")


def test_translate_without_ai_is_unavailable():
    r = client.post(
        "/api/v1/ai/translate", data={"text": "Hello world", "target_language": "hi"}
    )
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "service_unavailable"


def test_classify_from_text_uses_local_fallback():
    text = "Tax Invoice. GSTIN: 29ABCDE1234F1Z5. Subtotal 1000. Amount due 1180."
    r = client.post("/api/v1/ai/classify", data={"text": text})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["engine"] == "local"
    assert body["category"] == "invoice"
    assert 0.0 <= body["confidence"] <= 1.0
    assert body["reason"]
