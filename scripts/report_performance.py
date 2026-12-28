"""Read-only, coarse p75 estimates from a protected SQLite snapshot."""
from __future__ import annotations

import argparse
import math
import sqlite3
from pathlib import Path

from backend.services.performance import BOUNDS


def report(path: Path, minimum_samples: int = 20) -> list[tuple[str, str, str, int, float]]:
    if minimum_samples < 1 or not path.is_file():
        raise ValueError("Provide an existing database and a positive sample minimum.")
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as connection:
        rows = connection.execute(
            """SELECT route,device,metric,bucket,SUM(count) FROM performance_histograms
               GROUP BY route,device,metric,bucket ORDER BY route,device,metric,bucket"""
        ).fetchall()
    groups: dict[tuple[str, str, str], list[tuple[int, int]]] = {}
    for route, device, metric, bucket, count in rows:
        if metric in BOUNDS and 0 <= bucket < len(BOUNDS[metric]):
            groups.setdefault((route, device, metric), []).append((bucket, count))
    result = []
    for (route, device, metric), buckets in groups.items():
        total = sum(count for _, count in buckets)
        if total < minimum_samples:
            continue
        target = math.ceil(total * 0.75)
        cumulative = 0
        for bucket, count in buckets:
            cumulative += count
            if cumulative >= target:
                result.append((route, device, metric, total, BOUNDS[metric][bucket]))
                break
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--minimum-samples", type=int, default=20)
    args = parser.parse_args()
    for route, device, metric, count, upper in report(args.database, args.minimum_samples):
        print(f"{route:12} {device:6} {metric:3} n={count:<6} p75 upper bound={upper:g}")


if __name__ == "__main__":
    main()
