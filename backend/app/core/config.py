"""Application configuration.

All values are read from environment variables (see `.env.example`).
The app is designed to run without PostgreSQL for file-processing-only use;
the database is only used for persistent metadata (tool usage stats etc.).
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- App ---
    app_name: str = "FormFit India API"
    app_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = True

    # --- CORS ---
    # Comma separated list of allowed origins.
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # --- Deployment hardening ---
    # Comma separated allow-list of ``Host`` headers. ``*`` (the default) allows
    # any host and disables ``TrustedHostMiddleware``; production deployments
    # should list their real domains.
    trusted_hosts: str = "*"
    # Add baseline security response headers (nosniff, frame options, ...).
    security_headers_enabled: bool = True
    # In-memory, per-client-IP rate limiting for /api/v1/*. Disabled by default
    # so local development and the test-suite are unaffected.
    rate_limit_enabled: bool = False
    rate_limit_requests: int = 120
    rate_limit_window_seconds: int = 60

    # --- Upload / processing limits ---
    max_upload_size_mb: int = 25
    max_files_per_request: int = 20
    max_image_pixels: int = 50_000_000  # guards against decompression bombs
    temp_dir_ttl_seconds: int = 900  # 15 minutes

    # --- Database (metadata only, optional) ---
    # PostgreSQL in production; SQLite is supported for local dev/tests.
    database_url: str = ""
    db_enabled: bool = False

    # --- Auth (Phase 2) ---
    # Set AUTH_SECRET_KEY in every real deployment. The default is dev-only.
    auth_secret_key: str = "dev-insecure-secret-change-me"
    auth_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # --- Saved history (Phase 2, opt-in per user) ---
    history_enabled: bool = True
    # How long a saved output stays downloadable.
    history_retention_hours: int = 72
    # When true, opt-in users' outputs are written to disk (short-lived) so the
    # history page can offer them again. Metadata is always stored.
    history_store_outputs: bool = True

    # --- Job queue (Phase 2) ---
    jobs_enabled: bool = True
    job_result_ttl_seconds: int = 3600
    job_worker_poll_seconds: float = 0.2
    # Max jobs processed concurrently by the in-process worker.
    job_worker_concurrency: int = 2

    # --- AI/RAG (Phase 2, optional) ---
    ai_enabled: bool = False
    ai_provider: str = ""
    ai_api_key: str = ""
    # OpenAI-compatible base URL (e.g. https://api.openai.com/v1).
    ai_base_url: str = "https://api.openai.com/v1"
    ai_model: str = "gpt-4o-mini"
    ai_timeout_seconds: float = 30.0

    # --- Email / SMTP (Phase 2, optional) ---
    # When SMTP is not configured, email endpoints fail with a clear 503 and
    # password resets log the link instead of sending it (dev-friendly).
    smtp_enabled: bool = False
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = "FormFit India <no-reply@formfit.local>"
    smtp_use_tls: bool = True
    # How long a password-reset link stays valid.
    password_reset_expire_minutes: int = 30
    # How long an email-verification link stays valid.
    email_verification_expire_minutes: int = 60 * 24
    # When true *and* SMTP is configured, signing in requires a verified email.
    # Off by default so the app keeps working without SMTP (the site must never
    # lock accounts out just because mail delivery is unavailable).
    email_verification_required: bool = False
    # Base URL used to build links in outgoing emails.
    frontend_base_url: str = "http://localhost:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def trusted_host_list(self) -> list[str]:
        return [h.strip() for h in self.trusted_hosts.split(",") if h.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() == "production"

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def ai_configured(self) -> bool:
        return bool(self.ai_enabled and self.ai_api_key)

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_enabled and self.smtp_host)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
