"""Shared fixtures for backend regression tests."""
from collections.abc import Iterator
from pathlib import Path

import anyio
import pytest

import backend.middleware as middleware_module
import backend.routes.auth as auth_routes
import backend.services.cf_api as cf_api_module
from backend.services.auth import AuthService
from backend.services.cache import CacheService
from backend.services.friends import FriendsService
from friend_api_fakes import FriendEnv
from main import app


@pytest.fixture(autouse=True)
def isolated_rate_limit() -> Iterator[None]:
    """Give every test its own rate-limit budget.

    The limiter keeps one request log per client key on the shared application
    instance, so without this the whole session spends a single
    100-requests-per-minute budget and later tests are answered with 429.
    """
    _clear_rate_limit_log()
    yield


def _clear_rate_limit_log() -> None:
    """Empty the shared application's rate-limit request log."""
    node: object | None = app.middleware_stack
    while node is not None:
        log = getattr(node, "requests", None)
        if isinstance(log, dict):
            log.clear()
        node = getattr(node, "app", None)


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


@pytest.fixture
def friend_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> FriendEnv:
    """Install isolated account, friend and cache stores behind the auth routes."""
    auth = AuthService(str(tmp_path / "auth.db"))
    anyio.run(auth.init_db)
    monkeypatch.setattr(middleware_module, "auth_service", auth)
    monkeypatch.setattr(auth_routes, "auth_service", auth)

    friends = FriendsService(str(tmp_path / "friends.db"))
    anyio.run(friends.init_db)
    monkeypatch.setattr(auth_routes, "friends_service", friends)

    cache = CacheService(str(tmp_path / "cache.db"))
    anyio.run(cache.init_db)
    monkeypatch.setattr(cf_api_module, "cache_service", cache)
    return FriendEnv(auth=auth, friends=friends)
