"""Centralized configuration management for the backend."""
from functools import lru_cache
from typing import Optional

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # Application
    app_name: str = "Codeforces Tracker"
    app_version: str = "1.0.0"
    debug: bool = False
    environment: str = "development"  # development, staging, production

    # Optional address explicitly intended for public display.
    support_public_email: str = ""

    # Server
    host: str = "0.0.0.0"
    port: int = 8000
    workers: int = 1

    # Codeforces API
    cf_api_base: str = "https://codeforces.com/api"
    cf_api_timeout: int = 30
    cf_api_min_request_interval: float = 2.0  # minimum seconds between upstream requests

    # Cache
    cache_ttl: int = 3600  # seconds
    cache_max_size: int = 10000  # max cache entries

    # Database
    db_path: str = "./data/cf_tracker.db"
    db_pool_size: int = 5

    # CORS
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:3000"]
    cors_allow_credentials: bool = True
    cors_allow_methods: list[str] = ["*"]
    cors_allow_headers: list[str] = ["*"]

    # Logging
    log_level: str = "INFO"
    log_format: str = "json"  # json, text
    log_file: Optional[str] = None

    # Rate Limiting
    rate_limit_enabled: bool = True
    rate_limit_requests: int = 100
    rate_limit_window: int = 60  # seconds

    # Security
    secret_key: str = "change-me-in-production"
    access_token_expire_minutes: int = 30

    # Sessions
    # Sessions are opaque random tokens stored HASHED, so there is no
    # session-signing secret to configure here.
    session_cookie_name: str = "cf_session"
    session_ttl_days: int = Field(default=30, gt=0)
    session_cookie_secure: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @model_validator(mode="after")
    def _apply_session_cookie_secure_default(self) -> "Settings":
        """Default the session cookie's secure flag to true in production only."""
        if "session_cookie_secure" not in self.model_fields_set:
            self.session_cookie_secure = self.environment.lower() == "production"
        return self


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()


# Export commonly used settings
settings = get_settings()
