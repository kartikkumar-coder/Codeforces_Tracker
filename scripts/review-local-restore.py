"""Exercise D1 export and restore using synthetic data in two temporary local databases."""
from __future__ import annotations

import json
import os
from pathlib import Path

from record_workflow_heartbeat import HEARTBEAT_SQL
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CONFIG = """name = "cf-tracker-restore-fixture"
compatibility_date = "2026-12-05"
[[d1_databases]]
binding = "DB"
database_name = "restore-fixture"
database_id = "00000000-0000-4000-8000-000000000001"
migrations_dir = "migrations"
"""
SEED = """
INSERT INTO users (id, email, password_hash, is_admin, created_at) VALUES
  ('fixture-owner', 'owner@example.test', 'synthetic-hash', 0, 1700000000),
  ('fixture-other', 'other@example.test', 'synthetic-hash', 0, 1700000000);
INSERT INTO saved_handles (user_id, handle, handle_key, created_at)
  VALUES ('fixture-owner', 'Fixture', 'fixture', 1700000000);
INSERT INTO practice_queue (user_id, handle_key, contest_id, problem_index, name, solved, saved_at)
  VALUES ('fixture-owner', 'fixture', 1801, 'A', 'Synthetic problem', 0, 1700000000);
INSERT INTO training_sync (user_id, handle_key, revision, state_json)
  VALUES ('fixture-owner', 'fixture', 1, '{"version":1}');
INSERT INTO performance_histograms (day, route, device, metric, bucket, count)
  VALUES (20000, 'practice', 'mobile', 'CLS', 1, 3);
INSERT INTO workflow_heartbeats (workflow, scheduled_at) VALUES ('operational', 1700000000);
INSERT INTO workflow_watch_state VALUES ('operational', 1700000100, 'overdue');
INSERT INTO workflow_incidents (workflow, started_at, initial_outcome) VALUES ('operational', 1700000100, 'overdue');
INSERT INTO workflow_alert_deliveries (workflow, started_at, attempts, next_attempt_at, sent_at)
  VALUES ('operational', 1700000100, 1, 1700001000, 1700000101);
"""
QUERIES = (
    "SELECT id, email, password_hash, is_admin, created_at FROM users ORDER BY id",
    "SELECT * FROM saved_handles ORDER BY user_id, handle_key",
    "SELECT * FROM practice_queue ORDER BY user_id, handle_key, contest_id, problem_index",
    "SELECT * FROM training_sync ORDER BY user_id, handle_key",
    "SELECT * FROM performance_histograms ORDER BY day, route, device, metric, bucket",
    "SELECT * FROM workflow_heartbeats ORDER BY workflow",
    "SELECT * FROM workflow_watch_state ORDER BY workflow",
    "SELECT * FROM workflow_incidents ORDER BY workflow, started_at",
    "SELECT * FROM workflow_alert_deliveries ORDER BY workflow, started_at",
    "SELECT name FROM d1_migrations ORDER BY name",
)


def main() -> None:
    node = shutil.which("node")
    wrangler = ROOT / "node_modules" / "wrangler" / "bin" / "wrangler.js"
    if not node or not wrangler.is_file():
        raise SystemExit("Install the repository's Node dependencies first.")
    # Do not pass production Cloudflare credentials to the local CLI.
    env = {key: value for key, value in os.environ.items()
           if not key.upper().startswith(("CLOUDFLARE_", "CF_", "WRANGLER_"))}
    env.update({"WRANGLER_SEND_METRICS": "false", "CI": "true"})

    def run(directory: Path, *args: str) -> str:
        result = subprocess.run([node, str(wrangler), "d1", *args], cwd=directory, env=env,
                                encoding="utf-8", errors="replace", capture_output=True, check=False, timeout=180)
        if result.returncode:
            raise RuntimeError(f"Local D1 command failed ({result.returncode}): {result.stderr[-2000:]} {result.stdout[-2000:]}")
        return result.stdout

    def rows(directory: Path) -> list[object]:
        output = run(directory, "execute", "restore-fixture", "--local", "--json",
                     "--command", "; ".join(QUERIES) + ";")
        return [result["results"] for result in json.loads(output)]

    with tempfile.TemporaryDirectory(prefix="cf-tracker-restore-") as temp:
        root = Path(temp)
        source, restored = root / "source", root / "restored"
        for directory in (source, restored):
            directory.mkdir()
            (directory / "wrangler.toml").write_text(CONFIG, encoding="utf-8")
        shutil.copytree(ROOT / "migrations", source / "migrations")
        run(source, "migrations", "apply", "restore-fixture", "--local")
        run(source, "execute", "restore-fixture", "--local", "--command", SEED)
        run(source, "execute", "restore-fixture", "--local", "--command",
            HEARTBEAT_SQL.replace("?", "'operational'"))
        expected = rows(source)
        if len(expected) != len(QUERIES) or len(expected[0]) != 2 or any(len(result) != 1 for result in expected[1:-1]) or not expected[-1]:
            raise AssertionError("Synthetic source data or migrations are missing.")
        dump = root / "fixture.sql"
        run(source, "export", "restore-fixture", "--local", "--skip-confirmation", "--output", str(dump))
        run(restored, "execute", "restore-fixture", "--local", "--file", str(dump), "--yes")
        actual = rows(restored)
        if actual != expected:
            raise AssertionError("Restored fixture rows differ from the source.")
        print("PASS local D1 export and restore: users, handles, queue, training, metrics, workflow history, alert state and migrations match.")


if __name__ == "__main__":
    main()
