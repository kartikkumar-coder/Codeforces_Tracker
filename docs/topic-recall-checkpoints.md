# Topic recall checkpoints

Practice includes an optional three-question recall checkpoint for each curriculum topic. Open a topic and use **Jump to recall checkpoint** from the mastery panel. The check covers a core idea, an application and a boundary. Each answer reveals an explanation. A missed answer leads back to the study guide with the specific ideas to review. A full pass suggests applying the idea in a fresh problem.

## Revisit suggestions

A full pass schedules a repeat after 24 hours. A pass at or after that time schedules the next check seven days later. Early retries do not advance the schedule. A missed question on a subsequent attempt resets the pass and recommends reviewing the missed ideas. The **Recall to revisit** panel lists missed checks and due repeats, respecting topics skipped in the learning path. Opening a suggestion is an explicit action and never changes the difficulty automatically.

## Data and limitations

Checkpoint results are stored in browser local storage under the existing profile and topic namespace. They work without a Codeforces connection and are separate from judged mastery, problem counts, study marks, manual targets and optional account sync. Guest and profile checkpoints are independent and are not imported or synced. Storage failures are reported and leave unreadable saved data untouched. A result can still be used in the current tab when storage is blocked. Clearing browser data removes these results.

The same three questions appear on repeat. A repeat is a memory prompt and cannot establish independent mastery. Solve fresh problems and explain the approach to verify transfer. The checkpoint is topic-wide and does not certify an advanced level.

## Verification

~~~powershell
npm.cmd run test:run -- src/features/practice/__tests__/topic-checkpoint.test.ts src/features/practice/__tests__/topic-checkpoint-workflow.test.tsx src/features/practice/__tests__/checkpoint-review-queue.test.tsx
npm.cmd run typecheck
npm.cmd run check:architecture
npm.cmd run lint
npm.cmd run build
~~~
