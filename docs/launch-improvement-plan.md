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

## Guided practice and commercial safety follow-up

This release keeps a lesson's topic and level when opening and returning from
the solver. Public lessons include an exercise that works without JavaScript.
Problem-list failures offer a retry at the focused section. A failed background
refresh leaves the cached list usable and labels it as potentially stale.
Practice review changes retain the card and keyboard focus when storage fails.

The solver preserves recoverable drafts and custom tests after storage errors.
An uncertain official submission stays locked across editor navigation in the
same tab until its result arrives or the learner confirms they checked
Codeforces. Separate tabs do not share that lock. Competition plans can record
an explicit time and UTC offset, while older date-only plans remain valid.
Fixed offsets need manual updates when an organizer's time zone changes.

New report checkout requires a report-ready synced profile, the displayed price
and mode, and configured public terms and refund-policy URLs. Changes to those
URLs, price or mode require a fresh offer and preview. Use versioned policy URLs
when policy content changes. Existing purchases and signed
webhooks remain available independently. Refunds and disputes also recognize
an existing local purchase when provider metadata has changed.

The anonymous release smoke check now verifies billing mode and support schema.
The live site was verified with billing disabled and no public support address
configured. An operator must supply a monitored public mailbox and reviewed
policy pages before enabling sales. Real demand, payment settlement and profit
remain unverified. No payment activation is part of this release.

### Verification

- Frontend type checking, architecture, build, operations, runner and public
  topic checks passed. The full suite passed 879 tests in 120 files, with
  81.74% statement, 77.45% branch, 79.32% function and 85.37% line coverage.
- Backend tests passed 517 with one skipped. Ruff and mypy passed across
  138 source files. Billing tool tests passed 5 and release smoke tests passed
  4. The local Worker passed 13 isolated parity scenarios.
- Nine controlled browser reviews passed, including desktop, mobile,
  keyboard, reduced motion, failure/retry and blocked external writes.
- Oxlint reported the same 10 pre-existing warnings as the previous release.
  The backend retained the same 134 warnings. The entry grew from 394,832
  to 398,364 bytes. The static closure grew from 548,789 to 552,939 bytes,
  or 166,650 to 168,346 bytes gzipped. No 500 kB chunk warning appeared.
  The Vite plugin timing notice also appeared in the previous release.
- The public-topic checker requires a fresh build. Running it against the
  previous `dist` failed as expected; the check passed after rebuilding.

## Support conversations follow-up

Signed-in users can send private support messages and read replies in the app.
Administrators can filter the queue to conversations awaiting a reply. A reply
creates a generic in-app notification without including message text or sending
email. The public contact and payment activation remain operator controlled.
Closed conversations become eligible for bounded cleanup after 90 days, and
account deletion removes owned conversations and messages. See the
[support operations guide](support-operations.md) for ownership and launch checks.

The implementation uses account-bound requests, revision checks and idempotent
message retries. Detail reads return messages and revision from one database
snapshot. A request interrupted by navigation can still have committed, so users
should check their conversation list before starting another message.

### Verification

- Frontend type checking, architecture, lint, build, operations, runner and public
  topic checks passed. The suite passed 889 tests in 121 files, with 81.87%
  statement, 77.60% branch, 79.41% function and 85.45% line coverage.
- Backend tests passed 525 with one skip. Ruff and mypy passed across 142
  source files. The local Worker passed 13 parity scenarios and the isolated
  support flow, including administrator replies and notification deduplication.
- The support browser fixture passed desktop and mobile with keyboard access,
  reduced motion, delayed account-switch reads, retries and revision conflicts.
  Axe found no violations in eight signed-in support scans.
- The same 10 Oxlint warnings remain from the previous release. Backend warnings
  rose from 134 to 137, all additional instances of the existing HTTPX test-client
  deprecation. The entry changed from 398,364 to 397,548 bytes and the initial
  static closure from 552,939 to 549,092 bytes, or 168,346 to 167,244 bytes
  gzipped. No chunk exceeded the 500 kB warning threshold. The Vite callback
  timing notice remains present.

## Practice continuation and solver feedback

After completing a daily plan, learners can continue with an additional problem
at the saved topic and level. The suggestion excludes planned and known solved
problems, favors saved or attempted work, and respects the saved target. It does
not change the checklist or target. Incomplete profile history is disclosed.
Stale problem data and unavailable profile history suppress the suggestion.
Returning from Solve restores the learner's selected topic and level, including
when the problem belongs to a different topic. Local test results summarize
failures and point to the first case to inspect.

### Verification

- Type checking, architecture, lint, build, operations, runner and public topic
  checks passed. The frontend suite passed 906 tests in 121 files with 82.09%
  statement, 78.24% branch, 79.76% function and 85.67% line coverage.
- Ten controlled browser suites passed. The 60 public accessibility scans and
  eight signed-in support scans reported zero violations. Desktop and mobile
  fixtures exercised keyboard access, reduced motion and navigation recovery.
- Oxlint retained the same 10 warnings as the previous release. The entry grew
  from 397,548 to 399,155 bytes. The initial static closure grew from 549,092 to
  550,699 bytes, or 167,244 to 167,735 bytes gzipped. No chunk crossed the 500 kB
  warning threshold. The existing Vite timing notice remains.
- This change has no backend or schema modifications. The preceding release
  passed 525 backend tests with one skipped and 13 isolated Worker parity cases.
