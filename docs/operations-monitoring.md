# Operations monitoring

The application emits bounded JSON messages through the
`cf_tracker.operations` logger at INFO level. The surrounding platform log
format may wrap the message. Events contain no handles, ticket IDs, URLs,
request parameters or account text.

| Event | Fields | Interpretation |
| --- | --- | --- |
| `upstream_cache` | `outcome`, `elapsed_ms` | Hit, miss, stale or error. Time includes cache and any upstream work. |
| `upstream_queue` | `outcome`, `elapsed_ms`, `depth` | Complete, error, overloaded or expired. Time estimates queue wait from the ticket lifetime. |
| `notification_job` | `outcome`, `elapsed_ms` | Scheduled job completion or failure. Individual cleanup failures also have separate warning messages. |

In the hosting dashboard, filter the Worker and Durable Object logs by the
event names. Track the stale and error fractions, queue depth and wait
percentiles, and missed or failed scheduled jobs. Start with a baseline
before choosing alert thresholds. Alert on sustained failure or an absent
scheduled run, and route alerts to the assigned operator. Check platform
retention and sampling before interpreting counts. The application does not
provision external alerts or guarantee log delivery.

The [public availability workflow](../.github/workflows/public-availability.yml)
runs the anonymous release smoke checks every six hours and can also be run
manually. Failures appear in GitHub Actions and use the repository's existing
notification settings. It does not measure upstream queue percentiles or
provide an on-call paging service. Confirm alert recipients and delivery in
the hosting dashboard before relying on incident notifications.

When an upstream refusal causes a cached fallback, the API returns
`X-CF-Stale: 1` and `X-CF-Cache-Expired-At` in Unix milliseconds. The latter
is the stored freshness deadline, which can still be in the future after a
forced refresh. Compound responses report the earliest fallback deadline.
Profile views show the oldest reported deadline and offer a retry. Older
submission pages retain separate freshness information until reloaded or
discarded. A retry can remain stale while the upstream service is unavailable.

Compare these signals with Worker errors and CPU, D1 rows read and written,
and scheduled invocation failures. Review actual plan quotas and costs.
When upstream traffic is degraded, preserve the global pacer and use stale
responses where available. Follow [deployment recovery](deployment.md) for
rollback and protected database recovery.

## Local restore exercise

Run `python scripts/review-local-restore.py` with Node and the repository's
Wrangler dependencies installed. The script creates two temporary local D1
databases with a synthetic binding, applies the repository migrations, seeds
fictional records, exports the source and restores into the second database.
It compares selected account, handle, queue, training, metric and migration
rows. All Wrangler operations use `--local`. Temporary files are removed
after the exercise.

This checks the current schema and local export/import path. It does not test
production backup permissions, remote D1 statement limits, complete data
recovery or the operator's ability to restore a protected backup. Use the
[deployment runbook](deployment.md#9-backup-and-restore) for an authorized
remote drill.

Optional browser measurements are described in
[performance diagnostics](performance-diagnostics.md). They cover document
vitals. A separate opt-in measures first Practice plan readiness or
unavailability from workspace mount. Use repeated controlled runs for cold
and warm cache behavior, transferred bytes and request failures.

## Retention and initial service objectives

Notification cleanup removes at most 500 eligible rows per run. Pending mail and
feature announcements are retained. Support cleanup removes at most 25 closed
conversations per run. Watch retention_notifications and retention_support
events for removed counts and oldest_eligible_seconds. A null age means no
eligible row remains. Investigate sustained growth or missing events.

These are proposed operating targets for validation, not promises to users.
Record the UTC observation window, sample count, device and network conditions.
Separate cache hits, misses and stale fallbacks. Report failures separately.

| Journey | Initial target | Measurement |
| --- | --- | --- |
| Profile ready | p95 under 2 s desktop and 6 s slow mobile | Time from navigation to the visible rating chart in the controlled route benchmark. |
| Practice ready | p95 under 2 s desktop and 6 s slow mobile | Time from navigation to an enabled daily-plan action under the same conditions. |
| Support first reply | 95% within 48 hours | Time from conversation creation to the first support-authored message. Report unanswered conversations and their age separately. |

Run python -m scripts.benchmark_route_performance --cache-comparison --repetitions 10 for controlled cold and warm browser-cache runs. This does not measure upstream cache hits, production devices or support response time. Correlate upstream cache events with the test window when available. An authorized operator can calculate support reply durations from a protected SQLite snapshot with python -m scripts.report_support_objectives --database PATH_TO_SNAPSHOT --start 2026-12-01T00:00:00Z --end 2027-01-01T00:00:00Z --as-of 2027-01-03T00:00:00Z. The report opens the snapshot read-only, outputs aggregates, and excludes immature conversations from the 48-hour fraction. Protect the snapshot and use the approved export procedure. Establish alert thresholds after collecting a representative baseline and assigning an owner.

## Scheduled operational alerts

The Operational monitoring GitHub Actions workflow queries Cloudflare Workers
Logs every 30 minutes. It uses the existing account and API-token secrets for
read-only, non-persisted telemetry queries. A failed run is the alert signal.
Configure and verify GitHub Actions notification recipients before relying on
this as an on-call channel. Prefer a separate token with Workers Observability
Read permission when provisioning a dedicated operational credential.

The monitor compares two consecutive 30-minute windows ending five minutes
before execution. It fails for a missing notification-job completion or missing
retention events in either window, or any job error. It also fails for a stale/error cache fraction of at
least 20% with ten or more cache events in each window, queue p95 of at least
10 seconds or overload in both windows with at least five queue events each,
and retention lag over 24 hours in both windows. These thresholds are initial
operating assumptions. Tune them after reviewing representative traffic.

A query failure, unrecognized response or sampled/truncated result fails the
workflow for investigation. Low traffic cannot establish a rate or queue
percentile. Logs can arrive late, and GitHub schedules can be delayed. This
workflow does not guarantee paging or delivery. Verify recipient routing and
hosting quotas separately.

Worker logs are explicitly enabled with invocation logs off and query-string
redaction on. Application messages are reduced to logger names and severity
except for the bounded operational events. Platform metadata and logs from
other runtime components may still contain request context. Review Cloudflare
retention, access, cost and URL handling before relying on production logs.


## Independent schedule watchdog

The Worker cron checks the public GitHub Actions schedule history for the
operational monitoring and public availability workflows every 15 minutes.
It makes two unauthenticated GET requests to fixed GitHub API endpoints.
No account information, credentials or run details are logged. Each check emits
only the workflow name and a fresh, overdue or unavailable outcome.

The initial freshness limits are three hours for operational monitoring and
18 hours for public availability. A scheduled run that started and failed still
proves scheduling liveness. Its job result must be checked in GitHub Actions.
Manual runs do not count. API failures, rate limits and malformed responses
produce unavailable results. The operational monitor requires a fresh check for
each workflow in both 30-minute windows. Allow two complete windows plus the
five-minute ingestion delay after deployment before evaluating the new signal.

The watchdog can reveal missed GitHub schedules in Worker logs even when GitHub
does not run the monitor. It cannot page an operator by itself. Configure and
verify Cloudflare alert routing and review GitHub API rate limits and Worker
usage before relying on it. A failed Worker cron or unavailable log delivery
also prevents this signal. Check scheduled invocation health independently.


Unavailable watchdog events include a bounded reason such as timeout,
HTTP 403, HTTP 429, other HTTP error, fetch error, invalid JSON or invalid
payload. The monitoring summary aggregates those categories. No response
body, exception text or credentials are included.
