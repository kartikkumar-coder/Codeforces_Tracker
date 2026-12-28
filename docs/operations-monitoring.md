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

Compare these signals with Worker errors and CPU, D1 rows read and written,
and scheduled invocation failures. Review actual plan quotas and costs.
When upstream traffic is degraded, preserve the global pacer and use stale
responses where available. Follow [deployment recovery](deployment.md) for
rollback and protected database recovery.

Optional browser measurements are described in
[performance diagnostics](performance-diagnostics.md). They cover document
vitals, and cannot measure SPA task completion on their own. Use repeated
controlled runs for time to a usable recommendation, cold and warm cache
behavior, transferred bytes and request failures.
