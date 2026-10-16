"""Temporary file storage with automatic cleanup.

Design goals (Phase 1 privacy requirements):
* Random temporary filenames.
* No persistence of user files beyond the processing window.
* Opportunistic + background cleanup on a TTL.
"""
from __future__ import annotations

import os
import tempfile
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

from app.core.config import settings


@dataclass
class TempFile:
    path: Path
    created_at: float = field(default_factory=time.time)

    @property
    def name(self) -> str:
        return self.path.name


class TempStorage:
    """Manages a directory of short-lived, randomly named files."""

    def __init__(self, base_dir: Path | None = None, ttl_seconds: int | None = None) -> None:
        self.base_dir = Path(base_dir or tempfile.gettempdir()) / "formfit"
        self.ttl_seconds = ttl_seconds or settings.temp_dir_ttl_seconds
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def new_path(self, suffix: str = "") -> Path:
        if suffix and not suffix.startswith("."):
            suffix = "." + suffix
        return self.base_dir / f"{uuid.uuid4().hex}{suffix}"

    def write_bytes(self, data: bytes, suffix: str = "") -> TempFile:
        path = self.new_path(suffix)
        path.write_bytes(data)
        return TempFile(path=path)

    def register(self, path: Path) -> TempFile:
        return TempFile(path=Path(path))

    def cleanup(self, files: Iterable[TempFile | Path]) -> None:
        for item in files:
            path = item.path if isinstance(item, TempFile) else item
            try:
                os.remove(path)
            except FileNotFoundError:
                pass
            except OSError:
                # Best effort; never fail a request because cleanup failed.
                pass

    def cleanup_expired(self) -> int:
        """Remove files older than the TTL. Returns count removed."""
        removed = 0
        now = time.time()
        if not self.base_dir.exists():
            return removed
        for entry in self.base_dir.iterdir():
            try:
                if entry.is_file() and (now - entry.stat().st_mtime) > self.ttl_seconds:
                    os.remove(entry)
                    removed += 1
            except OSError:
                continue
        return removed


storage = TempStorage()
