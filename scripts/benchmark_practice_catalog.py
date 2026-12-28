"""Compare public Practice payloads using a deterministic synthetic problemset.

Run from the repository root with python -m scripts.benchmark_practice_catalog.
"""
import argparse
import gzip
import json
import math
import statistics
import time

from backend.services.practice_catalog import catalog_page

FIELDS = ("contestId", "index", "name", "type", "rating", "tags")


def fixture(size: int) -> list[dict]:
    return [{
        "contestId": i + 1, "index": "A", "name": f"Example {i + 1}",
        "type": "PROGRAMMING", "rating": 800 + (i % 22) * 100 if i % 13 else None,
        "tags": ["implementation" if i % 5 == 0 else "math", "dp" if i % 3 else "greedy"],
        "unneeded": "not part of the Practice projection",
    } for i in range(size)]


def encode(value: object) -> bytes:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=True).encode()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--size", type=int, default=11643)
    parser.add_argument("--repetitions", type=int, default=7)
    args = parser.parse_args()
    if args.size < 1 or args.repetitions < 1:
        parser.error("size and repetitions must be positive")
    problems = fixture(args.size)
    options = dict(tags=frozenset({"implementation"}), curated=frozenset(),
                   excluded=frozenset(), minimum_rating=800, limit=2000, version=None)

    def full() -> bytes:
        return encode({"problems": [{key: p[key] for key in FIELDS if key in p} for p in problems]})

    def first_page() -> bytes:
        return encode(catalog_page(problems, offset=0, **options))

    expected = {(p["contestId"], p["index"]) for p in problems
                if p["rating"] is not None and "implementation" in p["tags"]}
    actual: set[tuple[int, str]] = set()
    offset, version = 0, None
    while True:
        page = catalog_page(problems, offset=offset, **{**options, "version": version})
        assert not page["versionChanged"]
        version = page["version"]
        actual.update((p["contestId"], p["index"]) for p in page["problems"])
        if page["nextOffset"] is None:
            break
        offset = page["nextOffset"]
    assert actual == expected, "Catalog eligibility differs from the full bank"

    for label, make in (("full", full), ("first_page", first_page)):
        durations = []
        for _ in range(args.repetitions):
            start = time.perf_counter()
            payload = make()
            json.loads(payload)
            durations.append((time.perf_counter() - start) * 1000)
        durations.sort()
        print(json.dumps({"sample": label, "decodedBytes": len(payload),
                          "gzipBytes": len(gzip.compress(payload)),
                          "medianBuildParseMs": round(statistics.median(durations), 2),
                          "p95BuildParseMs": round(durations[math.ceil(len(durations) * .95) - 1], 2)}))
    print(f"PASS identical eligibility for {len(actual)} synthetic problems")
    print("Local build/parse only. No network, browser, cache or real-user timing is measured.")


if __name__ == "__main__":
    main()
