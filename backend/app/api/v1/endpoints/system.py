"""System / health endpoints."""
from __future__ import annotations

from fastapi import APIRouter

from app.core.config import settings
from app.core.database import db_status
from app.schemas.common import HealthResponse

router = APIRouter(tags=["system"])


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        version=settings.app_version,
        environment=settings.environment,
        database=db_status(),
    )
