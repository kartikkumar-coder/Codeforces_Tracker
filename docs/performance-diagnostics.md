# Optional performance diagnostics

Diagnostics are off by default. A visitor can opt in under Settings → Privacy.
The choice applies to this browser. Turning it off stops future sends. The
application sends no account, handle, URL, query, source code or journal text.
Hosting infrastructure may still retain request metadata under its own policy.
Anonymous aggregates cannot be located or deleted for one person.

The browser uses the Web Vitals library for LCP, INP and CLS when supported.
Measurements are document-level and grouped by the initial route and a broad
viewport category. SPA navigation does not start a new measurement. Standalone
JavaScript-free topic pages are not measured. A missing metric is omitted.
The endpoint accepts a bounded sample after consent, stores histogram counts,
and caps collection at 1,000 samples per UTC day. A local network limiter and
the shared cap reduce abuse. Samples can be biased by consent and delivery
failures. They cannot establish unique visitors or causal improvements.

Histograms are retained for approximately 30 days. The scheduled job deletes
expired rows in bounded batches, so cleanup can lag after an outage. Monitor
the scheduled job and the oldest retained day. No raw URL or identifier is
stored. The application skips request logging for this endpoint.

## Read-only reporting

Use a protected SQLite snapshot with
`python -m scripts.report_performance --database PATH_TO_SNAPSHOT`.
The output suppresses groups below 20 samples by default. The reported p75 is
the upper bound of a bucket, in milliseconds for LCP and INP and unitless for
CLS. It is an estimate, not an exact percentile.

For D1, use an authorized read-only query against the intended database:

~~~sql
SELECT route, device, metric, bucket, SUM(count) AS samples
FROM performance_histograms
GROUP BY route, device, metric, bucket
ORDER BY route, device, metric, bucket;
~~~

The bucket boundaries are in [the service](../backend/services/performance.py).
Compare like routes, devices and observation windows. Use controlled lab runs
for cold/warm route timing and task-level measurements. Field estimates alone
do not establish a performance change.
