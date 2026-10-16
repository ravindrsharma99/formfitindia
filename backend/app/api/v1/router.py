"""Aggregate API v1 router."""
from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.endpoints import (
    ai,
    auth,
    email,
    history,
    image_tools,
    jobs,
    office,
    pdf_tools,
    system,
    utility,
)

api_router = APIRouter()
api_router.include_router(system.router)
api_router.include_router(image_tools.router)
api_router.include_router(pdf_tools.router)
api_router.include_router(office.router)
api_router.include_router(utility.router)
api_router.include_router(auth.router)
api_router.include_router(email.router)
api_router.include_router(history.router)
api_router.include_router(jobs.router)
api_router.include_router(ai.router)
