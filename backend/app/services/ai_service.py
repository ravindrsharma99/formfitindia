"""AI / RAG helpers (Phase 2, optional).

Design:
* Works offline for the parts that can be done locally (PDF text extraction,
  RAG keyword search, heuristic file naming).
* Uses an OpenAI-compatible chat endpoint for vision OCR / smart naming when
  ``AI_ENABLED`` and ``AI_API_KEY`` are configured.
* Never required: endpoints fail with a clear 503 when AI is not configured.
"""
from __future__ import annotations

import base64
import io
import json
import re
from collections import Counter

import fitz
import httpx
from PIL import Image

from app.core.config import settings
from app.core.exceptions import ProcessingError, ServiceUnavailableError, ValidationError
from app.utils.file_validation import (
    IMAGE_MIME_BY_FORMAT,
    is_pdf,
    validate_image_bytes,
)

# --- Simple in-memory RAG index (Phase 2 demo scope) ----------------------- #
# document_id -> list of chunk strings
_STORE: dict[str, list[str]] = {}

_WORD_RE = re.compile(r"[a-z0-9]+")


def _tokenize(text: str) -> list[str]:
    return _WORD_RE.findall(text.lower())


def chunk_text(text: str, *, size: int = 800, overlap: int = 100) -> list[str]:
    text = text.strip()
    if not text:
        return []
    if len(text) <= size:
        return [text]
    chunks: list[str] = []
    step = max(1, size - overlap)
    for start in range(0, len(text), step):
        chunk = text[start : start + size]
        if chunk.strip():
            chunks.append(chunk)
    return chunks


def index_document(document_id: str, text: str) -> int:
    chunks = chunk_text(text)
    if not chunks:
        raise ValidationError("No text to index.")
    _STORE[document_id] = chunks
    return len(chunks)


def search(query: str, *, top_k: int = 5) -> list[tuple[str, int, str, float]]:
    terms = set(_tokenize(query))
    if not terms:
        return []
    scored: list[tuple[str, int, str, float]] = []
    for doc_id, chunks in _STORE.items():
        for idx, chunk in enumerate(chunks):
            tokens = _tokenize(chunk)
            if not tokens:
                continue
            counts = {t: tokens.count(t) for t in terms if t in tokens}
            if not counts:
                continue
            # Simple TF scoring normalised by chunk length.
            score = sum(counts.values()) / (len(tokens) ** 0.5)
            scored.append((doc_id, idx, chunk, round(score, 4)))
    scored.sort(key=lambda item: item[3], reverse=True)
    return scored[:top_k]


def reset_index() -> None:
    _STORE.clear()


# --- Provider calls -------------------------------------------------------- #


async def _chat(messages: list[dict], *, max_tokens: int = 800) -> str:
    if not settings.ai_enabled:
        raise ServiceUnavailableError("AI features are disabled (set AI_ENABLED=true).")
    if not settings.ai_api_key:
        raise ServiceUnavailableError("AI is enabled but AI_API_KEY is not set.")
    url = f"{settings.ai_base_url.rstrip('/')}/chat/completions"
    payload = {
        "model": settings.ai_model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": 0.2,
    }
    headers = {"Authorization": f"Bearer {settings.ai_api_key}"}
    try:
        async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
            response = await client.post(url, json=payload, headers=headers)
            response.raise_for_status()
            data = response.json()
    except httpx.HTTPError as exc:  # noqa: BLE001
        raise ProcessingError(f"The AI provider request failed: {exc}") from exc
    try:
        return data["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError) as exc:
        raise ProcessingError("The AI provider returned an unexpected response.") from exc


async def _vision_ocr(image_bytes: bytes, mime: str) -> str:
    encoded = base64.b64encode(image_bytes).decode()
    messages = [
        {
            "role": "user",
            "content": [
                {
                    "type": "text",
                    "text": "Extract all readable text from this image. Return only the text.",
                },
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:{mime};base64,{encoded}"},
                },
            ],
        }
    ]
    return await _chat(messages, max_tokens=1500)


async def ocr_bytes(filename: str, data: bytes) -> tuple[str, str, int]:
    """Return (text, engine, pages).

    PDFs use their embedded text layer for free. Images (and scanned PDFs with
    no text layer) use AI vision when configured.
    """
    if is_pdf(data):
        try:
            doc = fitz.open(stream=data, filetype="pdf")
        except Exception as exc:  # noqa: BLE001
            raise ProcessingError("Could not read the PDF.") from exc
        try:
            if doc.needs_pass:
                raise ServiceUnavailableError(
                    "This PDF is password protected; unlock it before OCR."
                )
            pages = doc.page_count
            text = "\n\n".join(page.get_text("text").strip() for page in doc).strip()
        finally:
            doc.close()
        if text:
            return text, "pdf-text-layer", pages
        # No embedded text: fall back to AI on the first page image.
        if not settings.ai_configured:
            raise ServiceUnavailableError(
                "This PDF has no embedded text (it looks scanned). Configure AI "
                "(AI_ENABLED + AI_API_KEY) to OCR scanned documents."
            )
        pix = None
        doc = fitz.open(stream=data, filetype="pdf")
        try:
            pix = doc[0].get_pixmap(dpi=200)
            text = await _vision_ocr(pix.tobytes("png"), "image/png")
        finally:
            doc.close()
        return text, "ai-vision", pages

    validate_image_bytes(data, filename=filename)
    mime = "image/jpeg"
    lower = (filename or "").lower()
    if lower.endswith(".png"):
        mime = "image/png"
    elif lower.endswith(".webp"):
        mime = "image/webp"
    text = await _vision_ocr(data, mime)
    return text, "ai-vision", 1


async def smart_name(text: str, *, default: str = "document") -> tuple[str, str | None]:
    """Suggest a filename. Uses AI when configured, else a local heuristic."""
    cleaned = " ".join(text.split())
    if not cleaned:
        return f"{default}.txt", "no content to summarise"

    if settings.ai_configured:
        prompt = (
            "Return a short, filesystem-safe filename (max 6 words, lowercase, "
            "hyphens, no extension) that describes this document:\n\n"
            + cleaned[:2000]
        )
        suggestion = await _chat([{"role": "user", "content": prompt}], max_tokens=40)
        slug = re.sub(r"[^a-z0-9]+", "-", suggestion.lower()).strip("-")[:60]
        if slug:
            return f"{slug}.pdf", "AI-suggested"

    words = _tokenize(cleaned)[:6]
    slug = "-".join(words) or default
    return f"{slug}.pdf", "keyword-derived"


# --- Summarisation --------------------------------------------------------- #

_STOPWORDS = frozenset(
    {
        "the", "a", "an", "and", "or", "but", "if", "then", "than", "that",
        "this", "these", "those", "for", "with", "without", "from", "into",
        "onto", "upon", "over", "under", "about", "above", "below", "between",
        "is", "are", "was", "were", "be", "been", "being", "am", "do", "does",
        "did", "has", "have", "had", "having", "will", "would", "shall",
        "should", "can", "could", "may", "might", "must", "not", "no", "nor",
        "you", "your", "yours", "we", "our", "ours", "they", "them", "their",
        "he", "she", "it", "its", "his", "her", "as", "at", "by", "in", "on",
        "of", "to", "up", "down", "out", "off", "so", "such", "any", "all",
        "each", "few", "more", "most", "other", "some", "only", "own", "same",
        "too", "very", "just", "also", "there", "here", "when", "where",
        "which", "who", "whom", "what", "why", "how",
    }
)

_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+")


def _split_sentences(text: str) -> list[str]:
    return [part.strip() for part in _SENTENCE_RE.split(text.strip()) if part.strip()]


def _top_keywords(text: str, *, limit: int = 10) -> list[str]:
    tokens = [t for t in _tokenize(text) if len(t) > 3 and t not in _STOPWORDS]
    if not tokens:
        tokens = _tokenize(text)
    return [word for word, _ in Counter(tokens).most_common(limit)]


def local_summary(text: str, *, max_sentences: int = 3) -> str:
    """Build a summary locally from the most frequent keywords + first sentences.

    Picks the ``max_sentences`` sentences with the highest keyword overlap and
    returns them in their original order.
    """
    sentences = _split_sentences(text)
    if not sentences:
        return ""
    limit = max(1, min(20, max_sentences))
    keywords = _top_keywords(text)
    scored: list[tuple[int, int, str]] = []
    for idx, sentence in enumerate(sentences):
        lowered = sentence.lower()
        score = sum(1 for keyword in keywords if keyword in lowered)
        scored.append((score, idx, sentence))
    chosen = sorted(scored, key=lambda item: (-item[0], item[1]))[:limit]
    ordered = [sentence for _, _, sentence in sorted(chosen, key=lambda item: item[1])]
    return " ".join(ordered)


async def summarize(text: str, *, max_sentences: int = 3) -> tuple[str, str]:
    """Return ``(summary, engine)``. Uses AI when configured, else local."""
    cleaned = " ".join(text.split())
    if not cleaned:
        raise ValidationError("No text to summarise.")
    limit = max(1, min(20, max_sentences))
    if settings.ai_configured:
        prompt = (
            f"Summarise the following text in at most {limit} sentences. "
            "Keep it factual and return only the summary:\n\n" + cleaned[:6000]
        )
        summary = await _chat([{"role": "user", "content": prompt}], max_tokens=400)
        if summary:
            return summary, "ai"
    return local_summary(cleaned, max_sentences=limit), "local"


# --- Question answering over the local index ------------------------------- #


async def answer(
    question: str, *, top_k: int = 4
) -> tuple[str, str, list[tuple[str, int, str, float]]]:
    """Answer ``question`` from the current RAG index.

    Returns ``(answer, engine, hits)`` where ``hits`` are the raw search results
    ``(document_id, chunk_index, chunk_text, score)``. Uses AI when configured,
    otherwise concatenates the best matching passages.
    """
    hits = search(question, top_k=top_k)
    if settings.ai_configured and hits:
        context = "\n\n".join(
            f"[{doc_id}#{idx}] {chunk}" for doc_id, idx, chunk, _score in hits
        )
        prompt = (
            "Answer the question using only the context below. If the answer is "
            "not in the context, say you could not find it.\n\n"
            f"Context:\n{context}\n\nQuestion: {question}"
        )
        response = await _chat([{"role": "user", "content": prompt}], max_tokens=600)
        if response:
            return response, "ai", hits
    if not hits:
        return "No indexed content matched the question.", "local", hits
    passages = "\n\n".join(
        f"[{doc_id}#{idx}] {chunk}" for doc_id, idx, chunk, _score in hits
    )
    return f"Best matching passages:\n\n{passages}", "local", hits


# --- Image captioning ------------------------------------------------------ #


def _basename(filename: str) -> str:
    return (filename or "image").replace("\\", "/").rsplit("/", 1)[-1] or "image"


def _color_name(r: int, g: int, b: int) -> str:
    if max(r, g, b) - min(r, g, b) <= 20:
        return "gray"
    if r >= g and r >= b:
        return "red" if (g < r * 0.65 and b < r * 0.65) else "orange"
    if g >= r and g >= b:
        return "green" if (r < g * 0.65 and b < g * 0.65) else "yellow"
    return "blue" if (r < b * 0.65 and g < b * 0.65) else "purple"


def local_caption(filename: str, data: bytes) -> tuple[str, list[str]]:
    """Best-effort caption/tags from filename, dimensions and colour statistics."""
    with Image.open(io.BytesIO(data)) as img:
        fmt = (img.format or "image").upper()
        width, height = img.size
        pixels = list(img.convert("RGB").resize((32, 32)).getdata())
    count = len(pixels) or 1
    r = sum(p[0] for p in pixels) // count
    g = sum(p[1] for p in pixels) // count
    b = sum(p[2] for p in pixels) // count
    brightness = (r + g + b) / 3.0
    if width > height * 1.05:
        orientation = "landscape"
    elif height > width * 1.05:
        orientation = "portrait"
    else:
        orientation = "square"
    if brightness >= 200:
        tone = "light"
    elif brightness <= 70:
        tone = "dark"
    else:
        tone = "medium"
    saturation = "grayscale" if max(r, g, b) - min(r, g, b) <= 20 else "colourful"
    caption = (
        f"{_basename(filename)}: a {orientation} {fmt.lower()} image, "
        f"{width}x{height} pixels with {tone} {saturation} tones."
    )
    tags = [
        orientation,
        tone,
        saturation,
        fmt.lower(),
        _color_name(r, g, b),
        f"{width}x{height}",
    ]
    return caption, tags


def _parse_caption(raw: str, max_tags: int) -> tuple[str, list[str]]:
    caption = raw.strip()
    tags: list[str] = []
    tag_match = re.search(r"TAGS?\s*:\s*(.+)", raw, flags=re.IGNORECASE)
    if tag_match:
        tags = [t.strip() for t in tag_match.group(1).split(",") if t.strip()]
    cap_match = re.search(r"CAPTION\s*:\s*(.+?)(?:\n|$)", raw, flags=re.IGNORECASE)
    if cap_match:
        caption = cap_match.group(1).strip()
    elif raw:
        caption = raw.splitlines()[0].strip()
    return caption, tags[: max(0, max_tags)]


async def caption_bytes(
    filename: str, data: bytes, *, max_tags: int = 8
) -> tuple[str, list[str], str]:
    """Return ``(caption, tags, engine)`` for image bytes."""
    fmt = validate_image_bytes(data, filename=filename)
    limit = max(1, min(30, max_tags))
    if settings.ai_configured:
        mime = IMAGE_MIME_BY_FORMAT.get(fmt, "image/jpeg")
        encoded = base64.b64encode(data).decode()
        messages = [
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": (
                            "Describe this image in one short caption, then give up "
                            f"to {limit} comma-separated tags. Reply exactly as:\n"
                            "CAPTION: <caption>\nTAGS: <tag1, tag2, ...>"
                        ),
                    },
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{mime};base64,{encoded}"},
                    },
                ],
            }
        ]
        raw = await _chat(messages, max_tokens=250)
        caption, tags = _parse_caption(raw, limit)
        if caption:
            return caption, tags, "ai"
    caption, tags = local_caption(filename, data)
    return caption, tags[:limit], "local"


# --- Translation ----------------------------------------------------------- #

_LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi",
    "mr": "Marathi",
    "ta": "Tamil",
    "te": "Telugu",
    "bn": "Bengali",
    "gu": "Gujarati",
    "kn": "Kannada",
    "ml": "Malayalam",
    "pa": "Punjabi",
    "ur": "Urdu",
    "ar": "Arabic",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "zh": "Chinese",
    "ja": "Japanese",
    "ru": "Russian",
}


def _detect_language(text: str) -> str:
    for char in text:
        code = ord(char)
        if 0x0900 <= code <= 0x097F:
            return "hi"
        if 0x0600 <= code <= 0x06FF:
            return "ar"
        if 0x4E00 <= code <= 0x9FFF:
            return "zh"
        if 0x3040 <= code <= 0x30FF:
            return "ja"
        if 0x0400 <= code <= 0x04FF:
            return "ru"
    return "en"


async def translate(
    text: str, *, target_language: str = "hi"
) -> tuple[str, str, str, str]:
    """Return ``(translated_text, source_language, target_language, engine)``.

    Translation has no offline engine, so a clear 503 is raised when AI is not
    configured.
    """
    cleaned = text.strip()
    if not cleaned:
        raise ValidationError("Provide text to translate.")
    target = target_language.strip() or "hi"
    if not settings.ai_configured:
        raise ServiceUnavailableError(
            "Translation requires AI. Set AI_ENABLED=true and AI_API_KEY; "
            "there is no offline translation engine available."
        )
    target_name = _LANGUAGE_NAMES.get(target.lower(), target)
    prompt = (
        f"Translate the following text into {target_name}. "
        "Return only the translation:\n\n" + cleaned[:6000]
    )
    translated = await _chat([{"role": "user", "content": prompt}], max_tokens=1500)
    return translated, _detect_language(cleaned), target, "ai"


# --- Document classification ----------------------------------------------- #

CLASSIFY_CATEGORIES = (
    "invoice",
    "receipt",
    "letter",
    "id-document",
    "form",
    "article",
    "other",
)

_CLASSIFY_KEYWORDS: dict[str, set[str]] = {
    "invoice": {
        "invoice", "gstin", "gst", "tax", "hsn", "subtotal", "amount due",
        "bill to", "purchase order", "quantity", "unit price",
    },
    "receipt": {
        "receipt", "paid", "payment", "cash", "change due", "transaction",
        "txn", "card", "cashier", "total paid",
    },
    "id-document": {
        "aadhaar", "aadhar", "passport", "pan card", "voter", "driving licence",
        "driving license", "date of birth", "dob", "identity", "government of india",
    },
    "form": {
        "application form", "please fill", "declaration", "form no", "applicant",
        "signature", "fill in", "checkbox", "fields marked",
    },
    "letter": {
        "dear", "sincerely", "yours faithfully", "yours truly", "kind regards",
        "to whom it may concern", "subject:", "reference:",
    },
    "article": {
        "abstract", "introduction", "conclusion", "references", "et al",
        "doi", "journal", "keywords",
    },
}


def local_classify(text: str) -> tuple[str, float, str]:
    """Keyword/heuristic classifier returning ``(category, confidence, reason)``."""
    lowered = text.lower()
    scores = {
        category: sum(1 for keyword in keywords if keyword in lowered)
        for category, keywords in _CLASSIFY_KEYWORDS.items()
    }
    best_category = "other"
    best_score = 0
    for category in CLASSIFY_CATEGORIES:
        score = scores.get(category, 0)
        if score > best_score:
            best_category, best_score = category, score
    if best_score == 0:
        return "other", 0.3, "No category-specific keywords were found."
    confidence = round(min(0.95, 0.45 + 0.1 * best_score), 2)
    matched = [
        keyword
        for keyword in _CLASSIFY_KEYWORDS[best_category]
        if keyword in lowered
    ][:3]
    reason = f"Matched keywords: {', '.join(matched)}."
    return best_category, confidence, reason


def _parse_classification(raw: str) -> tuple[str, float, str]:
    candidate = raw.strip()
    fence = re.search(r"\{.*\}", candidate, flags=re.DOTALL)
    if fence:
        candidate = fence.group(0)
    try:
        data = json.loads(candidate)
    except (json.JSONDecodeError, ValueError):
        return "", 0.0, ""
    category = str(data.get("category", "")).strip().lower()
    if category not in CLASSIFY_CATEGORIES:
        category = ""
    try:
        confidence = float(data.get("confidence", 0.0))
    except (TypeError, ValueError):
        confidence = 0.0
    reason = str(data.get("reason", "")).strip()
    return category, max(0.0, min(1.0, confidence)), reason


async def classify(text: str) -> tuple[str, float, str, str]:
    """Return ``(category, confidence, reason, engine)``."""
    cleaned = " ".join(text.split())
    if not cleaned:
        raise ValidationError("No text to classify.")
    if settings.ai_configured:
        categories = ", ".join(CLASSIFY_CATEGORIES)
        prompt = (
            f"Classify the document into exactly one of: {categories}. "
            'Reply with JSON only: {"category": "...", "confidence": 0.0, '
            '"reason": "..."}.\n\nDocument:\n' + cleaned[:6000]
        )
        raw = await _chat([{"role": "user", "content": prompt}], max_tokens=200)
        category, confidence, reason = _parse_classification(raw)
        if category:
            return category, confidence, reason or "AI-classified.", "ai"
    category, confidence, reason = local_classify(cleaned)
    return category, confidence, reason, "local"
