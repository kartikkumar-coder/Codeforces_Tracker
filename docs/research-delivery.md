# Research delivery and launch decisions

This register follows the [Practice and product research](website-improvement-research.md)
and the [whole-site review](whole-site-research.md). The research documents remain
the original evidence snapshots. The implementation improves the free product
and supplies tools for validation. Human research and commercial decisions
remain open where evidence or owner approval is required.

| Research area | Delivery and verification | Remaining evidence |
| --- | --- | --- |
| First session and return | Practice exposes a reasoned next action, preserves the selected goal, and offers a lesson when problems are unavailable. Existing saved steps and reviews remain accessible. | Observe uncoached learners and measure task success, assistance and delayed transfer. Follow the [pilot guide](pilot-study.md), which includes a local aggregate report tool. |
| First usable session measurement | The optional v2 study distinguishes assigned, preview-exposed, full-plan started and checklist-completed participants. Legacy cohorts remain separate. | Run a predeclared consented study. Exposure is subject to delivery and visibility bias. |
| Prerequisites and evidence | Both learning paths share prerequisite decisions. Evidence distinguishes self-reports, judged work and checkpoint results. Every topic has three rotating diagnostic items, separate from checkpoint forms, a completion step and an optional delayed coding task with local checks and reflection. | Review item quality with subject specialists and calibrate against delayed unseen tasks. |
| Feedback and solving | Local example results are explained separately from official verdicts. Output comparison, a statement-reader choice and draft export support recovery and independent attempts. | Test whether learners understand feedback and transfer their approach to a fresh problem. |
| Practice data | Versioned, filtered catalog pages use a bounded source-versioned index and opaque cursors, reduce the first response and retain the full-bank fallback. Tests cover version changes, cancellation, stale data and target changes. A controlled browser benchmark compares unpaged and paged responses. | Compare on representative devices and networks. The proposed 30% timing gain was not reached in the controlled benchmark. |
| Portable Solve drafts | A [local draft bundle](solve-draft-transfer.md) transfers one language and custom tests for the matching problem. Import previews changes, preserves existing tests and requires confirmation. | Validate the transfer flow with learners moving devices. Files can contain private source and tests. |
| Weekly activity reflection | The weekly dashboard suggests a reflection from an open journal entry or a clearly labeled judged attempt in loaded activity. Users can review the topic or explicitly start a journal entry. Rest days remain neutral. | Pilot against a count-only view and ask whether it helps learners return. |
| Profile, problems and contests | Metrics identify their denominator and history scope. Rating changes can be unknown. Contest and tag recommendations explain their destination and preserve the learner's target. Search cancels superseded previews. | Observe whether users interpret metrics correctly and can return from Practice. |
| Accounts and privacy | Settings have stable sections and a data inventory. Account indicators and controls distinguish the viewed profile from the signed-in owner. Recovery remains single-use and isolated from the new flows. | Review actual retention, processor rights, contacts and jurisdiction with the owner and qualified advisers. |
| Appearance and notifications | A reversible focus preset, keyboard controls and local-time reminder previews are available. Shared goals show update times and can be revoked. | Manually test assistive technology, zoom, low-powered devices and notification fatigue. |
| Discovery and navigation | Known workspace routes remain directly accessible. Unmatched paths return 404, including malformed Solve links. Standalone lessons, canonical URLs and sitemap remain available. | Connect Search Console with owner authorization and compare impressions, clicks and eligible starts. No ranking gain is established. |
| Reliability and performance | Bounded, input-free upstream and scheduled-job events support monitoring. Optional anonymous Web Vitals are off by default. Catalog and telemetry have isolated storage tests. A [controlled route benchmark](performance-diagnostics.md) measures Search, Practice, chart, editor and mocked runtime journeys and identified a saved-profile layout shift that was reduced. The [security control review](security-control-review.md) maps selected risks to ASVS and records gaps. A synthetic local D1 export and restore matched selected rows after all 21 migrations. | Verify alert recipients and on-call ownership, inspect actual quotas and costs, and verify protected remote recovery with an authorized operator. A scheduled read-only workflow evaluates sustained degradation and missing operational heartbeats. Measure real devices and runtime downloads separately. Notification cleanup is bounded and reports retention lag. Initial service objectives and an aggregate cost-per-learner estimator are documented in the [operations guide](operations-monitoring.md) and [unit economics guide](unit-economics.md). |
| Support and feedback | Public support explains availability, signed-in conversations expose status, and voluntary feedback remains separate. A read-only report counts selected feedback themes without reading message text. | Assign and verify a monitored support owner and response process. Review themes with appropriate privacy controls. |
| Paid reports | The fictional sample, cost scenarios and server-side entitlement flow remain available for validation. New sales stay disabled pending launch gates. | Conduct buyer interviews, confirm content and runtime rights and provider eligibility, test the provider sandbox and reconcile costs. See [commercial validation](commercial-validation.md) and [billing operations](billing-operations.md). |
| AI and community | Static hints and voluntary peer sharing remain the baseline. | Introduce further AI or public community features only after observed need, privacy review and moderation planning. |

## Decision record

Automated tests establish behavior under the tested conditions. They do not
establish learning gain, demand, profitability, accessibility conformance or
legal permission. Record participant counts, missing outcomes, objections and
cost assumptions before deciding whether to expand. Keep the core learning
path free. Use the [measurement definitions](first-session-measurement.md) and
the [experiment guide](experiments.md) for any consented study.

The release workflow applies additive migrations before deploying. Follow the
[deployment runbook](deployment.md) for protected backups and rollback. A
Worker rollback does not undo a database migration.

## Release 136 verification

[PR 136](https://github.com/kartikkumar-coder/Codeforces_Tracker/pull/136) merged
and its [production workflow](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/52936751766)
passed all test, build, lint and deployment jobs. The anonymous release smoke
passed 15 of 15 checks. Desktop and mobile live learner checks each completed
the landing, Practice recommendation, Solve statement and return journey using
GET requests only. No accounts or payments were created.

The backend suite passed 676 tests with one deployed-Worker parity test skipped.
The isolated local Worker passed 13 parity scenarios and the additional dense
catalog check against local D1. Ruff and mypy passed. The Windows test run
required timezone data on the Python path. The frontend lint warnings remain in
unchanged files. See [performance diagnostics](performance-diagnostics.md) for
the cached-page comparison and its limitations.

Read-only platform metrics showed resource-limit outcomes without enough
evidence to attribute them to the catalog route. The optimization has not been
shown to reduce production resource failures or D1 cost. The launch decisions
above still require external evidence and owner review.

## Local verification and warning provenance

The deterministic catalog benchmark used 11,643 synthetic problems. Its
full projection was 1,308,010 decoded bytes and 80,649 gzip bytes. The first
page was 240,532 decoded bytes and 13,843 gzip bytes. All 2,149 eligible IDs
matched across pages. Median local build and parse times were 48.26 ms and
31.37 ms respectively over seven runs. These timings exclude network, browser
rendering, upstream cache behavior and the remaining pages.

The unchanged base and the implementation were built with the same local
toolchain. The initial static closure changed from 550,699 bytes
(167,737 gzip) to 556,285 bytes (169,550 gzip). React DOM was the largest
rendered module group in both. Neither report contained a non-entry chunk at
or above the 500,000-byte reporting threshold. Vite's plugin timing notice
appeared in both builds and describes build work, not page latency.

Oxlint reported ten existing warnings in the base and ten in the updated
tree. Six concern component exports in test setup, keyboard shortcuts and the
async error boundary. Four concern synchronous state updates in the existing
contest practice effects. The changed file shifted their line numbers.
The base backend suite reported 137 warnings and the updated suite 140.
Both used the same Starlette and HTTPX deprecations and pytest configuration
warning. The three extra warnings came from additional test-client requests.

The final local checks passed 942 frontend tests and 536 backend tests, with
one deployed-Worker parity test skipped. Ten controlled browser workflows
passed, including 60 automated accessibility scans. The local Wrangler
runtime applied migrations 0001–0019, served known routes and returned 404 for
unknown routes. An anonymous performance fixture was accepted into isolated
local D1. The C++ checks passed 20 differential references and 60 runnable
fixtures under Ubuntu. These results do not replace production verification
or manual assistive-technology evaluation.

Solver detail requests pass through the Worker to validate the identifier
before forwarding valid requests to static assets. Malformed identifiers
receive a 404 with a link back to Practice. This adds a Worker invocation to
direct solver page loads. Other known pages and assets retain static routing.

### Controlled catalog browser benchmark

The built client was tested with 11,643 synthetic problems and three measured
trials per condition after a warm-up. All 24 measured journeys produced the same
recommendation. The unpaged response was 1,308,143 decoded bytes and 80,748 gzip
bytes. The paged response was 258,750 decoded bytes and 14,853 gzip bytes, an
82% reduction in first-response gzip bytes. A 3,000-item first page avoided a
second request for this fixture. Subsequent pages allow up to 5,000 items.

Median time from navigation through scripted clicks to the recommendation link
was 2,078 ms unpaged and 2,065 ms paged on desktop with a cold simulated cache,
and 1,572 ms and 1,753 ms with a warm cache. On the 4× CPU, 390-pixel,
slow-network simulation the corresponding times were 2,891 ms and 2,955 ms cold,
and 3,117 ms and 2,720 ms warm. The 30% target was not met. The experiment
simulates server and network delays and includes browser automation overhead.
It does not establish field latency or real cache performance. A separate
10,000-submission synthetic run completed all eight journeys with the same
recommendation. It used one trial per condition, so its timings are exploratory.
See `scripts/benchmark_practice_browser.py` to
repeat it with `--history-size 10000`.


### Level-scoped catalog verification

The selected-level catalog and deferred Practice tools preserve the full-bank
fallback and saved-plan continuation. The browser benchmark compared main
13a7475 with the updated build on 11,643 synthetic problems. First-response
gzip fell 89.6% from 14,853 to 1,551 bytes. The strongest median ready-time
gain was 24.6% on warm simulated slow mobile, while cold slow mobile was
about 3.8% slower. The proposed 30% gain remains unproven. See
[performance diagnostics](performance-diagnostics.md) for conditions and
tradeoffs.

The updated frontend passed 982 tests in 141 files, type checking,
architecture checks, lint and build. The training browser fixture passed on
desktop and mobile with keyboard and reduced motion. The accessibility
fixture completed 61 scans with zero reported violations. No API writes were
made. Lint reported the same ten warnings at identical locations on main
13a7475 and the updated tree. Both builds reported plugin timing notices.
The initial static closure changed from 559,371 to 560,067 bytes
(170,475 to 171,093 gzip bytes). Neither bundle report found a non-entry
chunk of at least 500,000 bytes. These are local checks, and manual
assistive-technology and field measurements remain open.


### On-demand problem bank

Opening Practice tools no longer requests the full problem bank. Contest
setup requests it when selected. A saved learning goal requests it when
tools are opened, or when a goal is saved while tools are open. Failures
can be retried in the relevant workflow. The topic catalog remains available
throughout. This reduces unnecessary requests for learners using only
insights, backups or opportunity planning. Contest setup and goal
availability still need the full bank.

The frontend passed 983 tests in 141 files, type checking, architecture,
lint and build. The training and accessibility browser fixtures passed
without API writes.


### Question-focused public lessons

The existing Prefix sums, Binary search and Graph traversal pages now include
an original worked question, a check with a separate answer, a related lesson
and a Practice handoff. The topic index links directly to each walkthrough.
The generated HTML works without JavaScript. These are curriculum-based
examples. Search demand, subject-specialist review and learner outcomes
remain unverified. No new search pages or traffic claims are implied.


### Practice readiness measurement

A separate, default-off consent collects coarse first-plan readiness or
unavailability timing from Practice workspace mount. Saved plans and
durations over 60 seconds are excluded. The existing histogram cap and
retention apply. SQLite and D1 fixture tests cover the new metric and
consent boundary. Field data and a demonstrated 30% speed gain remain open.

The readiness change passed 994 frontend tests in 143 files, type checking,
architecture checks, lint and build. The browser fixture checked independent
consent, keyboard operation, outcome reporting and withdrawal with external
requests blocked. Its scoped automated accessibility scan reported no
violations after the page settled. The backend passed 576 tests with one
deployed-Worker parity test skipped. The base passed 574 tests with the same skip.
Both runs reported the same Starlette and HTTPX deprecations. The extra warning
came from the new HTTPX test-client request. Windows needed the pinned `tzdata`
dependency in the isolated test environment.

An unchanged build of base `0563ba4` and the updated build each reported the
same ten lint warnings and a Vite plugin timing notice. Neither had a
non-entry chunk at or above 500,000 bytes. The initial static closure moved
from 560,067 bytes (171,086 gzip) to 560,199 bytes (171,135 gzip). The added
measurement is optional and does not establish field performance or a 30%
gain.

### Catalog stage diagnostics

A separate opt-in records bounded first-page decoded size, JSON parsing and
request timing, cache outcomes and failures. Cancelled and withdrawn requests
are excluded. A read-only report provides observed failure rates and cache
counts. Field coverage is voluntary and compressed transfer size remains a
lab measurement. Representative field results are still unavailable.


The final catalog diagnostics build passed 1,003 frontend tests in 144 files,
589 backend tests with one deployed-Worker parity check skipped, type and
architecture checks, Ruff and mypy. The browser fixture passed at 1280 and
390 pixels in light and dark themes with reduced motion and keyboard consent.
Its scoped accessibility scans reported no violations.

The ten lint warnings matched the unchanged baseline. The backend emitted
147 warnings versus 146 on the previous revision. The additional warning
was an HTTPX test-client deprecation from the catalog endpoint test. Vite
reported plugin timings on both builds. No non-entry chunk reached the
500,000-byte reporting threshold. The initial static closure grew from
560,067 bytes (171,086 gzip) to 561,798 bytes (172,068 gzip). The diagnostic
observer loads only for opted-in browsers.


### Independent schedule monitoring

Scheduled GitHub workflows record fixed operational heartbeats in a dedicated
D1 table. The Worker cron checks their age and emits bounded operational events.
This replaces a public GitHub API probe that received HTTP 403 from the Worker.
Manual workflow runs do not refresh the markers. Scheduled execution, alert
routing, cron health and sustained production delivery still require verification.
See the [operations guide](operations-monitoring.md).

### Feedback operations

Feedback rejection categories and post-cleanup capacity and backlog gauges are
covered by the operational monitor. Controlled SQLite and D1 fixtures verify
bounded gauges and sampling. Production alert routing, representative traffic
and operator response still require verification. New health events need two
complete monitoring windows plus ingestion delay.
The local backend suite passed 613 tests with one deployed parity check skipped.
Its 148 warnings include one additional HTTPX test-client deprecation from the
new feedback route test, compared with 147 on the previous revision.

### Release and launch evidence, 30 December 2026

The free website is deployed. [Release 85](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/52630453348)
passed all CI and deployment jobs, including 1,006 frontend tests and 613
backend tests with one deployed-parity test skipped. The read-only public
smoke check passed 15 of 15 checks, including password recovery routing.
The controlled training browser fixture also passed the three new transfer
topics and verified target preservation. The local runner was mocked in that
fixture. Specialist review and learner outcomes remain unverified.

[Release 84](https://github.com/kartikkumar-coder/Codeforces_Tracker/pull/84)
added feedback health telemetry. The [manual monitor run](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/52678289337)
observed two healthy feedback windows and no alerts. The [preceding scheduled
run](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/52671321436)
failed because its operational schedule heartbeat was overdue. Scheduled
execution had a multi-hour gap. The cause is unconfirmed. A passing manual
run does not establish reliable scheduling or alert delivery.

The paid offer remains disabled. No customer interviews, provider sandbox
lifecycle, content and runtime rights, jurisdiction review, staffed support,
verified alert routing or reconciled operating costs have been established.
The [commercial validation guide](commercial-validation.md) and [pilot
guide](pilot-study.md) define the remaining owner and participant work.

### Practice evidence clarity

Practice milestones include both judged and self-reported problems. The UI now
labels them as recorded coverage and shows the two counts separately. New local
self-reports retain their recording date. Legacy marks remain undated, and
merging a duplicate preserves a known date. Recall checks show their last
attempt date independently. When a goal's milestones are recorded, a learner
can optionally open a topic for a fresh problem check. Loaded history may be
incomplete, so this does not establish independent mastery or change the
learner's target. The original coverage and prerequisite rules remain in use.

### Transfer practice across the curriculum

All 20 curriculum topics now have a completion step and an original delayed
coding task with examples, additional local checks, hints and reflection.
The new tasks' published cases are checked against independent reference
calculations in tests. The schedule and drafts remain browser-local and the
return queue preserves the selected topic and difficulty. These checks verify
the examples, with pedagogical quality and difficulty still requiring review.

### Local test feedback

Failed local tests now suggest one next experiment based on the observed
output, such as checking formatting, counting printed answers or tracing a
numeric difference. Runtime errors direct learners to standard error and a
small reproducer. These suggestions are heuristics and do not establish the
cause of a failure or an official judge verdict. Learner comprehension still
requires observation.

### Dense Practice evidence processing

Practice now shares an index of matching submissions across mastery, progress
and acceptance dates. Differential tests cover all topics, curated IDs,
exclusions, duplicates and target changes. A 10,000-submission calculation
benchmark measured 62.4 ms for repeated mastery and date scans and 18.7 ms for
the indexed calculation, with identical results. The separate browser run did
not demonstrate the proposed 30% readiness improvement. See
[performance diagnostics](performance-diagnostics.md) for conditions and limits.

### Account data download

Settings now offers a password-confirmed download of account-owned server data.
It excludes credentials, tokens, other people's private data and browser-only
records. Oversized exports fail without a partial download. The
[privacy inventory](data-privacy.md) describes the limits and separate provider
and backup retention. Isolated SQLite and D1 tests cover ownership, session
changes and limits, and UI tests cover account switching during download.

### Commercial rights and schedule incidents

Paid report and calendar exports now give topic-level review guidance without
direct Codeforces problem references. Live checkout requires a separate owner
review attestation. The [commercial guide](commercial-validation.md) records
the remaining rights and provider checks. The attestation does not verify them.

The schedule watchdog records bounded incident transitions in D1 and the admin
view shows detection and recovery times. Delayed observations cannot close or
reopen a newer incident. The admin status uses the Worker-safe clock. History
cannot capture a failed cron or unavailable storage, and it does not deliver
alerts. Independent alert routing and scheduled execution remain unverified.

Local validation passed 1,039 frontend and 628 backend tests with one backend
skip. Ruff, mypy, type checking, architecture and build passed. Support browser
fixtures passed at 1280 and 390 pixels with keyboard and reduced motion, and
eight automated accessibility checks reported no violations. A synthetic local
D1 export and restore matched the workflow history and migration records.
Oxlint retained the same ten warnings in unchanged files. The initial static
closure was 562,007 bytes and 172,141 bytes gzipped. The Vite timing notice also
appeared on the previous revision. These checks do not establish field latency,
manual accessibility conformance or reliable external alert delivery.

### Recent release evidence

[Release 102](https://github.com/kartikkumar-coder/Codeforces_Tracker/pull/102)
defers the weekly contest request until the section is near the viewport or
explicitly requested. Controlled desktop and mobile checks confirmed zero
requests before the section and one after it. [Release
103](https://github.com/kartikkumar-coder/Codeforces_Tracker/pull/103) adds
opt-in operator email for schedule incidents with durable retries. The
recipient was not configured or tested with real email. A [manual read-only
monitor run](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/52770103846)
passed with no alerts. Public release smoke checks passed 15 of 15.

The [ten-trial route comparison](performance-diagnostics.md) completed 160 of
160 controlled journeys without failures. It does not establish field latency
or the 30% first-recommendation target. Commercial, pilot, accessibility and
independent alert-delivery decisions remain open.

### Real browser zoom verification

The [zoom fixture](../scripts/review-zoom-browser.py) checked 20 combinations
of five routes, two themes and two window widths with Chromium tab zoom set
to 200%. It verified the zoom factor and viewport change, no document-level
horizontal overflow, visible keyboard focus, topic selection by keyboard and
sign-in dialog focus restoration. The narrow window exposed 319 CSS pixels
at 200%. All checks passed with reduced motion and local API fixtures.
External requests and writes were blocked.

Run `python scripts/review-zoom-browser.py` after building, with Playwright
and a Chromium executable supporting unpacked extensions. Set `CHROME_PATH`
or pass `--chrome` if necessary. The extension and browser profiles are
temporary. This automated check does not establish screen-reader usability,
zoom behavior in other browsers or WCAG conformance.

### Anonymous production learner journey

The [opt-in live smoke](../scripts/smoke-live-learner.py) verified the deployed
desktop and mobile
landing, Graphs Advanced recommendation, Solve statement and return to the
same topic and level. The public statement for 717E rendered successfully.
Each session made three catalog GETs and one statement GET, with no HTTP
failures or account writes. The signed-out account check returned 401.

Run `python scripts/smoke-live-learner.py --origin https://YOUR-TRACKER-HOST`
with Playwright and Chromium installed. Use `--mobile` for the narrow
viewport or `--chrome` to select an executable. This manual check contacts
the deployed site and may exercise its upstream cache. It blocks non-GET
requests and external origins. Keep it out of frequent automated schedules.
It does not submit code, test authenticated accounts or establish learning gain.

### Published discovery checks

All 21 published topic pages were checked without JavaScript against the live
22-URL sitemap. Their canonical URLs, unique titles and descriptions, headings,
index links and Practice handoffs passed. This is a page-delivery check, with no
Search Console or indexing evidence.

The build now declares the homepage canonical through a `Link` response header
and adds `X-Robots-Tag: noindex` to interactive workspace routes. Crawlers can
read those directives, while the API and password recovery remain disallowed
in `robots.txt`. Standalone lessons retain their HTML canonicals and remain
indexable. Local Worker asset checks covered the home, workspace, Solve,
recovery, topic and pricing responses. Practice is excluded from indexing in
favor of the standalone lessons. Search rankings and traffic remain unverified.

### Optional landing-page grouping

First-session measurement now offers a separate, default-off choice to group
starts by a fixed public page category. It stores no URL or referrer and removes
the category with the session on withdrawal or expiry. The aggregate report
suppresses categories with fewer than ten starts. Compare it with Search Console
clicks over the same closed UTC window only as descriptive context. The groups
include all traffic sources and cannot establish search conversion.

### Beginner discovery walkthroughs

The featured Implementation, Brute force and Sorting lessons now include
original question-led walkthroughs, an optional check and links to the next
topic and the matching Practice level. Local tests check the example results,
including duplicate values and short inputs. The standalone pages remain
usable without JavaScript. Search demand and learning outcomes are unverified.

### Report study stages

The optional report now includes original topic-specific exercises, guided
answers, checks and reasons for the suggested stage across all curriculum
topics. Calendar reminders use the same schedule. Tests cover distinct review
evidence, unresolved entries and privacy. This improves the proposed offer
without establishing buyer demand or authorizing checkout.

### Personalized report preview

The optional offer previews the first suggested week from the same plan used
in the report. It includes the stage, exercise, check and time allocation.
Private notes and problem identifiers are omitted. Changing profiles clears
the preview. Local validation passed 1,056 frontend tests and 653 backend tests
with one backend skip. Desktop and mobile billing fixtures passed with reduced
motion. The preview can change after a sync and does not establish buyer demand.

### Free planning comparison

The pricing page now offers a downloadable four-week manual worksheet alongside
the fictional generated report. It gives learners a free alternative and a
comparison for the pilot. No study results or willingness to pay are established.

### Sample-aware tag study and problem handoffs

The Solving view suggests a related lesson only for a mapped tag with at least
five distinct attempted problems and a solve rate below 50%. These thresholds
are a transparent prompt for review, not a validated measure of ability. The
view shows the counts, explains overlapping tags and lets learners choose any
other lesson without changing their saved difficulty target. All tag results
remain available, including small samples.

Problems now separates ever-solved status from the latest verdict. Table pages
and expanded cards are restored after Solve, and related study choices survive
browser back. Controlled desktop and mobile checks cover the handoffs, small
samples, keyboard use and reduced motion without API writes. The usefulness of
these prompts still needs learner observation.

### Partially completed solutions

The Implementation and Binary search foundation guides now include a missing
update exercise between the worked example and independent practice. Learners
can check an answer, retry, reveal interpretation, invariant and implementation
hints in order, and inspect boundary cases. These checks do not award judged
progress. The examples have automated and controlled keyboard checks. Subject
review and observed transfer remain open.

The solver reflection also offers optional key-invariant and boundary-case
prompts. They enter the existing journal draft only on request. The combined
note is checked against the journal limit without truncating the learner's text.

### Latest production verification

[Release 133](https://github.com/kartikkumar-coder/Codeforces_Tracker/pull/133)
was merged and its [production workflow](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/52914396507)
completed successfully. Frontend tests passed 1,095 across 161 files. Backend
tests passed 672 with one skip. Both builds, lint and type checks, and Worker
deployment passed. The anonymous public smoke passed 15 of 15 checks, including
the password recovery route, unavailable billing and invalid-route 404s. No
account, submission, email or payment was created by the smoke.

The release CI reported 10 Oxlint warnings and zero errors. The warnings are
the previously recorded component-export and ContestPractice effect warnings.
The largest reported chart chunk was 367.70 kB, below the 500 kB warning
threshold. The backend CI reported one Starlette test-client deprecation.
Local full-suite warning counts can differ with the installed dependencies.

The [scheduled operational run](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/52870419817)
at 00:27 UTC on 31 December failed because both observation windows marked
the operational schedule overdue. Its notification and retention samples were
present, and no cache or queue samples were available. The cause of the
schedule gap is unconfirmed. A fresh workflow start alone would not prove
alert delivery or uninterrupted monitoring.

The [preceding release](https://github.com/kartikkumar-coder/Codeforces_Tracker/pull/132)
added offline pilot reporting for transfer duration and hint counts. It retains
missing outcomes in the assigned denominator. This tool does not recruit
participants or establish that the suggested exercises improve learning.

### Decisions still required for launch validation

| Decision | Evidence needed | Current limit |
| --- | --- | --- |
| Learning and first session | Run the [consented pilot](pilot-study.md) with 8–12 participants, then score equivalent delayed fresh tasks and report missing outcomes, assistance and objections. | Automated examples and synthetic comparisons pass. No participant outcomes or independent subject review have been established. |
| Performance and accessibility | Compare representative device and network distributions, including cold and warm starts. Complete manual assistive-technology testing. | The paged catalog reduced first-response bytes in the controlled fixture. The proposed 30% readiness gain was not demonstrated. Automated zoom and accessibility checks cover selected paths only. |
| Rights and privacy | Obtain documented decisions on Codeforces material, runtime licensing, retention, public policies and applicable jurisdiction. | The [rights review](commercial-validation.md#rights-review-30-december-2026) records dependencies. Technical controls and an operator flag cannot grant rights. |
| Commercial launch | Interview potential buyers against the free worksheet, confirm provider eligibility and run the [provider sandbox lifecycle](billing-reports.md). Reconcile receipts, refunds, fees, disputes, tax and support costs before a launch decision. | Live billing remains disabled. Demand, settled revenue and profit have not been verified. |
| Operations | Assign a monitored support owner, verify independent alert delivery and escalation, inspect actual quotas and rehearse protected remote recovery. | Local restore and scheduled read-only checks exist. They cannot prove an operator receives an alert or can restore production. |
| Discovery and expansion | Review authorized Search Console data and consented outcomes. Decide whether an additional tutor or community solves an observed need with appropriate safeguards. | Public page delivery was checked. Search ranking, acquisition and retention remain unverified. Further expansion is conditional on evidence. |
