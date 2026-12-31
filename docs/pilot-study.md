# Learner pilot and commercial review

This is a guide for the owner to run a small, voluntary pilot. No participants
have been recruited and no findings or sales are implied. Keep the free
Practice path available throughout.

## Recruit and consent

Invite learners with different experience levels, including someone using a
phone or keyboard navigation. Explain the purpose, expected time, what will be
recorded, who can see it, and how to withdraw. Participation and feedback are
optional. Use a test profile or guest session. Never ask for passwords, API
keys, private code, payment details or journal entries. Obtain separate consent
before any recording. Agree on a deletion date and store notes securely.

Suggested invitation

> We are testing whether the Practice path helps learners choose and complete
> a useful session. The walkthrough takes about 20 minutes. You can stop at any
> time. We will take anonymized notes about the interface. No purchase or
> account is required.

## Observe a session

1. Ask the learner to open Practice and explain what they would do next without
   coaching. Note the first action, uncertainty and any accessibility barriers.
2. Ask them to choose a topic and difficulty, open the lesson and start a
   checklist. Check that the selected target survives navigation.
3. Ask them to solve or review a recommended problem, then find the next task.
   Record where they get stuck and whether the guidance matches the task.
4. Simulate unavailable recommendations using the local fixture. Ask them to
   find the lesson-only path and the retry or rebuild controls.
5. Ask how they would return tomorrow and how they would keep or remove their
   training data. Let them use their preferred input method.
6. Ask what was useful, what was confusing and what they would change. Avoid
   suggesting answers. Record only the minimum necessary observations.

## Review evidence

Use a participant code, task, observed outcome, barrier and severity in each
note. Separate observed behavior from interpretation. Prioritize blockers to
learning, accessibility or data safety. Retest fixes with controlled fixtures
and, with consent, another learner. Report counts with denominators and describe
the sample. A small convenience sample cannot establish general effectiveness.

| Participant code | Task | Observed outcome | Barrier | Severity | Follow-up |
| --- | --- | --- | --- | --- | --- |
| Example only | Find next task | Needed help | Action unclear | High | Retest label |

For a randomized guidance comparison, follow the separate
[experiment guide](experiments.md). Keep qualitative notes separate from
anonymous experiment events. Do not treat checklist completion as proof of
mastery or rating improvement.

## Review the paid offer

Show the free path and the optional report description before discussing price.
Ask what the report would help the learner do, what they already use, and what
would make the offer worth paying for. Record expressed interest separately
from actual purchases. Avoid collecting payment details during interviews.

Before any live sale, follow the [billing guide](billing-reports.md) in a
provider sandbox and verify fulfillment, cancellation, refund and dispute
handling. Review support ownership, privacy, tax responsibilities and costs
with the owner. Use the [operations guide](billing-operations.md) and
[unit economics](unit-economics.md) to reconcile receipts and expenses.
The owner makes the launch decision after reviewing the evidence.

## Local pilot reporting

The optional report tool reads a UTF-8 JSON Lines file from a protected local
location. Keep it outside the repository and restrict access. Use random
participant codes. Do not include names, handles, email, source code, recordings
or free-text notes. Keep consent records and any separately consented notes
under the agreed retention and withdrawal procedure. Remove withdrawn
participants' observations immediately. Retain a withdrawal count only if
the consent procedure permits it.

Run from the repository root with a predeclared delay:

~~~powershell
python -m scripts.report_learner_pilot --input PATH_TO_PRIVATE_FILE --minimum-delay-hours 24
~~~

Each line describes one invitation to a distinct person. These examples are fictional.

~~~jsonl
{"code":"A1B2","consent":"invited"}
{"code":"C3D4","consent":"declined"}
{"code":"E5F6","consent":"consented","segment":"beginner","tasks":{"find_next":{"outcome":"assisted","seconds":45,"barrier":"navigation","severity":"low"}},"transfer":{"fresh":true,"different_form":true,"reviewed":true,"delay_hours":48,"outcome":"independent","hint_revealed":false,"explanation":"clear"},"offer":{"explains_use":"partly","interest":"unsure"},"return_status":"window_open"}
~~~

Consent values are `invited`, `declined`, `withdrawn` and `consented`.
Only consenting participants may have observations, and they need a segment
of `beginner`, `returning` or `experienced`. Tasks are `find_next`,
`choose_target`, `solve_review`, `recover_unavailable` and
`return_and_data`. Record `independent`, `assisted`, `failed` or
`missing`. An omitted task counts as missing. Barrier and severity must be
provided together. Durations are optional seconds.

A transfer object represents an assignment. Record missing follow-up explicitly.
Qualified independent transfer requires a reviewed, fresh problem with a
different form, no revealed hint and a delay at least as long as the
predeclared threshold. Explanation is reported separately. An offer object
means the fictional report was shown. Interest is not a purchase. Optional
return status uses `returned`, `not_returned`, `missing` or `window_open`
for the days 7-14 window.

The output contains aggregate counts and medians by segment and overall.
The task denominator is all consenting participants, and transfer outcomes
use assigned participants. Small groups can still be identifying. Keep
reports private and suppress small groups before sharing. The tool does not
recruit participants, validate consent, determine causality or establish
commercial demand.

For a predeclared comparison, optionally record `study_group` as `control` or
`guided` for consenting participants. The report includes each group and the
number without a group. Use equivalent fresh tasks, the same delay and the same
scoring rubric in both groups. Record how groups were assigned separately.
The report does not verify random assignment or establish a causal effect.
This local pilot is separate from the anonymous Practice guidance experiment.

An assigned `transfer` may also include `seconds` and `hints_used` from 0 to 3.
Use the same elapsed-time definition for both groups and note whether time away
was included. When both `hint_revealed` and `hints_used` are supplied, they must
agree. The report gives the timed count, median duration and hint-count buckets,
including unknown counts. Missing outcomes remain in the assigned denominator.
Never include source code or written explanations in the input.
