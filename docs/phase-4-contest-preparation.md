# Phase 4 contest preparation

## Timed practice

Open Practice and select **Set up timed practice**. Search finished Codeforces contests by name or ID, choose a time limit and start the session. The first 12 available programming problems are included in index order. The solver links open in a new tab so the timer remains visible in Practice. Pause, resume or finish from the session panel.

The timer uses stored wall-clock intervals. Closing or reloading the page does not pause it. A running session that reaches its limit finishes at the deadline when the page next opens. Paused time is excluded. A session can be finished early. One session can be active per account and profile in this browser.

## Results and follow-up

Available Codeforces submissions are matched by problem and submission time. Each problem counts once during the active intervals. An acceptance after the session is shown separately. A local self-report is explicitly labeled and never counts as judged acceptance. Use **Refresh submission history** for a tracked profile after submitting. History can be stale, partial or unavailable, so an unobserved acceptance does not prove a problem is unsolved.

For remaining problems, choose a topic and add the problem to the existing review schedule or open a mistake journal draft. The existing optional training sync applies to those review and journal entries. Contest sessions themselves stay in browser storage, including for guests, and are not synced. Finished sessions can be deleted explicitly. The browser keeps up to 30 sessions per account and profile.

## Limits

This is a local practice timer. It does not register a Codeforces virtual contest or submit code. Previously accepted problems may appear in a contest. Submission timestamps have one-second precision, so events within the same second as a start, pause or finish cannot always be ordered exactly. Browser storage can be unavailable or cleared. Unreadable data is left untouched, and the panel offers a retry.

## Verification

The full frontend suite passed 513 tests across 66 files. The backend suite passed 359 tests with one deployed parity test skipped because it requires a Worker URL and writes test accounts. Ruff, mypy, TypeScript, architecture checks, lint, the frontend build, the Worker dry run and all 20 C++17 study references passed. Controlled browser checks passed at 1280×900 and 390×844 with keyboard access, reduced motion, session reload and upsolving handoffs. The fixture made no API writes.

The 11 lint warnings match the Phase 3 locations. The existing large-chunk warning remains. The entry chunk changed from 1,243,304 to 1,243,461 bytes, and the Solve chunk remained 652,173 bytes. Recharts and React DOM dominate the entry, and CodeMirror and Lezer dominate Solve. The backend reported 100 dependency deprecation warnings.
