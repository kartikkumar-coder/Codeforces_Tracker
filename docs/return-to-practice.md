# Return to practice

Practice offers a short, optional session above the normal daily plan. When the
latest available recorded activity was at least seven local calendar days ago,
the card is called Return to practice. With sparse or unavailable history it
offers a short session without claiming a gap. Recorded activity includes
loaded submissions, a started plan, journal updates and actual review grades.
Scheduled or paused cards alone do not count as activity. The indication uses
available data and can change when more history loads.

The session offers one due review, a lesson and an unfinished problem from the
current plan or preview. Learners can choose the oldest due review or prefer
the current plan topic. This changes the suggestion within the session only.
Paused and future reviews are excluded. If a selected review changes in another
tab, refresh the suggestion before grading. A grade uses the existing review
scheduler and history, and may mark a matching plan task complete. The session
does not rebuild a plan, change the difficulty preference or reschedule a
review merely by opening or closing it.

The short session is a temporary view and closes when the profile changes or
the page reloads. Normal plan, review and storage controls remain available.
Storage failures are reported through the existing training storage controls.
No new server data or account permissions are required.

Run the focused checks from the repository root.

```powershell
npm.cmd run test:run -- src/features/practice/__tests__/return-practice.test.ts src/features/practice/__tests__/return-practice-panel.test.tsx src/features/practice/__tests__/training-workflow.test.tsx --maxWorkers=1 --minWorkers=1
npm.cmd run typecheck
```
