# Local release review

This review covers the commercial learning work on the local feature branch.
No deployment, merge, real account mutation or payment was performed.

## Verified locally

- The production build generates 20 standalone lessons, a topic index and 22
  sitemap URLs.
- The full frontend suite passed 745 tests in 107 files without coverage.
- The isolated native backend suite passed 451 tests with one skip. Worker
  parity requires `CF_WORKER_BASE_URL` and was not run against a deployed Worker.
  Ruff and MyPy passed, with MyPy checking 122 source files.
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
about its `httpx` adapter. It is limited to the test client. The locally resolved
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

The Cloudflare Worker bundle and deployed D1 parity were not run locally.
Native tests used Python 3.12, while CI specifies Python 3.11 and the Worker
uses Python 3.14. Review those checks in the release environment.

The coverage run could not complete because the local drive ran out of space.
The full frontend suite was run without coverage. CI coverage remains to be
verified in an environment with sufficient space.
