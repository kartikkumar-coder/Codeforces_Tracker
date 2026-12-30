"""Summarize voluntary feedback categories without reading message text."""
from __future__ import annotations

import argparse
import json
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path

AREAS = ("practice", "solve", "analytics", "account", "other")
CATEGORIES = ("bug", "confusing", "missing", "other")
EPOCH = date(1970, 1, 1)


def day_number(value: str) -> int:
    day = date.fromisoformat(value)
    if day.isoformat() != value or day < EPOCH:
        raise ValueError("Use a YYYY-MM-DD UTC date on or after 1970-01-01.")
    return (day - EPOCH).days


def theme_query(start: str, end: str) -> str:
    """Build a portable SQLite/D1 query using validated integer day bounds."""
    first, last = day_number(start), day_number(end)
    if first >= last:
        raise ValueError("Require start < end (exclusive).")
    areas = ",".join(f"'{value}'" for value in AREAS)
    categories = ",".join(f"'{value}'" for value in CATEGORIES)
    return f"""WITH classified AS (
  SELECT CASE WHEN area IN ({areas}) THEN area ELSE 'unknown' END AS area,
         CASE WHEN category IN ({categories}) THEN category ELSE 'unknown' END AS category
  FROM product_feedback WHERE created_day >= {first} AND created_day < {last}
)
SELECT area, category, COUNT(*) AS submissions FROM classified
GROUP BY area, category ORDER BY submissions DESC, area, category;"""


def report(snapshot: Path, start: str, end: str) -> dict[str, object]:
    query = theme_query(start, end)
    uri = snapshot.resolve(strict=True).as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        rows = db.execute(query).fetchall()
    return {"startInclusiveUtc": start, "endExclusiveUtc": end,
            "submissions": sum(row[2] for row in rows),
            "themes": [{"area": area, "category": category, "submissions": count}
                       for area, category, count in rows]}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--database", type=Path, help="Protected SQLite snapshot, opened read-only")
    source.add_argument("--sql", action="store_true", help="Print the equivalent read-only D1 query")
    parser.add_argument("--start", required=True, help="Inclusive UTC date, YYYY-MM-DD")
    parser.add_argument("--end", required=True, help="Exclusive UTC date, YYYY-MM-DD")
    args = parser.parse_args()
    try:
        if args.sql:
            print(theme_query(args.start, args.end))
        else:
            print(json.dumps(report(args.database, args.start, args.end), indent=2))
    except (ValueError, OSError, sqlite3.Error):
        parser.error("Invalid date range or unreadable SQLite snapshot.")


if __name__ == "__main__":
    main()
