"""Utilities for reading uploads with size limits enforced during streaming."""
from __future__ import annotations

from fastapi import UploadFile

from app.core.config import settings
from app.core.exceptions import FileTooLargeError


async def read_upload(file: UploadFile, *, max_bytes: int | None = None) -> bytes:
    """Read an UploadFile fully, enforcing the configured maximum size.

    Reads in chunks so an oversized upload is rejected without buffering the
    entire payload into memory first.
    """
    limit = max_bytes if max_bytes is not None else settings.max_upload_size_bytes
    chunks: list[bytes] = []
    total = 0
    chunk_size = 1024 * 1024  # 1 MiB
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            raise FileTooLargeError(
                f"'{file.filename or 'file'}' exceeds the "
                f"{settings.max_upload_size_mb} MB limit."
            )
        chunks.append(chunk)
    return b"".join(chunks)


def human_size(num_bytes: int) -> str:
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024 or unit == "GB":
            return f"{size:.1f} {unit}" if unit != "B" else f"{int(size)} B"
        size /= 1024
    return f"{size:.1f} GB"
