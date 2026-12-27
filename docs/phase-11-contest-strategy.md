# Contest strategy practice

When setting up a local timed contest, choose an optional strategy goal and a checkpoint interval. Checkpoints use active session time, so pauses do not count. Acknowledge the latest checkpoint when returning to a session. The reminder stays inside Practice and does not send notifications.

Use **Track time** on a problem to record an explicit visit. Switching problems closes the previous visit, and pausing or finishing closes the current visit. Resume tracking after resuming the timer. Time continues while the page is closed until the timer expires or is paused. A session keeps up to 200 visits.

After finishing, Strategy review shows the order of first tracked visits, time spent and observed judged acceptance order. A problem with a judged acceptance but no tracked visit is shown separately from tracked visits. Upsolves after the session and self-reports are counted separately. Submission timestamps have one second precision, so ties cannot establish exact order. Incomplete or stale history can omit results.

Sessions remain in browser storage scoped to the account and profile. Older sessions remain readable and retain their results. They have no reconstructed strategy timing. Review and journal actions continue to use the existing training workflow.

Regression tests cover pauses, clock rollback, duplicate submissions, checkpoints, invalid references, legacy sessions and local storage recovery. Test the timer and review controls with keyboard navigation and controlled submission fixtures.
