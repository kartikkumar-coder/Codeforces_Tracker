"""Measure uncached and SQLite-cached public Practice indexes on synthetic data.

Run with python -m scripts.benchmark_practice_index.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import statistics
import tempfile
import time
from pathlib import Path

from backend.services.cache import CacheService
from backend.services.practice_catalog import build_catalog_index, catalog_page_from_index
from backend.services.practice_catalog_index import SOURCE_KEY, PracticeCatalogIndexStore, filter_key
from backend.storage import SqliteDatabase
from scripts.benchmark_practice_catalog import fixture


async def measure(size: int, repetitions: int, page_size: int = 2000) -> None:
    """Compare identical pages with and without the derived SQLite cache."""
    problems = fixture(size)
    options = dict(tags=frozenset(["implementation"]), curated=frozenset(),
                   excluded=frozenset(), minimum_rating=800)
    key = filter_key(options["tags"], options["curated"], options["excluded"], 800, None)
    with tempfile.TemporaryDirectory(prefix="practice-index-benchmark-") as directory:
        database = SqliteDatabase(str(Path(directory) / "benchmark.db"))
        await CacheService(database).init_db()
        store = PracticeCatalogIndexStore(database)
        await store.init_db()
        await database.execute(
            "INSERT INTO cache (key, data, expires_at) VALUES (?, ?, ?)",
            (SOURCE_KEY, json.dumps({"problems": problems}), time.time() + 600),
        )
        source = await store.source()
        assert source is not None
        index = build_catalog_index(source[1], **options)
        await store.put(key, source[0], index)
        expected = catalog_page_from_index(index, offset=0, limit=page_size, version=None)

        async def uncached() -> dict:
            source_row = await database.fetch_one("SELECT data FROM cache WHERE key = ?", (SOURCE_KEY,))
            assert source_row is not None
            raw = json.loads(source_row["data"])
            rebuilt = build_catalog_index(raw["problems"], **options)
            return catalog_page_from_index(rebuilt, offset=0, limit=page_size, version=None)

        async def cached() -> dict:
            stored = await store.get(key)
            assert stored is not None, "Fixture index exceeds cache size limit"
            return catalog_page_from_index(stored, offset=0, limit=page_size, version=None)

        async def cached_page() -> dict:
            page = await store.get_page(key, offset=0, limit=page_size, version=None)
            assert page is not None, "Fixture index exceeds cache size limit"
            return page

        operations = (("uncached", uncached), ("cached", cached), ("cached-page", cached_page))
        samples: dict[str, list[float]] = {label: [] for label, _ in operations}
        for trial in range(repetitions):
            ordered = operations if trial % 2 == 0 else tuple(reversed(operations))
            for label, operation in ordered:
                started = time.perf_counter()
                page = await operation()
                payload = json.dumps(page, separators=(",", ":")).encode()
                assert page == expected
                samples[label].append((time.perf_counter() - started) * 1000)
        for label, _ in operations:
            durations = samples[label]
            print(json.dumps({"sample": label, "medianMs": round(statistics.median(durations), 2),
                              "maxMs": round(max(durations), 2), "pageBytes": len(payload)}))
    print("PASS identical pages. Local SQLite only, excluding network and browser rendering.")


def main() -> None:
    """Run the controlled benchmark."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--size", type=int, default=11643)
    parser.add_argument("--repetitions", type=int, default=7)
    parser.add_argument("--page-size", type=int, default=2000)
    args = parser.parse_args()
    if args.size < 1 or args.repetitions < 1 or args.page_size < 1:
        parser.error("size, repetitions and page size must be positive")
    asyncio.run(measure(args.size, args.repetitions, args.page_size))


if __name__ == "__main__":
    main()
