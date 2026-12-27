# Topic recall checkpoints

Practice includes an optional three-question recall checkpoint for each curriculum topic. Open a topic and use **Jump to recall checkpoint** from the mastery panel. Each answer reveals an explanation. A missed answer leads back to the study guide with the specific ideas to review. A full pass suggests applying the idea in a fresh problem.

## Spaced retrieval

Each topic has two fixed forms with different questions. The first check uses form A. An early retry uses the same form for correction and does not advance the review schedule. A full pass schedules a repeat after 24 hours. Starting a due check selects the other form. A full pass on that form schedules the next repeat seven days later. Forms alternate on subsequent due checks. A session keeps its starting form even if the due time passes while it is open, so an early start cannot earn spaced credit. A missed question resets the pass schedule and retains the form for corrective retries.

The **Recall to revisit** panel lists missed checks and due repeats, respecting topics skipped in the learning path. Opening a suggestion is an explicit action and never changes the difficulty automatically. If another tab completes a check while one is in progress, the older result is rejected and the latest saved result is retained.

## Data and migration

Results are stored in browser local storage under the existing profile and topic namespace. The app reads a v1 record when no v2 record exists. Its original schedule is preserved and the old form is treated as A. The next completed check writes v2 to a separate key. The original v1 record remains untouched for older clients. Once a v2 record exists, it takes precedence over later v1 writes from an older tab. Unreadable data is left untouched and reported when opening the checkpoint.

The checks work without a Codeforces connection and remain separate from judged mastery, problem counts, study marks, manual targets and optional account sync. Guest and profile checkpoints are independent and are not imported or synced. When storage is unavailable, a result can still be used in the current tab. Clearing browser data removes these results.

## Limitations

Two forms reduce direct repetition, but learners can still memorize them. The checks are topic-wide and do not certify advanced mastery. Solve fresh problems and explain the approach to verify independent transfer.

## Verification

~~~powershell
npm.cmd run test:run -- src/features/practice/__tests__/topic-checkpoint-evidence.test.ts src/features/practice/__tests__/topic-checkpoint.test.ts src/features/practice/__tests__/topic-checkpoint-workflow.test.tsx src/features/practice/__tests__/checkpoint-review-queue.test.tsx
npm.cmd run typecheck
npm.cmd run check:architecture
npm.cmd run lint
npm.cmd run build
python scripts/review-training-browser.py
~~~
