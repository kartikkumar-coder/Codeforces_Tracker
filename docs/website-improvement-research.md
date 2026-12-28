# CF Tracker improvement research

Research snapshot from 28 December 2026. The scope covers the live public site,
the current repository, competitive alternatives, learning research, technical
operations and the proposed paid offer. This is a decision document. The
recommendations below are not implemented changes or measured business results.

## Executive decision

Position CF Tracker as a guided competitive-programming practice workspace for
learners who know basic programming but struggle to choose, solve and revisit
problems. The strongest candidate advantage is the connection from a clear
next action to explanation, independent practice and later review. The current
site already has lessons, a problem bank, a solver, local labs, checkpoints,
review scheduling, goals and optional sync. Adding more dashboards or a chatbot
before proving that this journey works would increase complexity.

The first investment should be a small learner pilot and a measurable,
accessible first-session flow. In parallel, investigate the loading cost of the
full Practice problemset and reconcile the different prerequisite rules. Next,
improve evidence of independent transfer and the usefulness of feedback. Keep
payments off until the offer, operational readiness and provider eligibility have
been validated. No available evidence establishes demand, retention, learning
gain or profit.

## Evidence and scope

| Evidence | What was checked | Limits |
| --- | --- | --- |
| Repository | Read the root instructions, roadmap, learning, recommendation, review, solver, privacy, billing and deployment code and guides. The checked-out tree matched fetched `origin/main` in content. | Source inspection establishes behavior expressed in code, not what a learner experiences. |
| Live public pages | Opened home, Practice, pricing and the Implementation lesson at 1280×900 and 390×844 with a fresh Chromium context and reduced motion. Seven navigations returned 200 and one mobile Practice navigation timed out at 45 seconds. External requests and non-GET requests were blocked. | One network and browser environment, with request interception. The timeout does not establish a production outage or its cause. No real account was used. |
| Live API | One anonymous GET of `/api/general/problems?view=practice` returned 200 and a cache HIT. It contained 11,643 problems, 1,611,918 decoded bytes and 211,485 gzip bytes. First response was 3.01 s and total read was 5.77 s on this connection. | One request is not a latency distribution. No cold-cache measurement, server CPU measurement or real-user percentile was available. |
| Verification | Public read-only smoke checks passed 13/13. Focused goal, mastery, adaptive, checkpoint and return tests passed 30/30 in five files. A fresh build passed and generated 21 topic pages and 22 sitemap URLs. Local training, solve and public browser suites passed. | These establish tested behavior and availability for the sampled paths. They cannot establish usability or learning effectiveness. |
| External research | Consulted original learning research, official product documentation, standards and provider documentation. Links appear with the relevant recommendations. | Competitor descriptions are based on their public material. No competitor paid accounts, private analytics or customer interviews were accessed. |

No real account writes, payments, outreach or production changes were made.
No search analytics, business records, hosting dashboard, support queue or
participant data were available for this review. Estimates below are proposals
for testing, not observations.

## Audience and alternatives

| Audience | Job to be done | Alternative | Implication |
| --- | --- | --- | --- |
| New competitive programmer | Find a first approachable problem and understand the approach | [CS50 practice](https://cs50.harvard.edu/ap/2025/practice/) maps exercises to concepts. [CSES](https://cses.fi/problemset/) groups tasks by category. | Offer a short entry path with prerequisites and a clear next step. Do not assume a user knows Codeforces tags. |
| Active Codeforces learner | Choose practice after a contest and avoid repeats | [Codeforces](https://codeforces.com/problemset/) already supplies the problemset; [its API](https://codeforces.com/apiHelp/methods) exposes profile and submission data. | Differentiate through explanations, evidence quality and the return loop. A second generic problem list has limited differentiation. |
| Structured self-learner | Follow an ordered curriculum and know when to read an editorial | [USACO Guide](https://usaco.guide/general/practicing) provides practice advice and [its modules](https://usaco.guide/) organize topics. | Make prerequisite choices and independent practice visible. USACO advice is practitioner guidance, not causal evidence of demand. |
| Reference reader | Look up an algorithm and its complexity | [CP-Algorithms](https://cp-algorithms.com/) offers an algorithm reference. [CodeChef](https://www.codechef.com/aboutus/) describes courses, practice and competitions. | Link original explanations to an actionable next task. Verify whether this saves learners time compared with existing resources. |
| Interview candidate | Work through a bounded preparation list | [LeetCode Top Interview 150](https://leetcode.com/studyplan/top-interview-150/) presents a curated plan. | Avoid claiming interview readiness from Codeforces performance alone. Test an interview track only if users request it. |
| Returning learner | Resume without rebuilding a plan | Saved lists, editorials and personal notes are substitutes. | Make the saved next step and due review easy to find, with a fallback when history is unavailable. |

These alternatives establish feature overlap and possible positioning. They do
not establish market size or willingness to pay. Begin with the Codeforces
learner segment and test the other segments separately.

## Findings and proposed work

Priorities reflect likely learner impact, evidence strength and dependencies.
P0 gates a credible launch or research decision, P1 is a high-value product
experiment, and P2 follows evidence. The owners are proposed roles.

### P0 — Establish a trustworthy learner baseline

**Evidence** — The current first-session metric counts an opted-in checklist as
complete when tasks are manually marked or automatically completed within four
hours. It excludes nonparticipants and does not measure learning. The existing
study can compare guidance variants, but participation, missing events and
withdrawal can bias the result. See [measurement](first-session-measurement.md)
and [experiments](experiments.md).

**Proposal** — Conduct a consented pilot with 8–12 people across beginner,
returning and experienced learners. Include mobile and keyboard users and
invite participants who use assistive technology. Give them an uncoached
first-session task, then a delayed fresh problem and a brief explanation prompt.
Ask what they would use instead. Record task success, time, assistance and
barriers with participant codes. Make recording optional and set a deletion
date. The [pilot guide](pilot-study.md) provides a starting protocol.

**Decision rule** — Treat any inability to find or complete the first task as a
blocker. Re-test fixes with new participants. Report counts and denominators
by segment, with qualitative observations. This convenience sample is for
discovery and cannot establish population effects. Product owner and researcher
can start before building more instrumentation.

### P0 — Validate rights, privacy and operational ownership

**Evidence** — The project uses Codeforces data, public statement fallbacks and
third-party browser runtimes. The [statement reader](../src/features/solve/model/statementReader.ts)
can contact a public archive and then a reader proxy. The [sandbox](runner-isolation.md)
uses external runtime CDNs. The [privacy page](data-privacy.md) documents
different local, synced and external data flows. The public support mailbox
was unconfigured at the live check and billing was disabled.

**Proposal** — Inventory each data flow, third party, content source, purpose,
retention and deletion path. Confirm permission for the actual commercial
use of Codeforces material and third-party runtimes with the relevant owners.
Review the [CheerpJ terms](https://cheerpj.com/docs/licensing) against the
actual business structure. Assign a monitored support owner and escalation
process. Review public disclosures and purchase policies with a qualified
adviser for the intended jurisdiction.

**Acceptance** — Document the rights decision and contact for each dependency,
verify support ownership and deletion/retention procedures, and leave paid
checkout disabled until the launch checklist is signed off. No finding here
establishes a legal violation or confirms eligibility.

### P1 — Resolve prerequisite and evidence inconsistencies

**Evidence** — In [PracticeLearningPath](../src/features/practice/components/PracticeLearningPath.tsx#L273),
the default path marks a topic complete only after all four mastery levels.
[chooseNextTopic](../src/features/practice/model/learning.ts#L192) requires
completed prerequisites. The goal path instead considers a prerequisite ready
after its foundation level in [getGoalLearningPath](../src/features/practice/model/goalLearningPath.ts#L192).
The goal path computes availability, but its next action selects on readiness
without checking availability. A lesson can still be useful without problems,
so availability needs a distinct explanation and fallback.

**Proposal** — Define separate states for prerequisite readiness, topic
proficiency and independent evidence. Use one shared prerequisite policy in
both paths. Show why a topic is next and when its matching problems are
unavailable. Preserve manual topic and target choices. Decide with pilot
learners whether foundation readiness should unlock the next topic.

**Acceptance** — A fixture with foundation-complete Implementation and
incomplete advanced levels produces the same prerequisite decision in both
paths. Test skipped prerequisites, absent problem data, goal changes, sparse
history and manual overrides. Keep lesson-only access when no problem exists.
Measure time to a usable next action and learner-reported confusion.

### P1 — Separate confidence from completion

**Evidence** — [getTopicMastery](../src/features/practice/model/learning.ts#L136)
counts self-reported records and accepted Codeforces submissions into the same
level thresholds, while retaining separate counts. Topic matching can use a
shared tag, so one accepted problem can support several topics. The
[adaptive rule](../src/features/practice/model/adaptiveTraining.ts#L84) uses
fixed sample and acceptance thresholds. The [diagnostic](../src/features/practice/model/goalLearningPath.ts#L34)
has one fixed question per topic and samples up to five. These are useful
heuristics, with no demonstrated calibration to transfer or rating growth.

**Proposal** — Label coverage and evidence separately. Present judged,
self-reported and checkpoint evidence with dates and uncertainty. Treat
recommendations as suggestions with an explanation and an opt-out. Add a
small bank of reviewed, varied diagnostic items and fresh transfer tasks.
Validate their difficulty and topic attribution against expert review and
pilot outcomes before changing thresholds. Do not infer a learner's ability
from missing history.

**Acceptance** — Fixtures distinguish manual marks, accepted problems,
repeated submissions, overlapping tags, missing ratings and partial history.
An unseen problem with a different surface form and a delayed explanation
provide the transfer outcome. Compare its results against the existing
heuristic and report failures by starting experience. No automatic change to
the user's selected target.

### P1 — Improve feedback and independent practice

**Evidence** — The site already has [two checkpoint forms](topic-recall-checkpoints.md),
interactive walkthroughs and [runnable labs](runnable-study-labs.md).
Labs check public examples, and passing does not establish correctness.
The [local runner](runner-isolation.md) is deliberately separate from a
Codeforces verdict. Repeated fixed forms can be memorized.

**Research basis** — In an original experiment, [Karpicke and Blunt](https://pubmed.ncbi.nlm.nih.gov/21252317/)
found retrieval practice improved learning of science texts compared with
concept mapping. [Margulieux and colleagues](https://repository.isls.org/handle/1/104)
studied programming worked examples and subgoal prompts, with results
depending on transfer distance. The [IES practice guide](https://ies.ed.gov/ncee/wwc/PracticeGuide/1)
synthesizes evidence for spaced learning, worked examples and quizzing. None
proves the effectiveness of this particular website or its exact intervals.

**Proposal** — For two high-traffic topics first, create a sequence of
worked example, partially completed solution, independent problem and delayed
transfer problem. Offer optional staged hints from problem interpretation to
invariant to implementation. Include edge-case prompts, complexity checks and
clear next steps after a failed local test. Have a subject reviewer check
examples and explanations. Avoid revealing full solutions before an attempt
unless requested.

**Acceptance** — Each sequence has a reviewed explanation, boundary fixtures,
an accessible nonvisual path and a fresh transfer problem. Track independent
success, time and hint use separately from checklist completion. Compare
against the current flow with consent. If feedback is ambiguous or learners
copy without understanding, revise the examples before expanding.

### P1 — Reduce data waiting and measure performance

**Evidence** — Practice requests the compact problemset, but the live sample
still transferred about 211 KB compressed and decoded 1.61 MB. The compact
projection in [the API route](../backend/routes/general.py#L105) is made
after retrieving the shared full problemset. The client has caching and
30-second request timeouts. A mobile navigation timed out once in this
environment. [Codeforces](https://codeforces.com/apiHelp) documents a maximum
of one API request per two seconds, and the app has a global pacer.

**Proposal** — Measure loading stages separately in a controlled environment
and, with consent and appropriate privacy controls, in the field. Capture LCP,
INP and CLS by page and device, plus time to first usable recommendation,
request size, parse time, cache status and failure rate. The
[Core Web Vitals guidance](https://web.dev/articles/vitals) gives good
thresholds of LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1 at the 75th percentile.
They do not replace task-level timing.

Prototype a versioned, cached topic/level index with cursor pagination and a
small first page. Keep the full-bank browse path available and retain the
existing stale-data indicator. Compare against the current full response on
low-end mobile, slow networks, cache hit/miss and large submission histories.
Keep the shared upstream pacer and prevent a thundering herd on refresh.

**Acceptance** — Set a baseline first. Proposed experiment targets are a
50% smaller first recommendation payload and a 30% faster usable first
recommendation, with identical eligibility and ranking on fixtures. Test
pagination, duplicate suppression, target changes, stale fallback, retry and
profile switching. Reject the change if recommendation coverage or correctness
regresses. The percentages are engineering targets, not measured gains.

### P1 — Simplify the first session and return journey

**Evidence** — The live home offers a first lesson and free Practice, and
Practice shows a next action. The same workspace contains many secondary
tools, including the collapsed Goals, insights and tools section in
[PracticeLearningPath](../src/features/practice/components/PracticeLearningPath.tsx#L605).
The live pricing page explains the free path and links to a fictional report.
The browser review found no horizontal overflow in the tested viewports.

**Proposal** — Test a first-session view with one primary next action, an
estimated time, a reason for the recommendation and a visible lesson-only
fallback. Defer optional measurement, advanced settings and secondary tools
until relevant. Preserve profile lookup, the existing target and navigation
history. For returning learners show the saved step and due review first.
Use progressive disclosure and descriptive labels.

**Acceptance** — In a moderated test, record whether a newcomer can identify
the next action without help, start a lesson and find the next step after
returning from Solve. Test keyboard focus, zoom, screen readers, small screens
and reduced motion. Use [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and
[W3C evaluation guidance](https://www.w3.org/WAI/test-evaluate/). Automated
axe checks cannot establish conformance or meaningful screen-reader usability.

### P1 — Prove the paid offer before enabling sales

**Evidence** — The proposed one-time account unlock provides downloadable
reports with priorities and a four-week plan derived from synced records.
It covers future synced profiles on the account. The free workspace already
provides recommendations and planning. The [sample report](../public/examples/practice-report-sample.html)
and [commercial guide](commercial-validation.md) make the offer inspectable.
Live billing is disabled and public support is unconfigured. No purchases or
profit were observed.

**Proposal** — Interview learners about recent planning problems, current
alternatives and what they have already paid for. Show the fictional report
after the free journey. Ask participants to explain how they would use it next
week. Record objections and expressed interest separately from actual purchases.
Compare a one-time report with a genuinely differentiated coach or instructor
workflow only if interviews support it. Avoid paywalling the core learning path.

Before a live offer, verify provider eligibility, policy URLs, refund handling,
tax and support ownership. [Stripe notes invite-only onboarding in India](https://support.stripe.com/questions/stripe-accounts-are-invite-only-in-india);
confirm the owner's actual eligibility. Follow [Stripe sandbox testing](https://docs.stripe.com/testing),
[fulfillment](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page) and
[webhook guidance](https://docs.stripe.com/webhooks) for successful, delayed,
duplicate, refunded and disputed transactions. Keep entitlement server-side.

**Acceptance** — Agree on an offer and price only after evidence of value.
Run a provider sandbox end to end before any authorized live activation.
Reconcile provider receipts, fees, refunds, disputes, infrastructure, support
time and taxes. Stop or revise if contribution is negative or users cannot
identify incremental value. Never promise income or rating increases.

### P2 — Make discovery measurable and useful

**Evidence** — Public topic pages, canonical URLs, sitemap and a JavaScript-free
lesson exist. The Implementation page rendered successfully with the correct
lesson heading in the live check. Indexing, impressions, clicks and conversion
were not inspected. Google describes [JavaScript crawling and rendering](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)
and [people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content).

**Proposal** — Verify canonical URLs and sitemap against the chosen public
origin. With owner authorization, inspect Search Console coverage and
query/page impressions and clicks. Improve a few original lessons for
specific learner questions, with worked examples and relevant internal links.
Publish a new page only when it adds distinct value. Use the
[Search Console guide](https://developers.google.com/search/docs/monitor-debug/search-console-start).

**Acceptance** — Check rendered HTML and links without JavaScript, sitemap
consistency and no accidental indexing of private routes. Compare search
clicks and eligible first-session starts by landing page over the same period.
Do not infer a ranking improvement from a sitemap alone.

### P2 — Strengthen reliability and security without unnecessary infrastructure

**Evidence** — The repository has account isolation, CSRF controls, a global
upstream pacer, isolated execution, support triage, backups and release
checks. The runner allows scripts in an opaque sandbox and uses third-party
CDNs. The deployment runbook describes a free Cloudflare plan, but the actual
account plan and current utilization were not inspected.

**Proposal** — Map threats to [OWASP ASVS](https://asvs.owasp.org/) and review
session changes, password recovery, authorization, CSRF, content sanitization,
third-party script loading, and retention. Review the
[OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
Keep tests in isolated SQLite and D1 environments. Measure API errors, stale
responses, queue delay, CPU and D1 rows read/written without logging code,
tokens, handles or journal text. Cloudflare documents
[Worker limits](https://developers.cloudflare.com/workers/platform/limits/)
and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).
Static-asset and Worker requests have different
[billing behavior](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

**Acceptance** — Exercise expired sessions, account switches, lost responses,
rate limits, runtime failure, offline recovery and restore drills. Verify
alerts and rollback on staging. Check actual quotas and costs before raising
limits or buying infrastructure. A clean automated test suite is not a
penetration test or proof of accessibility.

### P2 — Evaluate AI or community features only after evidence

An AI tutor could offer hints, but it adds privacy, correctness, latency and
cost risks. A peer community adds moderation and safety work. Neither has
validated demand here. First test reviewed static hints and explicit feedback.
If a pilot shows a repeated unmet need, compare a constrained, opt-in tutor
against the static baseline on fresh transfer tasks, hint leakage, cost and
learner trust. Never send private code or journal text to an external model
without informed consent and a reviewed data agreement. Stop if the tool
supplies answers without improving independent work.

## Measurement plan

| Measure | Definition | Interpretation |
| --- | --- | --- |
| First usable session | Eligible consenting visitors who start a full plan divided by eligible consenting visitors offered the flow | Requires a defined exposure event. Existing accepted-start data alone cannot supply this denominator. |
| Checklist completion | Completed eligible starts within four hours divided by accepted eligible starts | Existing metric includes manual marks and misses blocked events. Report counts, withdrawals and loss. |
| Independent transfer | Learners solving a previously unseen, reviewed problem without a revealed hint divided by learners assigned that task | Report assignment, missing outcomes and the test conditions. External judge acceptance may be unavailable. |
| Return | Consenting eligible learners with a meaningful practice action on days 7–14 divided by eligible learners with a full observation window | Define a meaningful action in advance. Browser identifiers do not establish unique people across devices. |
| Commercial contribution | Receipts less refunds, fees, variable support, acquisition, infrastructure and applicable reserves | Reconcile provider records. A reserve is a scenario input, not a tax calculation. |

For a randomized test, predeclare the unit of assignment, eligibility,
primary outcome, guardrails, minimum detectable effect and follow-up window.
Check allocation balance and missing outcomes. Avoid repeated peeking or
interpreting self-selected cohorts as causal. The
[Microsoft experiment guidance](https://learn.microsoft.com/en-us/xbox/playfab/live-service-management/game-configuration/experiments/experimentation-keys)
describes sample-ratio mismatch. As an illustration, a two-sided normal
approximation at 5% significance and 80% power for a change from 20% to 25%
requires roughly 1,093 independent observations per arm. This is not a traffic
forecast. Low traffic favors qualitative work and descriptive reporting.

## Economics illustration

The [local estimator](unit-economics.md) was run with 1,000 monthly visitors,
1% conversion, a $4.99 price, 3% plus $0.30 fees, 10% refunds, six minutes of
support per sale at $10/hour, $10 infrastructure, $0.01 acquisition per
visitor and a 10% reserve on post-refund receipts. It returned 10 expected
sales, $49.90 gross, $4.99 refunds, $4.50 fees, $10 support, $10 acquisition,
$4.49 reserve and $10 infrastructure, leaving $5.92 contribution. The
estimated break-even was 629 visitors under those assumptions.

These figures are fictional and exclude other costs, disputes and currency
conversion. Actual provider fees, support workload, taxes and conversion are
unknown. Model low, central and high cases with measured inputs before making
any investment decision. Contribution is not net profit or a promise of earnings.

## Acquisition experiments

Start with useful public lessons and existing competitive-programming
communities where sharing is permitted. Ask moderators before posting and
disclose the relationship to the site. Avoid unsolicited messages. Compare a
small set of topic-specific landing pages with the general home page using
the same eligible audience and observation window where feasible.

For each channel, record the cost of content and moderation time, visits,
consented first-session starts and completed sessions. Keep search impressions
and clicks separate from on-site outcomes. Record attribution gaps and report
counts alongside rates. A channel with many clicks and few useful sessions
needs investigation before more spending. Stop paid acquisition when estimated
contribution after acquisition is negative. Do not treat a competitive
programming contest prize as revenue earned by the website.

For price discovery, ask potential buyers to compare the fictional report
against their current workflow and explain the value they would receive.
Only after a viable offer and provider approval, consider a small authorized
checkout test with a clear price and refund policy. Stated willingness to pay
is weaker evidence than a completed, reconciled purchase.

## Delivery sequence

| Stage | Work | Exit evidence |
| --- | --- | --- |
| 1 — Discovery and safeguards | Owner reviews rights, support and privacy. Researcher runs the pilot and records baseline tasks. | Documented risks and a ranked list of observed barriers. No payment activation. |
| 2 — First-session experiment | Designer and engineer prototype the focused next action and prerequisite policy. | Accessible task completion in a second pilot, regression fixtures and preserved user settings. |
| 3 — Performance and learning | Engineer measures the full-bank baseline and tests a paged index. Subject reviewer builds two transfer sequences. | Comparable recommendation correctness, task timing, reviewed content and delayed transfer results. |
| 4 — Commercial validation | Owner interviews potential buyers and tests a fictional offer. If justified, arrange provider sandbox and reconciliation. | Evidence of incremental value, cost scenarios and a documented launch decision. |
| 5 — Selective expansion | Review search data and retention evidence. Expand only the changes that meet predeclared criteria. | Observed outcomes, guardrails and a rollback plan. |

These stages are ordered by dependency. Calendar duration depends on recruitment,
traffic and owner decisions. The first useful milestone is evidence from
real learners. No new feature should be assumed successful because its tests pass.

## Engineering handoff

| Work package | Likely change surface | Risks and verification |
| --- | --- | --- |
| Shared prerequisite policy | [Learning model](../src/features/practice/model/learning.ts), [goal path](../src/features/practice/model/goalLearningPath.ts), [Practice view](../src/features/practice/components/PracticeLearningPath.tsx) | Define readiness separately from mastery. Compare default and goal paths on the same fixtures. Test skips, sparse data and manual choices. |
| Transfer evidence | [Mastery model](../src/features/practice/model/mastery.ts), [checkpoint model](../src/features/practice/model/topicCheckpoint.ts), [study labs](../src/features/practice/model/studyLab.ts) | Version any changed evidence schema. Preserve old self-reports and local drafts. Test unseen tasks, repeat exposure and empty histories. Review explanations with a subject specialist. |
| Smaller first recommendation | [API route](../backend/routes/general.py), [client](../src/shared/api/api.ts), [selection](../src/features/practice/model/learning.ts) | Compare ranked results with full-bank fixtures. A server index must preserve curated IDs, tags and target rules. Test cursors, refresh, cold cache and unavailable upstream. |
| Focused first session | [Landing](../src/features/public/PublicLanding.tsx), [Practice home](../src/features/practice/components/PracticeHome.tsx), [return panel](../src/features/practice/components/ReturnPracticePanel.tsx) | Test first visit, returning learner, signed-in and guest flows, failed data loads, focus restoration and small screens. Keep advanced controls reachable. |
| Evidence and launch review | [Measurement](first-session-measurement.md), [experiment guide](experiments.md), [billing guide](billing-reports.md), [support operations](support-operations.md) | Define consent and retention before collection. Review missing events and allocation balance. Test payment lifecycle in a provider sandbox and keep live activation separately authorized. |

For a first-session prototype, use a concrete sequence

1. Open the public Implementation lesson and attempt its reasoning check.
2. Show one matching problem with a short explanation of the choice.
3. Let the learner request a hint, run examples or open the official judge.
4. Ask for the key invariant and one edge case after the attempt.
5. Offer a fresh next problem or a scheduled review, keeping the chosen target.
6. On return, show the saved action and explain any missing or stale data.

This is a proposed interaction sequence. Compare it with the existing flow
using the same tasks and record where participants need help. A successful
local example run is not a Codeforces acceptance.

## Evidence review checklist

- Review the [pilot protocol](pilot-study.md) before recruiting. Include people
  who have not used the site and record who declined or did not finish.
- For a transfer study, agree on equivalent tasks before assignment. Record
  hint exposure and missing outcomes. Use a delayed task after a defined
  interval and keep the scoring rubric independent of the intervention.
- For an experiment, retain the existing [consent and withdrawal controls](experiments.md).
  Choose one primary metric and guardrails for confusion, failure and support
  burden. A small pilot can reveal barriers, but cannot support a precise
  population estimate.
- For performance, run repeated lab measurements on representative devices
  and network conditions. Report distributions and cache state. Compare field
  percentiles only after enough consented observations are available.
- For accessibility, combine automated scans with keyboard, zoom and
  assistive-technology sessions. Review actual task completion against
  [WCAG 2.2 conformance guidance](https://www.w3.org/WAI/WCAG22/Understanding/conformance).
- For commercialization, record the decision to proceed, revise or stop.
  If a sandbox succeeds, that still does not prove customer demand or profit.
