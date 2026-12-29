# Reviewing a product experiment

Use the local evaluator for a fixed-window experiment with equal random
assignment and one observation per assigned visitor. Define the primary outcome,
guardrail, time window, minimum sample and practical thresholds before starting.
Record the plan separately from the aggregate results. The evaluator does not
collect events, assign visitors, contact a service or change the product.

The included example contains fictional counts.

~~~powershell
node scripts/evaluate-experiment.mjs docs/experiments/example-plan.json docs/experiments/example-results.json
node --test scripts/evaluate-experiment.test.mjs
~~~

Results use counts of assigned visitors, visitors completing the primary
outcome and visitors experiencing the guardrail. Each outcome counts a visitor
at most once. Basis points are hundredths of a percentage point. Use only
aggregate counts, without identifiers or free text.

The evaluator waits for the planned window and minimum sample, checks for a
large allocation imbalance, and calculates approximate 95% intervals for the
difference in proportions using Wilson score bounds. A rollout recommendation
requires the lower primary bound to exceed the planned gain and the upper
guardrail bound to stay within the allowed increase. A recommendation requires
human review. A guardrail breach can block rollout. Investigate assignment
problems, missing data and changes to eligibility before interpreting results.

Set `followUpSeconds` in the plan to the time allowed for each assigned
visitor's outcome. The evaluator waits until the assignment window plus this
period has ended. Older generic plans without this field use zero seconds.
The Practice guidance study always requires 14,400 seconds of follow-up,
including for older plans that omit the field.

The intervals assume independent observations and valid random assignment.
Repeated inspection, multiple experiments or outcomes, self-selection and
missing events can invalidate the interpretation. Stop a harmful experience
immediately when warranted. This tool cannot establish learning gains,
profitability or causality from uncontrolled data. The separate opt-in
first-session measurement does not assign variants.

## Practice guidance study

The optional `practice-next-step-v2` study compares the existing Practice
preview with a preview that lists the session steps. Eligible guests must
explicitly consent before random assignment. Starting before assignment
finishes withdraws the pending assignment. A ready preview exposure, full-plan
start, full checklist completion and explicit confusing-guidance report are each
counted once within four hours. Exposure means the ready preview intersects the
viewport in a visible tab, or receives focus or a click. A full start is recorded
when a new plan with a practice or stretch task is saved. Lesson-only sessions do
not count as full starts or completions. Tokens are random,
hashed at rest, and never joined to account or profile data. Requests omit
credentials and referrers. Withdrawal clears recorded outcomes and excludes the
assignment from reporting. A short-lived tombstone prevents late requests from
restoring it. Infrastructure may still process network metadata under its own
logging policies.

The study is disabled by default. Before enabling it, review the disclosure,
support and privacy policies, predeclare a plan and estimate the sample size.
The [v2 example plan](experiments/practice-next-step-v2-plan.example.json) contains
illustrative dates and thresholds only. Set
`PRACTICE_EXPERIMENT_ENABLED=true`, `PRACTICE_EXPERIMENT_START` and
`PRACTICE_EXPERIMENT_END` to the plan's UTC Unix seconds in the intended
server environment. The window must be one hour to 28 days. A stored run locks
the dates to the experiment ID. Changing dates requires a new reviewed ID and
implementation. Turn the flag off to stop processing immediately. Withdrawal
remains available. Keep it enabled through the four-hour follow-up if outcomes
are to be collected.

The service limits new assignments and pending withdrawals to 500 per hour.
Exposure, start, completion and confusion requests have a separate 500-per-hour global budget,
including retries. Existing withdrawals remain available if either budget is
exhausted. A busy or abused endpoint can therefore lose outcome events, which
must be considered when interpreting the results.

After the window and follow-up, a local SQLite operator can produce aggregate
input without exporting tokens. Use a protected output location.

~~~powershell
python scripts/report_practice_experiment.py --database PATH_TO_DATABASE --plan PATH_TO_PLAN
node scripts/evaluate-experiment.mjs PATH_TO_PLAN PATH_TO_AGGREGATES
~~~

The report opens SQLite read-only, checks the stored dates, suppresses arms
below ten and refuses potentially pruned cohorts. D1 operators can use the
read-only [v2 aggregate query](../scripts/aggregate-practice-experiment-v2.sql) with
`:starts_at`, `:ends_at` and `:as_of` bound to UTC Unix seconds. Clients without
named bindings require replacing these placeholders with validated integer
values. Use the returned arm counts with the plan's timestamps in the evaluator's
results format. An empty result means the report is unavailable or suppressed.
Do not export individual tokens. Data is pruned after 35 days by the scheduled job.

The v2 report includes assigned, exposed, started and exposed-and-started counts.
It reports starts per assigned participant and per exposed participant. The
assigned denominator retains random assignment. Exposure is descriptive and can be
missing after a network failure or when the preview never enters view. Comparing
only exposed participants can introduce selection bias. The evaluator still uses
checklist completion as its predeclared primary outcome. The legacy v1 plan and
[v1 query](../scripts/aggregate-practice-experiment.sql) remain available for
older records and are never combined with v2. Existing v1 browser sessions retain
their original protocol for withdrawal and follow-up.

Interpretation has limits. Participation is voluntary, withdrawn records are
excluded, and browser or network failures can lose outcomes. Differential
withdrawal and delivery can bias the comparison. Browser claims do not identify
unique people across devices. The study measures checklist behavior and
reported confusion, with no direct measurement of learning or revenue. Review
allocation balance and qualitative feedback before any rollout.
