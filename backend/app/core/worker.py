"""Background worker for the job queue (Phase 2).

Runs inside the FastAPI lifespan as a lightweight asyncio task: it periodically
claims queued jobs and processes them in a threadpool so PDF/image work never
blocks the event loop. Disabled automatically when the queue is off.
"""
from __future__ import annotations

import asyncio
import logging

from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.database import session_factory
from app.services import history_service, job_service

logger = logging.getLogger("formfit")


def _tick(factory) -> int:
    with factory() as db:
        processed = job_service.process_pending(db, limit=settings.job_worker_concurrency)
        history_service.prune_expired(db)
        return processed


async def job_worker(stop_event: asyncio.Event) -> None:
    if not settings.jobs_enabled:
        return
    while not stop_event.is_set():
        factory = session_factory()
        if factory is not None:
            try:
                processed = await run_in_threadpool(_tick, factory)
                if processed:
                    logger.info("Job worker processed %s job(s).", processed)
            except Exception:  # noqa: BLE001 - never let the worker die silently
                logger.exception("Job worker tick failed.")
        try:
            await asyncio.wait_for(
                stop_event.wait(), timeout=settings.job_worker_poll_seconds
            )
        except asyncio.TimeoutError:
            continue
