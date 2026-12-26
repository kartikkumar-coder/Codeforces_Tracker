# Phase 3 learning paths

## Learner workflow

Set a rating or topic goal and choose a weekly study budget. Practice shows prerequisite steps, a suggested next lesson and a weekly selection of 30 minute study blocks. A topic goal requires foundation mastery of prerequisites and progress through the target topic. A rating goal limits topics and levels to the selected rating. Learners can still select or skip topics.

The optional diagnostic offers up to five short questions, with an estimated duration of 10–15 minutes. Each answer explains the underlying concept. Learners can stop and save partial answers. Results help prioritize relevant topics and never count as Codeforces acceptance or mastery.

## Storage and sync

Goals and diagnostic results are scoped to the account and profile in browser storage. Goals are included in the existing optional training sync. Diagnostic answers remain local. The server accepts legacy snapshots and preserves an existing goal when an older client omits the goal field. An explicit null removes it.

The existing revision checks and conflict controls apply to goal changes. Started daily plans stay stable until rebuilt. Missing problem history and unavailable problems remain visible to the learner.

## Verification

Run the goal model, goal workflow and training sync tests, then the full frontend and backend checks. The backend tests cover legacy clients and SQLite/D1 parity. Build the frontend before running the browser fixture. Check keyboard access, reduced motion, mobile layouts and profile switches with controlled data.

The local verification passed 501 frontend tests across 64 files and 359 backend tests. One backend test was skipped because it requires a deployed Worker URL and writes test accounts. Production verification remains read-only. Ruff, mypy, type checking, architecture checks, the frontend build, the Worker dry run and all 20 C++17 study references passed. The browser fixture passed at 1280×900 and 390×844 with keyboard interaction, reduced motion and no API writes.

The initial full frontend run exposed an intermittent problem URL overwrite. The navigation guard now protects a valid problem URL from a pending render effect. All 37 navigation tests and the full rerun passed.

The base revision and this change both report 11 lint warnings at the same locations. The large-chunk warning also predates this change. The entry chunk changed from 1,243,330 to 1,243,304 bytes and the Solve chunk remained 652,173 bytes. The entry is dominated by Recharts and React DOM, while Solve contains the CodeMirror and Lezer editors. The backend run reported 100 dependency deprecation warnings, including HTTPX and Starlette warnings.
