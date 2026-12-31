# Optional performance diagnostics

Diagnostics are off by default. A visitor can opt in under Settings → Privacy.
Each choice applies to this browser. Turning it off stops future sends. The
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

## Controlled route benchmark

Build the client, then run `python -m scripts.benchmark_route_performance` from
the repository root. The script requires Playwright and Chromium. Set
`CHROME_PATH` or pass `--chrome` to select an installed executable. Use
`--repetitions 3` or more for repeated measurements. The script serves the
build on loopback and supplies synthetic profiles, 100 rating changes,
1,000 submissions, a 3,000-problem catalog and a sample statement. It blocks
unexpected external requests and all non-GET requests. The Python runtime
module is mocked. No account is used or modified.

The desktop condition uses a 1× CPU rate, 1,280-pixel viewport and simulated
20 ms latency with 10 MB/s download throughput. Slow mobile uses a 4× CPU rate,
390-pixel viewport, 150 ms latency and 200 KB/s throughput. Each journey uses
a fresh browser context with reduced motion and no HTTP cache. The local
server gzip-compresses text assets and API responses. Browser routing and
automation introduce overhead, and these settings do not emulate a particular
phone or production network.

Readiness is measured from navigation to the visible task control, including
automation overhead. Each checkpoint observes another 250 ms for paint and
event entries. Resource totals and asset lists are cumulative at that point.
`newAssets` shows additions since the previous checkpoint. The opaque runtime
frame does not expose its resource timings to the parent, so the script counts
mock requests separately. It cannot measure real runtime downloads or execution.
Observed LCP and CLS cover the checkpoint window only. The longest observed
Event Timing duration is an interaction proxy and is omitted when unavailable.
It is not a field INP measurement. Browser support can also limit attribution.

### December 2026 lab results

Three cold trials per route and condition were run before and after reserving
workspace space and keeping saved-profile restoration in the requested view.
The table shows median readiness in milliseconds and observed CLS after the
fix. With three trials the nearest-rank p95 is the slowest trial.

| Route checkpoint | Desktop ms / CLS | Slow mobile ms / CLS |
| --- | --- | --- |
| Search control | 508 / 0.0124 | 2,160 / 0.0014 |
| Practice plan ready | 652 / 0.0138 | 3,461 / 0.0167 |
| Rating chart visible | 1,086 / 0.0490 | 4,209 / 0.0836 |
| Solve statement visible | 602 / 0.0020 | 3,658 / 0.0014 |
| Solve editor visible | 868 / 0.0020 | 3,931 / 0.0014 |
| Mock Python result | 1,319 / 0.0073 | 4,949 / 0.0015 |

Before the fix, chart CLS was 1.0657 on desktop and 0.2872 on slow mobile.
The saved-profile search view and footer movement contributed to the shifts.
Afterward, some shifts remained as content and controls appeared. Short
workspace pages now keep the footer below the viewport, which requires
scrolling to reach it. Timing differences across these small samples do not
establish a speed improvement.

The desktop last-trial static responses totaled about 396 KiB for Search,
514 KiB for the chart journey and 590 KiB for the editor journey. These totals
include shared assets and fonts. The chart and editor chunks appear in the
reported asset lists. The mocked runtime adds a local build asset during the
run and a stubbed external module request. Measure real runtime downloads
separately in an authorized browser session before making runtime size claims.

## Cold and warm HTTP cache comparison

Run `python -m scripts.benchmark_route_performance --cache-comparison` after
building. This compares the same visible tasks with fresh and prepopulated
Chromium HTTP caches. Only hashed static assets are cacheable. API responses and
documents remain uncached. Each warm trial opens the same task once, navigates
to a blank local fixture, then opens it again. Runtime execution is excluded.
The script verifies cache hits, alternates trial order and reports failures.
External HTTPS is blocked and external DNS resolution is disabled.

The December 2026 comparison completed all 48 measured journeys with three
trials per condition and no failed tasks. Values below are median milliseconds
from navigation to the visible task, including automation overhead.

| Task | Desktop cold / warm | Slow mobile cold / warm |
| --- | --- | --- |
| Search | 257 / 85 | 2,322 / 537 |
| Practice plan | 633 / 219 | 3,715 / 1,272 |
| Rating chart | 1,093 / 302 | 4,179 / 1,142 |
| Solve editor | 594 / 937 | 3,945 / 1,427 |

The corresponding p95 values in milliseconds were 339 / 86, 636 / 219,
1,123 / 304 and 596 / 955 on desktop, and 2,488 / 564, 3,763 / 1,273,
4,377 / 1,714 and 4,033 / 1,690 on slow mobile, in the same task order.

Warm static transfers were zero except for a median 12,472 bytes on the
slow-mobile editor journey. A late-loaded asset was not always in the cache
after the prewarm checkpoint. The desktop editor was slower in this small
warm sample. These results do not establish a general speed gain. The JSON
output includes nearest-rank p95 values, cache hits and failure details.
With three trials, p95 is the maximum. Real-device, production cache and
field interaction measurements remain necessary.

## Practice catalog index cache

The public catalog caches filtered, sorted indexes in SQLite or D1. A database
trigger invalidates them whenever the underlying problemset cache changes,
including writes by an older Worker. A build that finishes after a refresh
cannot replace the current generation. Expired source data follows the existing
stale fallback path and is never stored as a fresh index.

The client follows a cursor bound to the filters and projected snapshot version.
The offset and version parameters remain available for older clients. A changed
snapshot returns 409 and the client restarts once. Invalid or mismatched cursors
return 422. The cursor contains public data and is not an authentication token.

Run `python -m scripts.benchmark_practice_index` to compare local SQLite
reads, index construction and page serialization on synthetic data. In one
seven-trial run with 11,643 problems, median time was 68.83 ms uncached and
18.01 ms cached, with identical 240,532-byte pages. This excludes network,
browser rendering and D1 latency. The cache holds at most 64 indexes of up to
1,000,000 serialized bytes each. Larger indexes are built without storage.
Public filter churn can evict useful entries and cause additional writes.
The existing browser task benchmark remains the measure for first usable
recommendation time. No field speed improvement is established by this test.

Small cached pages can be read directly through SQLite JSON functions. Pages
of 500 or more retain the full-index read path. The threshold reflects local
synthetic measurements with 11,643 problems. Nine alternating trials gave
median full-index / SQL-page times of 11.28 / 10.70 ms at 100 rows, 12.17 /
12.44 ms at 250, 13.02 / 12.92 ms at 500, and 13.48 / 15.40 ms at 1,000.
Seven trials at 3,000 rows gave 17.50 / 22.87 ms. A separate 15-trial
25-row sample gave 10.35 / 9.41 ms. These timings include local page
serialization and do not measure Worker CPU, D1 query cost or network time.
The SQL path scans the JSON array in D1, so its database work can increase.
Resource-limit outcomes alone do not identify this route as their cause.
Use `python -m scripts.benchmark_practice_index --size 11643 --page-size 100 --repetitions 9`
to compare the available strategies on the current implementation.

Compared with main 235e781 using the same toolchain, lint reported 10
warnings in both revisions. The build plugin timing notice also appeared in
both. The initial static closure grew from 559,328 to 559,371 bytes
(170,450 to 170,473 gzip bytes). Neither build reported a 500,000-byte chunk.

The full backend suite reported 143 warnings on main and 145 with the
index changes. The two additional warnings came from new HTTPX test-client
requests and used the existing deprecation message.


## Level-scoped Practice catalog

The Practice client requests the selected topic and mastery rating interval.
The same inclusive bounds drive local filtering and the API request. Advanced
levels have no upper bound. A saved plan can request its own topic and level
for continuation. Review follow-ups request the complete selected topic
separately when review cards exist. The full bank remains available on demand for contest setup and goal
availability, and as a fallback. These extra requests can offset the initial savings for
learners who use reviews or open tools. Tool components load on opening the
tools section, including when following a direct link.

Run `python -m scripts.benchmark_practice_browser --modes paged` after
building. Use `--dist` to compare an unchanged build with the current one.
The December 2026 comparison used 11,643 synthetic problems, three trials
per condition, a warm-up, and separate runs of main 13a7475 and the updated
build. Each journey produced the same recommendation. First-response gzip
fell from 14,853 to 1,551 bytes and decoded bytes from 258,750 to 23,435.
Both used one catalog request in this fixture.

| Condition | Main ready, ms | Updated ready, ms |
| --- | ---: | ---: |
| Desktop cold | 1,492 | 1,466 |
| Desktop warm | 1,941 | 1,896 |
| Slow mobile cold | 3,743 | 3,884 |
| Slow mobile warm | 4,007 | 3,022 |

Ready includes scripted interactions through the visible solving link.
Network delay is simulated from gzip size, RTT and a cache delay. Mobile uses
4x CPU throttling. Runs were separate and timings include automation overhead.
The best observed gain was about 24.6%, below the proposed 30% target.
The cold mobile median regressed about 3.8%. Field performance and larger
samples remain unverified.


## Optional Practice readiness measurement

The separate Settings control is off by default and does not change the
existing page-vitals preference. On a new Practice workspace mount, an opted-in
browser measures elapsed time until a new full plan can start or the first
settled result has no available plan. Saved plans are excluded. A profile switch
can start a new mount. The first outcome is recorded at most once per mount.
Withdrawal before the outcome prevents the send. Durations over 60 seconds
are omitted, and background tabs can inflate elapsed time.

The request contains only the Practice route, broad viewport category,
separate consent, and one duration with its outcome. It omits credentials,
URLs, topic, handle, target and code. The existing daily cap and 30-day
histogram retention also apply. The read-only report shows p75 bucket upper
bounds and sample counts for each outcome when the minimum count is met.
Use comparable cohorts and windows. These counts do not identify unique
people or establish a causal improvement. Failed delivery, opt-in selection,
timeouts and excluded saved plans can bias the results. Catalog size, parse
cost and cache behavior remain measured by the controlled lab benchmarks.


## Optional Practice catalog diagnostics

A separate, default-off Settings control measures completed first-page catalog
requests. It records decoded UTF-8 response size, time spent in the JSON
transform, and elapsed request time including retries and parsing. It records
one cache outcome or failure. Client and shared in-flight cache results have no
network timing. Server hits and misses reflect the server cache header, which
can describe either a derived index or upstream cache. Stale and unknown
responses are reported separately. Cancelled requests and withdrawn consent
are excluded.

Only bounded values, the outcome and a broad screen-size category are sent.
No topic, URL, profile or account identifier is included. Size is decoded size,
not compressed wire transfer. Large values and timings beyond the bounds are
omitted. Instrumentation adds encoding and timing overhead for consenting
browsers. The daily cap and retention are shared with other diagnostics.

Run `python -m scripts.report_performance --database PATH_TO_SNAPSHOT --catalog-outcomes`
to show outcome counts and failure rates alongside p75 bucket bounds.
Use `--start YYYY-MM-DD --end YYYY-MM-DD` for an inclusive start and
exclusive end in UTC.
The denominator is observed completed first-page requests, including client
and shared results. It excludes cancellations, missing deliveries and
nonparticipants. Counts do not represent unique people. Compare like windows
and device categories. Use lab network captures for compressed transfer size.

## Dense Practice histories

Practice shares a topic index between mastery, progress and acceptance dates.
The index keeps submission order and applies the same curated and tag exclusion
rules as the individual calculations. Regression fixtures compare the results
against full-history scans for all topics and multiple targets.

Run `node scripts/benchmark-topic-evidence.mjs` for an isolated calculation
benchmark. On this workstation, seven alternating trials with 10,000 synthetic
submissions and 20 topics gave median times of 62.4 ms for repeated mastery and
date scans and 18.7 ms with indexing, including index construction. Outputs
matched. This measures calculation time only.

The browser benchmark with 10,000 synthetic submissions used two trials per
condition and mode. All recommendations matched and all trials passed. Cold
desktop readiness was 1,446 ms unpaged and 1,464 ms paged. Cold slow mobile was
4,036 ms and 4,131 ms. Warm desktop was 1,827 ms and 2,054 ms, and warm slow
mobile was 3,794 ms and 3,715 ms. Cold first-response gzip sizes were 14,853
and 1,551 bytes. Warm cache outcomes varied between trials. These small,
simulated samples do not establish a 30% readiness improvement or isolate the
index's effect on navigation time.

### Deferred weekly contest schedule

The weekly dashboard now requests the contest schedule when its contest
section approaches the viewport or the learner activates Load upcoming
contests. Browsers without IntersectionObserver load it immediately. The
existing shared query cache and explicit retry remain in use.

A controlled desktop and mobile comparison used 11,643 synthetic problems.
Before scrolling, the base requested the contest schedule once at each width
and the updated build made zero requests. After scrolling to Contest plans,
both builds had made one request at each width. This verifies request deferral
and access to the schedule. It does not establish a 30% readiness gain or
measure production latency.

### Ten-trial route comparison, 30 December 2026

The built client completed 160 of 160 controlled journeys with ten trials per
route, device and cache condition. The benchmark alternates cold and warm
trials. Desktop used a 1280-pixel viewport, 20 ms simulated latency and
10 MB/s throughput. Slow mobile used 390 pixels, 4× CPU throttling, 150 ms
latency and 200 KB/s throughput. API responses and documents were local
fixtures. The table reports time to the visible task and static transfer
observed through the readiness snapshot plus 250 ms. Assets arriving later
can be absent from that snapshot.

| Device | Route | Cold median / p95 (ms) | Warm median / p95 (ms) | Cold / warm static transfer (bytes) |
| --- | --- | --- | --- | --- |
| desktop | search | 504.4 / 650.2 | 137.3 / 214.3 | 411679 / 0 |
| desktop | practice | 795.6 / 916.4 | 638.4 / 1029.9 | 563842 / 0 |
| desktop | profile | 1327.5 / 1541 | 474.1 / 665 | 537137 / 0 |
| desktop | solve | 782.8 / 907.5 | 702.4 / 1012.6 | 617667 / 0 |
| slow-mobile | search | 2228.8 / 2268.3 | 485.7 / 513.8 | 216507 / 0 |
| slow-mobile | practice | 3608.6 / 3723.4 | 1608 / 1913.1 | 457894 / 0 |
| slow-mobile | profile | 4413.4 / 5886.7 | 1791.4 / 1845 | 537137 / 0 |
| slow-mobile | solve | 3860.3 / 4054.7 | 1152 / 1201 | 425897 / 12472 |

Run `python -m scripts.benchmark_route_performance --cache-comparison --repetitions 10`
after building. Use `--chrome` to select an installed Chromium if needed.
No tasks failed. These synthetic results do not establish production p95,
real-device performance or the proposed 30% first-recommendation improvement.

### Deferred command palette

The command list now loads when its shortcut is used. Opening can be cancelled
while the module loads, and closing restores focus to the original control.
The initial static JavaScript closure changed from 562,271 to 552,581 bytes,
or from 172,260 to 169,719 bytes when individually gzipped. The same build
toolchain was used for both revisions. The first shortcut needs an additional
module request, which may be slow on a weak connection.

Three alternating cold trials per build measured median Practice plan readiness
of 723.8 ms before and 714.5 ms after on desktop, and 3,717.8 ms before and
3,685.7 ms after with 4x CPU throttling and a 150 ms, 200 KB/s network.
These small samples do not establish a speed gain or the 30% target. Home,
pricing and privacy were also checked. The comparison uses synthetic API data
and excludes field conditions. Asset transfer at readiness can omit resources
still loading. Repeat with `python -m scripts.benchmark_entry_views --baseline
PATH_TO_BASELINE_DIST --updated dist` after building both revisions.

### Deferred Practice dashboard and journal

The weekly dashboard and mistake journal now load near the viewport or when
explicitly requested. Direct weekly links and open journal drafts load them
immediately. Each section provides an in-place retry if its module fails.

The Practice entry chunk changed from 182,771 to 159,269 bytes, or 49,538 to
43,692 bytes with Python gzip. The transitive static chunk closure changed
from 811,839 to 788,337 bytes, or 251,027 to 245,188 bytes individually gzipped.
This closure includes shared chunks that may already be cached. The deferred
modules still download when opened. Actual transfer depends on browser caching.

Three controlled trials per condition, after warm-up, produced these median
ready times in milliseconds. The builds were run separately, so differences
can include machine and browser variability.

| Condition | Before | After |
| --- | ---: | ---: |
| Desktop cold | 1,447.9 | 1,332.2 |
| Desktop warm | 1,904.2 | 1,379.0 |
| Slow mobile cold | 3,131.7 | 3,065.6 |
| Slow mobile warm | 3,070.2 | 3,057.0 |

All 24 measured journeys chose the same recommendation. These small synthetic
samples do not establish the proposed 30% improvement or field performance.
The [training browser fixture](../scripts/review-training-browser.py) also checks
deferred loading, failed import retry, draft recovery and direct-link focus.
Use `--secondary-only` for that focused check.
