"""AI / RAG endpoints (Phase 2).

Endpoints that only need local processing (PDF text, RAG search, heuristic
naming) work with ``AI_ENABLED=false``. Vision OCR needs a configured provider.
"""
from __future__ import annotations

from uuid import uuid4

from fastapi import APIRouter, File, Form, UploadFile

from app.core.config import settings
from app.core.exceptions import ValidationError
from app.schemas.ai import (
    AiStatus,
    AskResult,
    CaptionResult,
    ClassifyResult,
    OcrResult,
    RagIndexResult,
    RagSearchResult,
    SmartNameResult,
    SummarizeResult,
    TranslateResult,
)
from app.services import ai_service
from app.utils.uploads import read_upload

router = APIRouter(prefix="/ai", tags=["ai"])


async def _extract_content(text: str | None, file: UploadFile | None) -> str:
    """Return text from the ``text`` form field or by OCR/extraction from a file."""
    content = text or ""
    if not content.strip() and file is not None:
        data = await read_upload(file)
        content, _engine, _pages = await ai_service.ocr_bytes(
            file.filename or "file", data
        )
    return content


@router.get("/status", response_model=AiStatus)
async def status() -> AiStatus:
    return AiStatus(
        enabled=settings.ai_enabled,
        configured=settings.ai_configured,
        provider=settings.ai_provider or ("openai-compatible" if settings.ai_enabled else ""),
        model=settings.ai_model,
    )


@router.post("/ocr", response_model=OcrResult)
async def ocr(file: UploadFile = File(...)) -> OcrResult:
    data = await read_upload(file)
    filename = file.filename or "file"
    text, engine, pages = await ai_service.ocr_bytes(filename, data)
    return OcrResult(text=text, engine=engine, pages=pages)


@router.post("/smart-name", response_model=SmartNameResult)
async def smart_name(
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
) -> SmartNameResult:
    content = text or ""
    if not content and file is not None:
        data = await read_upload(file)
        content, _engine, _pages = await ai_service.ocr_bytes(file.filename or "file", data)
    if not content.strip():
        raise ValidationError("Provide text or a file with readable content.")
    filename, reason = await ai_service.smart_name(content)
    return SmartNameResult(filename=filename, reason=reason)


@router.post("/rag/index", response_model=RagIndexResult)
async def rag_index(
    document_id: str = Form(...),
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
) -> RagIndexResult:
    content = text or ""
    if not content and file is not None:
        data = await read_upload(file)
        content, _engine, _pages = await ai_service.ocr_bytes(file.filename or "file", data)
    chunks = ai_service.index_document(document_id, content)
    return RagIndexResult(document_id=document_id, chunks=chunks)


@router.post("/rag/search", response_model=RagSearchResult)
async def rag_search(query: str = Form(...), top_k: int = Form(5)) -> RagSearchResult:
    hits = ai_service.search(query, top_k=max(1, min(20, top_k)))
    return RagSearchResult(
        query=query,
        hits=[
            {"document_id": doc_id, "chunk": idx, "text": chunk, "score": score}
            for doc_id, idx, chunk, score in hits
        ],
    )


@router.post("/summarize", response_model=SummarizeResult)
async def summarize(
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
    max_sentences: int = Form(3),
) -> SummarizeResult:
    """Summarise text or a document. Uses AI when configured, else a local summary."""
    content = await _extract_content(text, file)
    if not content.strip():
        raise ValidationError("Provide text or a file with readable content.")
    summary, engine = await ai_service.summarize(content, max_sentences=max_sentences)
    cleaned = " ".join(content.split())
    return SummarizeResult(
        summary=summary,
        engine=engine,
        words=len(summary.split()),
        truncated=len(summary) < len(cleaned),
    )


@router.post("/ask", response_model=AskResult)
async def ask(
    question: str = Form(...),
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
    document_id: str | None = Form(None),
) -> AskResult:
    """Answer a question over supplied content using the local RAG index."""
    if not question.strip():
        raise ValidationError("Provide a question to ask.")
    doc_id = document_id or f"inline-{uuid4().hex[:12]}"
    content = await _extract_content(text, file)
    if content.strip():
        try:
            ai_service.index_document(doc_id, content)
        except ValidationError:
            pass
    answer, engine, hits = await ai_service.answer(question)
    return AskResult(
        answer=answer,
        engine=engine,
        sources=[
            {"document_id": hit_doc, "chunk": idx, "score": score}
            for hit_doc, idx, _chunk, score in hits
        ],
    )


@router.post("/caption", response_model=CaptionResult)
async def caption(
    file: UploadFile = File(...),
    max_tags: int = Form(8),
) -> CaptionResult:
    """Caption an image. Uses AI vision when configured, else local heuristics."""
    data = await read_upload(file)
    caption_text, tags, engine = await ai_service.caption_bytes(
        file.filename or "image", data, max_tags=max_tags
    )
    return CaptionResult(caption=caption_text, tags=tags, engine=engine)


@router.post("/translate", response_model=TranslateResult)
async def translate(
    text: str = Form(...),
    target_language: str = Form("hi"),
) -> TranslateResult:
    """Translate text. Requires AI; there is no offline translation engine."""
    translated, source, target, engine = await ai_service.translate(
        text, target_language=target_language
    )
    return TranslateResult(
        translated_text=translated,
        source_language=source,
        target_language=target,
        engine=engine,
    )


@router.post("/classify", response_model=ClassifyResult)
async def classify(
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
) -> ClassifyResult:
    """Classify a document. Uses AI when configured, else keyword heuristics."""
    content = await _extract_content(text, file)
    if not content.strip():
        raise ValidationError("Provide text or a file with readable content.")
    category, confidence, reason, engine = await ai_service.classify(content)
    return ClassifyResult(
        category=category, confidence=confidence, reason=reason, engine=engine
    )
