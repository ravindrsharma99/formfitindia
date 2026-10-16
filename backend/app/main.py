"""FastAPI application factory."""
from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.database import init_engine
from app.core.exceptions import (
    AppError,
    app_error_handler,
    http_error_handler,
    unhandled_exception_handler,
)
from app.core.middleware import (
    RateLimitMiddleware,
    SecurityHeadersMiddleware,
    UsageMiddleware,
)
from app.core.storage import storage
from app.core.worker import job_worker

logger = logging.getLogger("formfit")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: initialise optional metadata DB and sweep stale temp files.
    init_engine()
    removed = storage.cleanup_expired()
    if removed:
        logger.info("Cleaned up %s stale temp files on startup.", removed)

    # Background job worker (no-op when the queue or DB is disabled).
    stop_event = asyncio.Event()
    worker_task: asyncio.Task | None = None
    if settings.jobs_enabled:
        worker_task = asyncio.create_task(job_worker(stop_event))

    try:
        yield
    finally:
        # Shutdown: stop the worker and best-effort cleanup of temp files.
        stop_event.set()
        if worker_task is not None:
            worker_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await worker_task
        storage.cleanup_expired()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "FormFit India image & PDF tools API. Files are processed in memory "
            "or temporary storage and are never persisted by default."
        ),
        lifespan=lifespan,
        docs_url="/docs" if settings.debug else None,
        redoc_url="/redoc" if settings.debug else None,
    )

    # Middleware is applied in reverse order of registration: the last one
    # added is the outermost. Register innermost-first so CORS ends up on the
    # outside and can answer preflight (OPTIONS) requests before any other
    # middleware runs.

    # Count successful tool runs for analytics (no-op without a database).
    app.add_middleware(UsageMiddleware)

    # Per-client-IP throttling. Always registered; the enabled flag is checked
    # per request so it can be configured/toggled without rebuilding the app.
    app.add_middleware(RateLimitMiddleware)

    # Baseline security response headers (HSTS only in production).
    app.add_middleware(SecurityHeadersMiddleware)

    # TrustedHost is only active when an explicit allow-list is configured;
    # the "*" default allows any host.
    if settings.trusted_host_list != ["*"]:
        app.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=settings.trusted_host_list,
        )

    # CORS must be outermost so preflight requests are answered before the
    # rate limiter or other middleware can interfere.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(HTTPException, http_error_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)

    app.include_router(api_router, prefix="/api/v1")

    @app.get("/", tags=["system"])
    async def root() -> dict:
        return {
            "name": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "api": "/api/v1",
            "health": "/api/v1/health",
        }

    # Convenience alias so ``GET /health`` also works (load balancers, uptime
    # monitors and manual checks commonly probe the root path).
    @app.get("/health", tags=["system"], include_in_schema=False)
    async def health_alias() -> dict:
        return {
            "status": "ok",
            "version": settings.app_version,
            "environment": settings.environment,
        }

    return app


app = create_app()
