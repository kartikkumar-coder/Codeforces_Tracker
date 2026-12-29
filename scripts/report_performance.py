"""Read-only, coarse p75 estimates from a protected SQLite snapshot."""
from __future__ import annotations

import argparse
import math
import sqlite3
from datetime import date
from pathlib import Path

from backend.services.performance import BOUNDS, CATALOG_STATES


def report(path: Path, minimum_samples: int = 20, start_day: int | None = None,
           end_day: int | None = None) -> list[tuple[str, str, str, int, float]]:
    if minimum_samples < 1 or not path.is_file() or (start_day is not None and end_day is not None and end_day <= start_day):
        raise ValueError("Provide an existing database and a positive sample minimum.")
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as connection:
        rows = connection.execute(
            """SELECT route,device,metric,bucket,SUM(count) FROM performance_histograms
               WHERE (? IS NULL OR day>=?) AND (? IS NULL OR day<?)
               GROUP BY route,device,metric,bucket ORDER BY route,device,metric,bucket""",
            (start_day, start_day, end_day, end_day),
        ).fetchall()
    groups: dict[tuple[str, str, str], list[tuple[int, int]]] = {}
    for route, device, metric, bucket, count in rows:
        if metric in BOUNDS and metric not in CATALOG_STATES and 0 <= bucket < len(BOUNDS[metric]):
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


def catalog_outcomes(path: Path, minimum_samples: int = 20, start_day: int | None = None,
                     end_day: int | None = None) -> list[tuple[str, int, dict[str, int]]]:
    """Count first-page outcomes per device. Each observation has exactly one state."""
    if minimum_samples < 1 or not path.is_file() or (start_day is not None and end_day is not None and end_day <= start_day):
        raise ValueError("Provide an existing database and a positive sample minimum.")
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as connection:
        rows = connection.execute(
            """SELECT device,metric,SUM(count) FROM performance_histograms
               WHERE route='practice' AND (? IS NULL OR day>=?) AND (? IS NULL OR day<?)
               GROUP BY device,metric ORDER BY device,metric""", (start_day, start_day, end_day, end_day)
        ).fetchall()
    groups: dict[str, dict[str, int]] = {}
    for device, metric, count in rows:
        if metric in CATALOG_STATES:
            groups.setdefault(device, {})[metric] = count
    return [(device, sum(counts.values()), counts) for device, counts in groups.items()
            if sum(counts.values()) >= minimum_samples]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--minimum-samples", type=int, default=20)
    parser.add_argument("--start", type=date.fromisoformat, help="Inclusive UTC date, YYYY-MM-DD")
    parser.add_argument("--end", type=date.fromisoformat, help="Exclusive UTC date, YYYY-MM-DD")
    parser.add_argument("--catalog-outcomes", action="store_true", help="Also show catalog cache and failure counts")
    args = parser.parse_args()
    epoch = date(1970, 1, 1)
    start_day = (args.start - epoch).days if args.start else None
    end_day = (args.end - epoch).days if args.end else None
    for route, device, metric, count, upper in report(args.database, args.minimum_samples, start_day, end_day):
        print(f"{route:12} {device:6} {metric:20} n={count:<6} p75 upper bound={upper:g}")
    if args.catalog_outcomes:
        for device, total, counts in catalog_outcomes(args.database, args.minimum_samples, start_day, end_day):
            failures = counts.get("CATALOG_FAILURE", 0)
            print(f"catalog {device:6} n={total} failure_rate={failures / total:.1%} states={counts}")


if __name__ == "__main__":
    main()
