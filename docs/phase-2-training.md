# Phase 2 Practice training

## Difficulty

Choose Automatic, Adaptive, or a numeric preference under Adjust problem difficulty. A numeric preference remains authoritative until the learner changes it. Switching to Adaptive remembers the previous manual target and offers a restore option. Each mastery level uses the nearest rating in its own range.

Adaptive recommendations use distinct, recent, judged Codeforces problems near the starting target. Accepted results and recent short-interval reviews inform the adjustment. Self-reported practice is shown as context and never counted as Codeforces acceptance. Sparse or stale history keeps the starting target. Adjustments are bounded to 100 or 200 points, and the recommendation explains its evidence and confidence. A started daily plan remains unchanged until explicitly rebuilt.

## Sync

Sync is off by default. Signed-in learners can enable it for the current Codeforces profile. It uploads the training plan, review schedule, journal and difficulty settings. Guest data stays in the browser until explicitly imported into a profile. Learning-topic selections and self-reported practice records remain browser-local.

The server stores one revisioned snapshot per account and normalized handle. Changes use compare-and-swap revisions. When both copies change, the learner chooses which copy to keep. Failed requests preserve local data and can be retried. Switching accounts or profiles cancels outstanding requests and the server rejects mismatched account identifiers. An open journal draft prevents applying a remote replacement until the draft is saved or cancelled.

Disabling sync keeps the server copy and local data. Delete server copy removes the server snapshot and disables sync while retaining local data. A revision tombstone prevents stale writes from silently recreating deleted data. Sync requires a secure browser context for the Web Crypto digest used to compare snapshots.

The SQLite schema is initialized locally and migration 0007 creates the D1 table. The API validates the snapshot and limits its serialized size to 256 KiB. Journal content is never included in sync metadata.

## Verification

- Frontend full suite passed 490 tests across 61 files before the final two sync-panel tests. Type checking, architecture checks, lint and the production build passed.
- Backend passed 341 tests with one deployed-Worker parity test skipped because no Worker URL was supplied. SQLite and simulated D1 contract tests passed. Ruff and mypy passed.
- The built-browser fixture passed at 1280×900 and 390×844 with keyboard navigation, reduced motion, journal recovery and adaptive selection. It made no API writes. All 20 C++17 study references passed differential tests on WSL.
- The Worker dry run passed. No real account writes were used for verification.
- A clean Phase 1 archive produced 10 lint warnings. Phase 2 produced 11, including one new React warning for the legacy target migration effect. The other warnings were unchanged.
- The baseline entry chunk was 1,242,985 bytes and the Phase 2 entry chunk was 1,243,330 bytes. Recharts, React DOM and motion-dom dominate it. The lazy Solve chunk remained 652,173 bytes and is dominated by CodeMirror and its language parsers. Both size warnings predate Phase 2.
- The backend emitted dependency deprecation and pytest configuration warnings. Four warning occurrences came from the new training API tests.
