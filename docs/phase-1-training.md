# Phase 1 Practice training

## Goal

Help a learner start a focused session, understand why a problem was selected, revisit material over time, and record lessons from mistakes. The existing guided curriculum, problem bank, account queue and Codeforces history remain available.

## Learning workflow

1. Choose a topic, mastery level and preferred rating in the guided path. The selected rating remains saved when a level requires a narrower range.
2. Select a 30, 60 or 90 minute session and start today’s plan. It includes a lesson, due reviews and available practice or stretch problems. Time estimates are budgets and the plan may contain fewer tasks when the pool is small.
3. Complete tasks manually or through the existing lesson, practice and acceptance evidence. The checklist stays stable until the learner explicitly rebuilds it. A new plan is offered on the next local calendar day.
4. Rate a review Again, Hard, Good or Easy. Again resets the interval, Hard retains it, Good advances one stage and Easy advances two. Intervals are 24-hour periods of 1, 3, 7, 14, 30, 60 and 90 days.
5. Log a mistake from a problem or the journal, describe a change for next time, and edit, resolve, reopen or delete the entry later.

## Evidence and storage

- Up to 20 distinct, matching Codeforces problems accepted in the last 30 days are seeded into the review queue. Existing schedules and dismissals are respected. Marking a problem practiced or explicitly adding it also creates a review. Self-reported practice remains distinct from Codeforces acceptance.
- Recommendations use the selected topic and level, the effective target, and loaded history or saved items. When history is unavailable, suggestions may include previously solved problems. Loading and retry remain available through the existing profile workflow.
- Plans, review schedules and journal entries are stored in browser local storage under an account and handle scoped key. They do not sync across devices. Guest import is explicit and preserves the profile’s existing decisions. Notes are not sent to Codeforces or the account API.
- Unsaved journal drafts are kept in session storage for the current tab when available. Saving or cancelling removes the draft.
- Cross-tab changes are reconciled before writes and stale review grades and journal edits are guarded. Browser storage has no atomic cross-tab transaction, so simultaneous writes can still conflict. Storage failures are shown and unsaved session changes can be retried without overwriting a newer saved copy.

## Verification

Run the colocated scheduler, planner, workflow and problem-bank tests, followed by the full frontend suite, typecheck, architecture checks, lint and build. The workflow tests use controlled problem and storage fixtures and never write to real accounts. The existing backend and study reference checks remain part of the repository verification guide.

After building, `python scripts/review-training-browser.py` checks the desktop and mobile workflow with Python Playwright and Chromium. Set `CHROME_PATH` or pass `--chrome` to select an executable. `node scripts/report-bundle-chunks.mjs` reports the module groups in chunks over 500 kB using an in-memory build.
