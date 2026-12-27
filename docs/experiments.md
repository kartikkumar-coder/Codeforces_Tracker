# Reviewing a product experiment

Use the local evaluator for a fixed-window experiment with equal random
assignment and one observation per assigned visitor. Define the primary outcome,
guardrail, time window, minimum sample and practical thresholds before starting.
Record the plan separately from the aggregate results. The tool does not collect
events, assign visitors, contact a service or change the product.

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

The intervals assume independent observations and valid random assignment.
Repeated inspection, multiple experiments or outcomes, self-selection and
missing events can invalidate the interpretation. Stop a harmful experience
immediately when warranted. This tool cannot establish learning gains,
profitability or causality from uncontrolled data. Existing opt-in first-session
measurement does not assign variants and cannot by itself supply these counts.
