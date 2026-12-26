# Phase 5 progress insights

The Practice workspace shows rolling 7, 30 and 90 day views. The selected range and suggestion decisions are saved locally for each account and profile. Guests can use the same review tracking and self-reported totals without a Codeforces profile.

## Reading the numbers

- Judged results count distinct programming problems with a final verdict in the window. An accepted submission wins over other verdicts for the same problem. The submission count is the number of distinct final submission IDs. Pending verdicts and future submissions are excluded.
- Topic coverage counts topics with at least one judged problem. A problem can contribute to several topics, so topic counts cannot be added to obtain the overall total. Undated self-reported problems are shown separately as all-time counts.
- Review grades are recorded when a learner grades a card. Completion is the share of known due cycles in the window that have a recorded grade, including currently due cards. Deleted uncompleted cards and earlier unrecorded grades cannot be recovered. Grades in the window and cycles due in the window can differ.
- Tracking begins with the first grade or when explicitly started. Resetting clears tracked events and keeps scheduled cards. History is capped at 1,000 events. Existing older records cannot reconstruct past grades.

## Choosing an adjustment

Suggestions require complete, current judged history. A focus suggestion requires at least three judged problems in a topic with an acceptance rate below 50%. A rating adjustment requires at least five comparable problems within 200 rating points of the current target. The proposed change is 100 points and stays within the current mastery band. The learner can accept, dismiss or restore a dismissed suggestion. Accepting a rating replaces the manual preference and disables adaptive difficulty. Started daily plans remain unchanged until explicitly rebuilt.

Review history is included in the existing opt-in, revision-checked training sync. Older clients that omit it preserve the stored history. Insight decisions and range selection stay browser-local. Journal text is never used to compute insights. The existing sync consent still governs journal uploads.
