"""Shared fixtures for backend regression tests."""
from pathlib import Path

import anyio
import pytest

from backend.services.cache import CacheService
from backend.services.friends import FriendsService


@pytest.fixture
def cache_service(tmp_path: Path) -> CacheService:
    """Create an isolated SQLite cache with a small deterministic limit."""
    service = CacheService(str(tmp_path / "cache.db"))
    service.settings = service.settings.model_copy(update={"cache_max_size": 3})
    anyio.run(service.init_db)
    return service


@pytest.fixture
def friends_service(tmp_path: Path) -> FriendsService:
    """Create an isolated SQLite application-level friend store."""
    service = FriendsService(str(tmp_path / "friends.db"))
    anyio.run(service.init_db)
    return service
