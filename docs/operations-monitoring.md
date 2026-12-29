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
vitals, and cannot measure SPA task completion on their own. Use repeated
controlled runs for time to a usable recommendation, cold and warm cache
behavior, transferred bytes and request failures.
