# Launch improvement plan

## Scope and acceptance

Improve the learner journey, account safety, release reliability and commercial
readiness while preserving existing data and password recovery. Use controlled
fixtures for writes. Ship through a reviewed pull request and verify the deployed
site with read-only requests. Do not activate payments or promise earnings.

## Delivery priorities

1. Make competition plans portable with a private, profile-matched backup,
   preview and additive restore. Keep existing plans on conflicts and recheck
   browser storage before saving.
   Give first-time visitors a direct route to a worked lesson and reasoning
   check, with free Practice available alongside it.
2. Restore keyboard focus after a practiced problem disappears. Announce the
   result and retain a usable focus target on success or failure. Recheck
   synced browser values before committing the recovery journal.
3. Allow deletion after a provably expired checkout attempt while protecting
   active or potentially paid sessions. Exercise SQLite and D1 fixtures.
   Deduplicate uncertain feedback retries without collecting account data.
4. Preserve Worker variables, serialize production releases and run missing
   study checks in CI. Record a recovery bookmark before migrations. Reduce
   the Practice problemset response without changing the shared cache.
5. Run focused and full checks, inspect warnings against the base revision,
   exercise desktop and mobile with keyboard and reduced motion, and review
   the final diff. Merge through CI and verify production using read-only checks.

## Boundaries

Opportunity backups remain local and contain private profile identifiers and
optional self-reported prizes. Browser storage cannot provide transactions
across tabs. Provider activation, verified revenue, user research and support
ownership require operator decisions and real evidence.

## Release candidate verification

- Frontend type checking, architecture checks, build and 807 tests in 114 files
  passed. Coverage was 80.70% statements, 76.24% branches, 78.39% functions and
  84.28% lines.
- Backend checks passed 481 tests with one skip. Ruff and MyPy passed across
  129 source files. The local Python Worker and D1 review passed 13 parity
  scenarios and feedback replay checks.
- Nine isolated browser reviews passed, including desktop, mobile, keyboard,
  reduced motion and blocked external writes. Axe reported no violations in
  60 checks. The WSL compiler passed 20 study references and 60 lab fixtures.
- The unchanged revision and candidate each reported the same 10 Oxlint
  warnings. Backend warnings increased from 126 to 127 because one additional
  test used the existing HTTPX test-client deprecation. The other warning
  categories remained unchanged.
- Neither build had a JavaScript chunk above 500 kB. The entry grew from
  391,842 to 392,382 bytes. Its static dependency closure grew from 544,372
  to 544,927 bytes, or 165,419 to 165,605 bytes gzipped. Build timing notices
  vary by machine.
- Dependency audits reported zero known advisories for the current npm lock
  and the 21 resolved Python dependencies at review time. Advisory data can
  change. The controlled Practice response was 27.87% smaller uncompressed.

Release requires the production workflow to complete and read-only live checks
to pass. The migration adds a receipt table and index. Keep the protected
pre-migration export and recovery bookmark outside the repository.

## Follow-up review

The next release covers direct links from public lessons to matching problems,
local competition deadline downloads and an upcoming-deadline view. It also
checks that recommendations exclude previously practiced problems and selects
each recommendation without sorting the entire problem bank.

The reliability review covers malformed upstream responses, stale cache
promotion, bounded Durable Object result retention and queue overload. Account
changes are tested against delayed sign-outs and account switches. Notification
generation and delivery recheck consent before committing work. Expired
authentication counters receive bounded scheduled cleanup.

New checkout requires a configured public support contact. Existing purchases
and signed webhook processing remain independent of that requirement. Practice
experiment decisions wait for the complete four-hour follow-up period.

Account-bound Practice, notification, friend, saved-handle and appearance requests
reject a changed session. Failed sign-out retains the workspace for retry.
Legacy queue imports retain the browser copy when it changes or cannot be
fully represented. Daily plans retain the effective difficulty alongside the
saved preference. Mobile handle search opens on demand and restores focus.

## Follow-up verification

- Type checking, architecture, build, public topic checks and operations tests
  passed. Frontend tests passed 841 tests in 119 files with 81.16% statement
  coverage. Backend tests passed 516 with one skip. Ruff and mypy passed
  across 138 source files. Billing and release-smoke tools passed 5 and 3 tests.
- Nine controlled browser reviews passed on desktop and mobile. The local
  Python Worker passed 13 parity scenarios against isolated D1. No real
  account writes were used for these checks.
- The unchanged revision and candidate both reported 10 Oxlint warnings.
  The same four file/rule groups remained. Backend warnings rose from 127 to
  134 with additional test-client calls and retained the same deprecation and
  pytest configuration categories.
- The largest JavaScript file grew from 392,382 to 394,832 bytes. The initial
  static closure grew from 544,927 to 548,789 bytes, or 165,608 to 166,650
  bytes gzipped. Neither build crossed the 500 kB chunk warning threshold.
  The Vite plugin timing notice also appeared on the unchanged revision.
  The static page generator no longer starts an unnecessary WebSocket server.
- The public release smoke checks use anonymous GET requests. They verify
  health, the signed-out response, the application shell, a standalone lesson,
  sitemap and robots file. Browser storage has no cross-tab transaction, and
  account writes already in flight may have committed for their original owner.
