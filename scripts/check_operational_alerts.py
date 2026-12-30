"""Evaluate bounded Cloudflare operational logs without printing raw records."""
from __future__ import annotations

import argparse
import json
import math
import os
import time
import urllib.error
import urllib.request
from collections import Counter
from typing import Any

EVENTS = {"upstream_cache", "upstream_queue", "notification_job",
          "retention_notifications", "retention_support", "workflow_watchdog", "workflow_alert", "feedback_health", "feedback_rejection"}
OUTCOMES = {"upstream_cache": {"hit", "miss", "stale", "error"},
            "upstream_queue": {"complete", "error", "overloaded", "expired"},
            "notification_job": {"complete", "error"},
            "workflow_watchdog": {"fresh", "overdue", "unavailable"},
            "workflow_alert": {"sent", "delivery_error", "storage_error"},
            "feedback_rejection": {"invalid", "local_limit", "global_limit", "conflict", "storage_error"}}
WINDOW_MS = 30 * 60 * 1000
INGESTION_DELAY_MS = 5 * 60 * 1000
LIMIT = 2000


def payloads(value: Any) -> list[dict[str, Any]]:
    """Find structured application events inside the provider's log envelope."""
    if isinstance(value, dict):
        if isinstance(value.get("event"), str) and value["event"] in EVENTS:
            return [value]
        return [item for child in value.values() for item in payloads(child)]
    if isinstance(value, list):
        return [item for child in value for item in payloads(child)]
    if isinstance(value, str) and value.lstrip().startswith("{"):
        try:
            parsed = json.loads(value)
        except ValueError:
            return []
        return payloads(parsed) if isinstance(parsed, dict) else []
    return []


def query_window(start: int, end: int, account: str, token: str) -> list[dict[str, Any]]:
    body = {
        "queryId": "cf-tracker-operational-alerts", "dry": True, "view": "events", "limit": LIMIT,
        "timeframe": {"from": start, "to": end},
        "parameters": {
            "filters": [{"key": "$workers.scriptName", "operation": "eq", "type": "string", "value": "cf-tracker"}],
            "needle": {"value": "upstream_cache|upstream_queue|notification_job|retention_notifications|retention_support|workflow_watchdog|workflow_alert|feedback_health|feedback_rejection",
                       "isRegex": True},
        },
    }
    url = f"https://api.cloudflare.com/client/v4/accounts/{account}/workers/observability/telemetry/query"
    request = urllib.request.Request(url, json.dumps(body).encode(),
                                     {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
                                     method="POST")
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            data = json.load(response)
    except urllib.error.HTTPError as exc:
        raise ValueError(f"Telemetry API returned HTTP {exc.code}") from None
    except (OSError, ValueError):
        raise ValueError("Telemetry API could not be read") from None
    if not data.get("success"):
        raise ValueError("Telemetry query failed")
    result = data.get("result", {}).get("events")
    if not isinstance(result, dict) or not isinstance(result.get("events"), list):
        raise ValueError("Telemetry response has an unexpected shape")
    records = result["events"]
    if len(records) >= LIMIT or (isinstance(result.get("count"), (int, float)) and result["count"] > len(records)):
        raise ValueError("Telemetry window is sampled or truncated; narrow the query window")
    events = []
    for record in records:
        found = payloads(record)
        if len(found) != 1:
            raise ValueError("Telemetry record did not contain exactly one recognized operational event")
        events.extend(found)
    return events


def evaluate(windows: list[list[dict[str, Any]]]) -> tuple[list[str], list[dict[str, Any]]]:
    """Require two windows for degradation and report missing heartbeats separately."""
    if len(windows) != 2:
        raise ValueError("Two consecutive windows are required")
    summaries: list[dict[str, Any]] = []
    for events in windows:
        counts: Counter[str] = Counter()
        queue_times = []
        lag = 0
        retention_samples: Counter[str] = Counter()
        feedback_samples = 0
        feedback_capacity = 0
        feedback_backlog = 0
        feedback_oldest: int | None = None
        for event in events:
            name = event.get("event")
            outcome = event.get("outcome")
            if name in OUTCOMES and (not isinstance(outcome, str) or outcome not in OUTCOMES[name]):
                raise ValueError("Operational event has an invalid outcome")
            if name == "workflow_watchdog":
                workflow = event.get("workflow")
                if not isinstance(workflow, str) or workflow not in {"operational", "availability"}:
                    raise ValueError("Operational event has an invalid workflow")
                counts[f"{name}:{workflow}:{outcome}"] += 1
                if outcome == "unavailable":
                    reason = event.get("reason", "unknown")
                    allowed = {"timeout", "http_403", "http_429", "http_error", "fetch_error",
                               "invalid_json", "invalid_payload", "storage_error", "unknown"}
                    if not isinstance(reason, str) or reason not in allowed:
                        raise ValueError("Operational event has an invalid failure reason")
                    counts[f"{name}:{workflow}:{reason}"] += 1
            elif name in OUTCOMES and isinstance(outcome, str):
                counts[f"{name}:{outcome}"] += 1
            if name == "feedback_health":
                eligible, age, capacity = event.get("eligible"), event.get("oldest_eligible_seconds"), event.get("capacity_used")
                if (type(eligible) is not int or not 0 <= eligible <= 201 or
                    type(capacity) is not int or not 0 <= capacity <= 100 or
                    not (age is None or (type(age) is int and 0 <= age <= 315_360_000)) or
                    (eligible == 0) != (age is None)):
                    raise ValueError("Operational event has invalid feedback gauges")
                feedback_samples += 1
                feedback_capacity = max(feedback_capacity, capacity)
                feedback_backlog = max(feedback_backlog, eligible)
                if age is not None:
                    feedback_oldest = max(feedback_oldest or 0, age)
            if name == "upstream_queue":
                elapsed = event.get("elapsed_ms")
                if isinstance(elapsed, (int, float)) and not isinstance(elapsed, bool) and 0 <= elapsed <= 120000:
                    queue_times.append(elapsed)
            if name in {"retention_notifications", "retention_support"}:
                retention_samples[name] += 1
                age = event.get("oldest_eligible_seconds")
                if isinstance(age, (int, float)) and not isinstance(age, bool) and age >= 0:
                    lag = max(lag, int(age))
        cache = sum(n for key, n in counts.items() if key.startswith("upstream_cache:"))
        bad = counts["upstream_cache:stale"] + counts["upstream_cache:error"]
        queue_times.sort()
        p95 = queue_times[math.ceil(len(queue_times) * .95) - 1] if queue_times else None
        summaries.append({"counts": dict(counts), "cacheSamples": cache, "cacheBadFraction": bad / cache if cache else None,
                          "queueSamples": len(queue_times), "queueP95Ms": p95,
                          "feedbackSamples": feedback_samples, "feedbackCapacityMax": feedback_capacity,
                          "feedbackBacklogMax": feedback_backlog, "feedbackOldestSeconds": feedback_oldest,
                          "retentionSamples": dict(retention_samples),
                          "oldestRetentionSeconds": lag if retention_samples else None})
    alerts = []
    if any(s["counts"].get("workflow_alert:delivery_error", 0) or s["counts"].get("workflow_alert:storage_error", 0) for s in summaries):
        alerts.append("workflow alert delivery failed")
    if any(s["counts"].get("notification_job:error", 0) for s in summaries):
        alerts.append("notification job failed")
    if any(not s["counts"].get("notification_job:complete", 0) for s in summaries):
        alerts.append("notification heartbeat missing")
    if any(not all(s["retentionSamples"].get(name, 0) for name in
                   ("retention_notifications", "retention_support")) for s in summaries):
        alerts.append("retention telemetry missing")
    for workflow in ("operational", "availability"):
        if any(not s["counts"].get(f"workflow_watchdog:{workflow}:fresh", 0) for s in summaries):
            alerts.append(f"{workflow} workflow schedule not confirmed fresh")
    if any(not s["feedbackSamples"] for s in summaries):
        alerts.append("feedback health telemetry missing")
    if all(s["feedbackCapacityMax"] >= 100 or s["counts"].get("feedback_rejection:global_limit", 0)
           for s in summaries):
        alerts.append("sustained feedback capacity exhaustion")
    if all(s["counts"].get("feedback_rejection:storage_error", 0) for s in summaries):
        alerts.append("sustained feedback storage failures")
    if all(s["feedbackBacklogMax"] >= 201 or (s["feedbackOldestSeconds"] or 0) > 86400 for s in summaries):
        alerts.append("sustained feedback cleanup backlog")
    if all(s["cacheSamples"] >= 10 and s["cacheBadFraction"] >= .2 for s in summaries):
        alerts.append("sustained stale or failed cache responses")
    if all(s["queueSamples"] >= 5 and (s["queueP95Ms"] >= 10000 or
           s["counts"].get("upstream_queue:overloaded", 0)) for s in summaries):
        alerts.append("sustained upstream queue degradation")
    if all(s["oldestRetentionSeconds"] is not None and s["oldestRetentionSeconds"] > 86400 for s in summaries):
        alerts.append("sustained retention backlog")
    return alerts, summaries


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-schema", action="store_true", help="Check live event parsing without evaluating thresholds")
    args = parser.parse_args()
    account, token = os.getenv("CLOUDFLARE_ACCOUNT_ID"), os.getenv("CLOUDFLARE_API_TOKEN")
    if not account or not token:
        parser.error("Cloudflare account ID and API token are required")
    end = int(time.time() * 1000) - INGESTION_DELAY_MS
    try:
        windows = [query_window(end - 2 * WINDOW_MS, end - WINDOW_MS, account, token),
                   query_window(end - WINDOW_MS, end, account, token)]
        if args.verify_schema:
            names = sorted({event["event"] for window in windows for event in window})
            print(json.dumps({"recognizedEvents": names}))
            if not names:
                raise ValueError("No operational events were available for schema verification")
            return
        alerts, summaries = evaluate(windows)
        print(json.dumps({"windowMinutes": 30, "ingestionDelayMinutes": 5,
                          "summaries": summaries, "alerts": alerts}, separators=(",", ":")))
        if alerts:
            raise SystemExit(1)
    except ValueError as exc:
        print(str(exc))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
