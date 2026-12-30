"""Read-only aggregate report for opted-in Practice sessions in SQLite."""
from __future__ import annotations

import argparse
import json
import sqlite3
import time
from pathlib import Path

QUERY = """SELECT date(started_at, 'unixepoch') AS cohort_utc,
                  COUNT(*) AS starts, SUM(completed) AS completions,
                  ROUND(100.0 * SUM(completed) / COUNT(*), 1) AS completion_percent
           FROM practice_first_sessions
           WHERE revoked=0 AND started_at>=? AND started_at<?
           GROUP BY date(started_at, 'unixepoch')
           HAVING COUNT(*)>=10 ORDER BY cohort_utc"""

LANDING_QUERY = """SELECT l.landing_page, COUNT(*) AS starts, SUM(s.completed) AS completions,
                          ROUND(100.0 * SUM(s.completed) / COUNT(*), 1) AS completion_percent
                   FROM practice_first_sessions s JOIN practice_first_session_landings l
                     ON l.session_hash=s.session_hash
                   WHERE s.revoked=0 AND s.started_at>=? AND s.started_at<?
                   GROUP BY l.landing_page HAVING COUNT(*)>=10 ORDER BY l.landing_page"""


def report_window(now: int, days: int) -> tuple[int, int]:
    """Only include whole UTC days whose four-hour completion window has closed."""
    end = ((now - 4 * 3600) // 86400) * 86400
    return end - days * 86400, end


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--days", type=int, default=7, choices=range(1, 29), metavar="1..28")
    parser.add_argument("--by-landing", action="store_true", help="Group separately consented starts by fixed page category")
    args = parser.parse_args()
    path = args.database.resolve(strict=True)
    with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True) as connection:
        connection.row_factory = sqlite3.Row
        rows = connection.execute(LANDING_QUERY if args.by_landing else QUERY,
                                  report_window(int(time.time()), args.days)).fetchall()
    print(json.dumps([dict(row) for row in rows], indent=2))


if __name__ == "__main__":
    main()
