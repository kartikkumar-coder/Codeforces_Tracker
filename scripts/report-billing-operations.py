"""Read aggregate billing operations from an explicit local SQLite database."""
from __future__ import annotations

import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path, help="Existing SQLite snapshot or database")
    args = parser.parse_args()
    try:
        path = args.database.resolve(strict=True)
        if not path.is_file():
            raise ValueError("Database must be an existing file.")
        query = Path(__file__).with_name("billing-operations.sql").read_text(encoding="utf-8-sig")
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as connection:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA query_only = ON")
            rows = [dict(row) for row in connection.execute(query)]
        for row in rows:
            row["mode"] = "live" if row.pop("live") else "test"
        print(json.dumps({"currency": "USD", "scope": "retained_records", "modes": rows}, indent=2))
        return 0
    except (OSError, ValueError, sqlite3.Error) as error:
        print(f"Cannot read billing aggregates: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
