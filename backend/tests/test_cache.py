"""Regression tests for the SQLite cache service."""
from backend.services.cache import CacheService


def test_cache_set_get_round_trip(cache_service: CacheService) -> None:
    """A stored payload can be retrieved unchanged."""
    cache_service.set("round-trip", {"value": 42})

    assert cache_service.get("round-trip") == {"value": 42}


def test_cache_does_not_return_expired_payload(cache_service: CacheService) -> None:
    """An expired payload is treated as absent."""
    cache_service.set("expired", {"value": 42}, ttl=-1)

    assert cache_service.get("expired") is None


def test_cache_returns_falsy_payload(cache_service: CacheService) -> None:
    """An empty cached payload is preserved rather than converted to a miss."""
    cache_service.set("falsy", {})

    assert cache_service.get("falsy") == {}


def test_cache_enforces_configured_max_size(cache_service: CacheService) -> None:
    """Writing beyond the configured limit evicts the oldest cache rows."""
    cache_service.set("oldest", {"index": 0}, ttl=10)
    cache_service.set("second", {"index": 1}, ttl=20)
    cache_service.set("third", {"index": 2}, ttl=30)
    cache_service.set("newest", {"index": 3}, ttl=40)

    stats = cache_service.get_stats()

    assert stats["max_size"] == 3
    assert stats["total_entries"] == 3
    assert stats["total_entries"] <= stats["max_size"]
    assert cache_service.get("oldest") is None
    assert cache_service.get("newest") == {"index": 3}
