# Local release review

## Practice labs and commercial validation review

The local changes add runnable labs and guidance for all 20 curriculum topics,
competition planning, report calendar export, a consented Practice experiment
and offline commercial validation tools. The experiment and paid offer remain
disabled by default. No deployment, merge, payment or outreach was performed.
Real demand, learning gains and profit remain unverified.

The frontend passed 795 tests in 112 files. Type checking, architecture checks,
the production build and 26 Node script tests passed. The unchanged revision and
current tree each produced the same 10 Oxlint warnings. The largest entry chunk
was 391,668 bytes on the unchanged revision and 391,842 bytes in the current
tree. The four-chunk static entry closure was 544,198 and 544,372 bytes
respectively, or 165,330 and 165,417 bytes gzip. Neither build had a chunk above
500 kB. Both builds reported Vite plugin timing information, which varies with
machine load.

An initial native test run initialized the default local database through the
application lifespan. The test harness now sets `DB_PATH` to a newly created
temporary directory before importing the application, and a regression checks
that the default path is outside the checkout. The local database was left
untouched after the timestamp change was detected. No pre-run snapshot was
available to establish whether any earlier session data changed.

The isolated native suite passed 473 tests with one skip for the intentionally
unconfigured deployed-Worker comparison. The unchanged revision passed 458
tests with the same skip. Both runs produced 126 warnings from the same
Starlette and httpx deprecations and pytest configuration option. Ruff passed,
and MyPy checked 128 source files without issues. The separate local Worker
review passed 13 parity scenarios and checked experiment withdrawal, feedback
and disabled billing against local D1.

The browser fixtures passed for walkthroughs, runnable labs, competition
planning, training, first-session consent, billing, public entry and topic
handoff. The accessibility fixture reported zero axe violations in 60 checks.
Desktop and mobile checks exercised keyboard access and reduced motion.
GNU C++17 differential tests passed for 20 references with undefined-behavior
sanitization, all 60 lab fixtures passed, and nine language examples passed.
Browser fixtures used synthetic data and blocked external writes. The lab
runtime fixture was mocked and cannot verify CDN availability.

## Earlier review

This review covers the commercial learning work on the local feature branch.
No deployment, merge, real account mutation or payment was performed.

## Verified locally

- The production build generates 20 standalone lessons, a topic index and 22
  sitemap URLs.
- The full frontend suite passed 745 tests in 107 files with V8 coverage.
  Statements were 79.41%, branches 75.13%, functions 77.08% and lines 82.96%.
- The focused navigation, profile freshness, metrics, rating and Practice
  regressions passed 84 tests. The local motion browser review passed empty,
  single-point and dense histories, keyboard sorting, target restoration and
  reduced motion, with no API writes. At 1024 and 390 px, the dense chart had
  6 and 3 ticks respectively, with no horizontal overflow or clipped ticks.
- The native backend suite passed 458 tests with one skip using isolated stores.
  A separate local Worker review applies all 14 migrations to a fresh local D1
  database and compares 13
  scenarios with SQLite, including training revisions, account isolation and
  rate limiting. It also checks consent withdrawal, feedback validation and
  disabled billing. The two injected upstream-failure scenarios run natively only.
  The local review runner never contacts a deployed Worker.
- The Worker dry run built 603 modules, totaling 11,184.06 KiB uncompressed
  and 2,823.58 KiB gzip, without deploying.
  Ruff and MyPy passed, with MyPy checking 123 source files.
- The Practice profile summary is compact, and the primary session action
  appears before the optional measurement controls. The selected difficulty
  remains visible in the profile summary.
- The public, topic handoff, consent, training, solver, walkthrough and billing
  browser fixtures use synthetic responses. They cover desktop, mobile,
  keyboard navigation and reduced motion. The accessibility fixture runs axe
  across 48 page, theme and viewport combinations.
- The isolated runner was exercised with mocked failures and cancellation and
  with real Python 3, C++17 and Java 17 browser runtimes using synthetic code.
  Local helper tests cover bounded output, split UTF-8, Java compilation and
  runtime errors, and independent Java test cases.
- The GNU C++17 study reference differential checks and the language examples
  were run in Ubuntu on WSL with a compatible compiler.
- The local experiment evaluator and unit economics checks use fictional data.

## Warning provenance

The unchanged base had 11 Oxlint warnings. The current tree has 10, all shared
with the base. One earlier app warning was removed. An intermediate solver
effect warning was eliminated by binding results to the input snapshot and
aborting the external runtime on cleanup. The remaining warnings concern
Fast Refresh exports and synchronous state updates in Contest Practice.

The base build reported a 664 kB solver chunk. The current build has no chunk
over 500 kB. The largest JavaScript chunk is the 392 kB entry, and the static
entry dependency closure is approximately 544 kB uncompressed and 165 kB
gzip. Run `node scripts/report-bundle-chunks.mjs` for the module breakdown.

The native backend test run emits a Starlette test-client deprecation warning
about its `httpx` adapter. A network-blocked run of the unchanged prior revision
also produced 126 warnings, matching the current run. These include the
Starlette and httpx test-client deprecations and the existing pytest warning
about an unrecognized asyncio configuration option. The build also reported
Vite plugin timing information for asset and CSS transforms. These timings vary
with machine load. The locally resolved
runtime dependency audit found no known advisories at review time. The unchanged
npm lock reported 14 vulnerabilities across all dependencies, including one in
the production dependency audit. The updated lock reported zero. Audit results
can change as new advisories are published.

## Remaining launch work

The browser runner downloads third-party toolchains. Review availability,
privacy and licensing, including CheerpJ commercial eligibility, before a
public launch. See [runner isolation](runner-isolation.md).

The checkout fixture does not establish that a live payment, webhook, refund
or settlement works. Verify these in a provider sandbox and establish support,
tax and refund ownership before enabling sales. Use the
[billing guide](billing-reports.md) and [experiment guide](experiments.md).
Real demand, retention and profit require consenting users and reconciled
financial records. No revenue or learning gain has been established here.

Native tests used Python 3.12, while CI specifies Python 3.11 and the Worker
uses Python 3.14. The local workerd run exercises the Worker runtime and local
D1, including a loopback Codeforces fixture. It does not verify a deployed
Worker, production bindings, edge routing or production secrets.

## Repeat the local Worker review

With Node dependencies and the Python test dependencies installed, run
`python scripts/review-worker-local.py` from the repository root. The script
copies source into a new temporary directory, pins the upstream to a loopback
fixture, applies migrations with `--local`, and creates synthetic accounts in
that local database. It checks a random readiness marker before sending any
account requests. The script requires network access to download the locked
Python wheels and any uncached local runtime files. It stops its own server
process and removes its temporary directory after the run. It never deploys.
