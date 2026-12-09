"""Track the subagent jobs and say what to do next, in seconds rather than minutes.

A subagent can end its turn without writing anything, and the harness will
not tell the orchestrator until the stale timeout expires. This tool watches the
session database instead, so a silent agent is noticed in seconds and can be
resumed immediately.

    python .agents/dispatch.py open <id> --agent deep-low --expect <path> --verify "<cmd>"
    python .agents/dispatch.py bind <id> <session-id>
    python .agents/dispatch.py check
    python .agents/dispatch.py close <id>

``check`` prints one line per job with a VERDICT and the NEXT ACTION:

    LANDED     the expected files are on disk -> run the verify command
    NO-OUTPUT  the agent produced nothing   -> resume it with the same brief
    SILENT     the agent went quiet         -> resume it with the same brief
    ACTIVE     the agent is still working   -> wait
"""
from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

QUEUE_PATH = Path(__file__).with_name("queue.json")
DB_PATH = Path.home() / ".local" / "share" / "opencode" / "opencode.db"

#: An agent that has produced nothing for this long is presumed dead.
SILENT_SECONDS = 120
#: An agent that has produced nothing AT ALL is dead whatever the clock says.
NO_OUTPUT_SECONDS = 900


@dataclass
class Job:
    """One dispatched subagent and what it was asked to produce."""

    id: str
    agent: str
    expects: list[str] = field(default_factory=list)
    verify: str = ""
    session: str = ""
    baseline: dict[str, float] = field(default_factory=dict)
    opened_at: float = field(default_factory=time.time)


def load_queue() -> list[Job]:
    """Read the queue."""
    if not QUEUE_PATH.is_file():
        return []
    raw = json.loads(QUEUE_PATH.read_text(encoding="utf-8"))
    return [Job(**item) for item in raw]


def save_queue(jobs: list[Job]) -> None:
    """Write the queue."""
    QUEUE_PATH.write_text(
        json.dumps([asdict(job) for job in jobs], indent=2) + "\n", encoding="utf-8"
    )


def session_activity(session_id: str) -> tuple[float, int, int, int]:
    """Return the last activity, the assistant message count, the text count and the total."""
    if not DB_PATH.is_file():
        return 0.0, 0, 0, 0
    connection = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    try:
        row = connection.execute(
            "SELECT MAX(time_updated) FROM message WHERE session_id = ?", (session_id,)
        ).fetchone()
        last = float(row[0]) if row and row[0] else 0.0
        messages = connection.execute(
            "SELECT COUNT(*) FROM message WHERE session_id = ? AND json_extract(data, '$.role') = 'assistant'",
            (session_id,),
        ).fetchone()
        assistant = int(messages[0]) if messages else 0
        parts = connection.execute(
            "SELECT COUNT(*) FROM part WHERE session_id = ? AND json_extract(data, '$.type') = 'text' "
            "AND LENGTH(COALESCE(json_extract(data, '$.text'), '')) > 0",
            (session_id,),
        ).fetchone()
        texts = int(parts[0]) if parts else 0
        total = connection.execute(
            "SELECT COUNT(*) FROM message WHERE session_id = ?", (session_id,)
        ).fetchone()
        return last, assistant, texts, int(total[0]) if total else 0
    except sqlite3.Error:
        return 0.0, 0, 0, 0
    finally:
        connection.close()


def stamp(path: str) -> float:
    """Return the file's modification time, or 0 when it does not exist."""
    target = Path(path)
    if not target.exists():
        return 0.0
    return target.stat().st_mtime


def assess(job: Job, now: float) -> tuple[str, str]:
    """Return the verdict and the next action for one job."""
    if not job.session:
        return "UNBOUND", "bind the session id the agent was given"

    landed = [
        path
        for path in job.expects
        if stamp(path) > (job.baseline.get(path) or job.opened_at)
    ]
    last, assistant, texts, total = session_activity(job.session)
    age = now - last if last else now - job.opened_at

    if landed and len(landed) == len(job.expects):
        action = f"run: {job.verify}" if job.verify else "review the diff"
        return "LANDED", action

    if total == 0:
        return (
            "GONE",
            "the transcript was purged: judge by the files alone, do not resume it",
        )

    if assistant == 0 or texts == 0:
        return (
            "NO-OUTPUT",
            f"resume: task(task_id=\"{job.session}\", prompt=<the same brief>)",
        )

    if age > SILENT_SECONDS:
        return (
            "SILENT",
            f"resume: task(task_id=\"{job.session}\", prompt=<the same brief>)",
        )

    return "ACTIVE", "wait"


def command_open(arguments: argparse.Namespace) -> int:
    """Register a job and record the baseline the files had."""
    jobs = [job for job in load_queue() if job.id != arguments.id]
    job = Job(
        id=arguments.id,
        agent=arguments.agent,
        expects=list(arguments.expect or []),
        verify=arguments.verify or "",
    )
    for path in job.expects:
        job.baseline[path] = stamp(path)
    jobs.append(job)
    save_queue(jobs)
    print(f"opened {job.id} ({job.agent}); expects {job.expects or 'nothing specific'}")
    return 0


def command_bind(arguments: argparse.Namespace) -> int:
    """Record the session an agent is running in."""
    jobs = load_queue()
    for job in jobs:
        if job.id == arguments.id:
            job.session = arguments.session
            save_queue(jobs)
            print(f"bound {job.id} -> {job.session}")
            return 0
    print(f"no job named {arguments.id}")
    return 1


def command_check(_: argparse.Namespace) -> int:
    """Report every job and what to do next."""
    jobs = load_queue()
    if not jobs:
        print("no jobs are open")
        return 0
    now = time.time()
    for job in jobs:
        verdict, action = assess(job, now)
        age = now - job.opened_at
        print(f"[{verdict:9}] {job.id:24} agent={job.agent:16} open={age / 60:5.1f}m  {action}")
    return 0


def command_close(arguments: argparse.Namespace) -> int:
    """Remove a finished job."""
    jobs = [job for job in load_queue() if job.id != arguments.id]
    save_queue(jobs)
    print(f"closed {arguments.id}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    opener = commands.add_parser("open")
    opener.add_argument("id")
    opener.add_argument("--agent", default="deep-low")
    opener.add_argument("--expect", action="append")
    opener.add_argument("--verify", default="")
    opener.set_defaults(handler=command_open)

    binder = commands.add_parser("bind")
    binder.add_argument("id")
    binder.add_argument("session")
    binder.set_defaults(handler=command_bind)

    checker = commands.add_parser("check")
    checker.set_defaults(handler=command_check)

    closer = commands.add_parser("close")
    closer.add_argument("id")
    closer.set_defaults(handler=command_close)

    arguments = parser.parse_args()
    return int(arguments.handler(arguments))


if __name__ == "__main__":
    sys.exit(main())
