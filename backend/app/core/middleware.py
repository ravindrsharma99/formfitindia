"""Cross-cutting HTTP middleware (Phase 2 + deployment hardening).

Contains:

* :class:`UsageMiddleware` — best-effort usage analytics (needs the metadata DB).
- :class:`SecurityHeadersMiddleware` — baseline security response headers.
- :class:`RateLimitMiddleware` — optional in-memory per-IP throttling.
"""
from __future__ import annotations

import math
import threading
import time

from fastapi import Request, status
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings
from app.core.database import session_factory
from app.services import usage_service

_TOOL_PREFIXES = ("/api/v1/image/", "/api/v1/pdf/")

# Response headers applied to (almost) every response. HSTS is handled
# separately because it must only be sent over HTTPS in production.
_SECURITY_HEADERS: dict[str, str] = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
}
_HSTS_HEADERS: dict[str, str] = {
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
}


class UsageMiddleware(BaseHTTPMiddleware):
    """Count successful tool runs for analytics. No-op without a database."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        try:
            path = request.url.path
            if (
                request.method == "POST"
                and response.status_code < 400
                and path.startswith(_TOOL_PREFIXES)
                and session_factory() is not None
            ):
                tool_id = usage_service.normalize_tool_id(path)
                await run_in_threadpool(usage_service.record_tool_usage, tool_id)
        except Exception:  # noqa: BLE001 - analytics must never break a request
            pass
        return response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach baseline security response headers.

    HSTS is only added when ``environment == "production"`` — sending it in
    development would pin ``localhost`` to HTTPS in the browser for a year.
    Because CORS is registered outermost, preflight (``OPTIONS``) responses are
    answered by :class:`CORSMiddleware` before they reach this middleware, so
    adding headers here cannot break preflight.
    """

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        if not settings.security_headers_enabled:
            return response
        for name, value in _SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        if settings.is_production:
            for name, value in _HSTS_HEADERS.items():
                response.headers.setdefault(name, value)
        return response


class InMemoryRateLimiter:
    """Fixed-window request counter keyed by client identity.

    SINGLE-PROCESS ONLY: the counters live in this process's memory. Behind
    multiple Uvicorn workers/replicas each process enforces its own limit, and a
    restart resets every counter. A real multi-process deployment must use a
    shared store (e.g. Redis, or the rate-limiting feature of the reverse
    proxy/ingress) instead of this class. It is intentionally dependency-free
    and thread-safe via a ``dict`` guarded by a :class:`threading.Lock`.
    """

    def __init__(self) -> None:
        self._hits: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def hit(self, key: str, limit: int, window: int) -> float:
        """Record a request for ``key``.

        Returns ``0`` when the request is allowed, otherwise the number of
        seconds the caller should wait before retrying.
        """
        now = time.monotonic()
        with self._lock:
            hits = self._hits.setdefault(key, [])
            cutoff = now - window
            # Drop timestamps that fell out of the current window.
            while hits and hits[0] <= cutoff:
                hits.pop(0)
            if len(hits) >= limit:
                return max(1.0, hits[0] + window - now)
            hits.append(now)
            return 0.0

    def reset(self) -> None:
        """Clear all counters (used by tests and on demand)."""
        with self._lock:
            self._hits.clear()


# Module-global limiter shared by the middleware. Tests reset it between cases.
rate_limiter = InMemoryRateLimiter()


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Throttle clients hitting ``/api/v1/*``.

    Disabled unless ``rate_limit_enabled`` is true. CORS preflight requests and
    health probes are always skipped. When the limit is exceeded the project's
    standard JSON error envelope is returned with HTTP 429 and a ``Retry-After``
    header. The client key is the direct peer address; behind a reverse proxy
    configure the proxy to set ``X-Forwarded-For`` and have Uvicorn trust it
    (``--proxy-headers``).
    """

    async def dispatch(self, request: Request, call_next):
        if not settings.rate_limit_enabled:
            return await call_next(request)

        path = request.url.path
        # Only guard the API surface; never throttle preflight or health checks.
        if request.method == "OPTIONS" or not path.startswith("/api/v1/"):
            return await call_next(request)
        if path.rstrip("/").endswith("/health"):
            return await call_next(request)

        client = request.client.host if request.client else "unknown"
        retry_after = rate_limiter.hit(
            client,
            settings.rate_limit_requests,
            settings.rate_limit_window_seconds,
        )
        if retry_after > 0:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={
                    "error": {
                        "code": "rate_limited",
                        "message": "Too many requests. Please try again shortly.",
                    }
                },
                headers={"Retry-After": str(max(1, int(math.ceil(retry_after))))},
            )
        return await call_next(request)
