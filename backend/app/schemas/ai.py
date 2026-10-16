"""AI / RAG schemas."""
from __future__ import annotations

from pydantic import BaseModel


class OcrResult(BaseModel):
    text: str
    engine: str
    pages: int = 1


class SmartNameResult(BaseModel):
    filename: str
    reason: str | None = None


class RagIndexResult(BaseModel):
    document_id: str
    chunks: int


class RagSearchHit(BaseModel):
    document_id: str
    chunk: int
    text: str
    score: float


class RagSearchResult(BaseModel):
    query: str
    hits: list[RagSearchHit]


class AiStatus(BaseModel):
    enabled: bool
    configured: bool
    provider: str
    model: str


class SummarizeResult(BaseModel):
    summary: str
    engine: str
    words: int
    truncated: bool


class AskSource(BaseModel):
    document_id: str
    chunk: int
    score: float


class AskResult(BaseModel):
    answer: str
    engine: str
    sources: list[AskSource]


class CaptionResult(BaseModel):
    caption: str
    tags: list[str]
    engine: str


class TranslateResult(BaseModel):
    translated_text: str
    source_language: str
    target_language: str
    engine: str


class ClassifyResult(BaseModel):
    category: str
    confidence: float
    reason: str
    engine: str
