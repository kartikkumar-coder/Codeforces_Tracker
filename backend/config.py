"""Centralized configuration management for the backend."""
from functools import lru_cache
from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # Application
    app_name: str = "Codeforces Tracker"
    app_version: str = "1.0.0"
    debug: bool = False
    environment: str = "development"  # development, staging, production

    # Server
    host: str = "0.0.0.0"
    port: int = 8000
    workers: int = 1

    # Codeforces API
    cf_api_base: str = "https://codeforces.com/api"
    cf_api_timeout: int = 30
    cf_api_rate_limit: int = 100  # requests per minute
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

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()


# Export commonly used settings
settings = get_settings()