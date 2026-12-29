"""Report aggregate first-reply timing from a protected, read-only SQLite snapshot."""
from __future__ import annotations

import argparse
import json
import math
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

TARGET_SECONDS = 48 * 3600


def timestamp(value: str) -> float:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("Use an ISO timestamp with a timezone.")
    return parsed.timestamp()


def percentile(values: list[float], fraction: float) -> float | None:
    return values[math.ceil(len(values) * fraction) - 1] if values else None


def report(snapshot: Path, start: str, end: str, as_of: str) -> dict[str, object]:
    start_at, end_at, observed_at = map(timestamp, (start, end, as_of))
    if not start_at < end_at <= observed_at:
        raise ValueError("Require start < end <= as-of.")
    uri = snapshot.resolve(strict=True).as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        rows = db.execute(
            """SELECT c.created_at, (SELECT MIN(m.created_at) FROM support_messages m
               WHERE m.conversation_id=c.id AND m.author='support'
               AND m.created_at>=c.created_at AND m.created_at<=?)
               FROM support_conversations c WHERE c.created_at>=? AND c.created_at<?""",
            (observed_at, start_at, end_at),
        ).fetchall()
    durations = sorted(reply - created for created, reply in rows if reply is not None)
    mature = [(created, reply) for created, reply in rows if created + TARGET_SECONDS <= observed_at]
    within = sum(reply is not None and reply - created <= TARGET_SECONDS for created, reply in mature)
    unanswered = [observed_at - created for created, reply in rows if reply is None]
    return {"start": datetime.fromtimestamp(start_at, timezone.utc).isoformat(),
            "endExclusive": datetime.fromtimestamp(end_at, timezone.utc).isoformat(),
            "asOf": datetime.fromtimestamp(observed_at, timezone.utc).isoformat(),
            "conversations": len(rows), "answered": len(durations), "unanswered": len(unanswered),
            "oldestUnansweredSeconds": max(unanswered) if unanswered else None,
            "answeredP50Seconds": percentile(durations, .5), "answeredP95Seconds": percentile(durations, .95),
            "matureConversations": len(mature), "matureWithin48Hours": within,
            "within48HoursFraction": within / len(mature) if mature else None}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--start", required=True, help="Inclusive ISO timestamp with timezone")
    parser.add_argument("--end", required=True, help="Exclusive ISO timestamp with timezone")
    parser.add_argument("--as-of", required=True, help="Observation cutoff with timezone")
    args = parser.parse_args()
    try:
        print(json.dumps(report(args.database, args.start, args.end, args.as_of), indent=2))
    except (ValueError, OSError, sqlite3.Error) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
