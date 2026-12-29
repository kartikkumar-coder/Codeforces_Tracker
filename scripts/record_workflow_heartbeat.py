"""Record a scheduled workflow's operational heartbeat in D1."""
from __future__ import annotations

import argparse
import json
import os
import re
import tomllib
import urllib.request
from pathlib import Path
from uuid import UUID

WORKFLOWS = {"operational", "availability"}
HEARTBEAT_SQL = """INSERT INTO workflow_heartbeats (workflow, scheduled_at)
VALUES (?, CAST(strftime('%s', 'now') AS INTEGER))
ON CONFLICT(workflow) DO UPDATE SET scheduled_at = MAX(scheduled_at, excluded.scheduled_at)"""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Keep the API token on the fixed Cloudflare endpoint."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def database_id(config: Path) -> str:
    """Resolve the same D1 binding used by the Worker."""
    with config.open("rb") as f:
        bindings = tomllib.load(f).get("d1_databases", [])
    ids = [str(UUID(item["database_id"])) for item in bindings if item.get("binding") == "DB"]
    if len(ids) != 1:
        raise ValueError("Database binding is unavailable")
    return ids[0]


def query(sql: str, params: list[str], account: str, token: str, db: str) -> None:
    """Execute a fixed internal query without exposing response or credentials."""
    if not re.fullmatch(r"[a-fA-F0-9]{32}", account) or not token:
        raise ValueError("Heartbeat configuration is unavailable")
    db = str(UUID(db))
    request = urllib.request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{db}/query",
        data=json.dumps({"sql": sql, "params": params}).encode(),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"}, method="POST",
    )
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=30) as response:
            result = json.load(response)
        if result.get("success") is not True or not result.get("result") or not all(
            item.get("success") is True for item in result["result"]
        ):
            raise ValueError("Heartbeat query failed")
    except (OSError, ValueError, TypeError, AttributeError):
        raise ValueError("Heartbeat query failed") from None


def record(workflow: str, account: str, token: str, db: str) -> None:
    """Write only a fixed operational marker."""
    if workflow not in WORKFLOWS:
        raise ValueError("Heartbeat configuration is unavailable")
    query(HEARTBEAT_SQL, [workflow], account, token, db)


def check(account: str, token: str, db: str) -> None:
    """Verify the API and table with a read-only query."""
    query("SELECT workflow FROM workflow_heartbeats LIMIT 2", [], account, token, db)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--workflow", choices=sorted(WORKFLOWS))
    mode.add_argument("--check", action="store_true", help="Read-only API and table check")
    args = parser.parse_args()
    try:
        account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
        token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
        db = database_id(Path("wrangler.toml"))
        if args.check:
            check(account, token, db)
        else:
            record(args.workflow, account, token, db)
    except (OSError, ValueError, KeyError, TypeError):
        raise SystemExit("Operational heartbeat query could not be completed") from None
    print("Heartbeat API and table available" if args.check else "Operational heartbeat recorded")


if __name__ == "__main__":
    main()
