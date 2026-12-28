# Product growth roadmap

## Product direction

CF Tracker helps competitive programmers decide what to learn, practice it and
review their mistakes. The free workspace should deliver a useful session
before sign-in. A paid offer must provide an additional, clearly described
benefit. Neither the product nor this roadmap promises a rating increase,
employment or income.

The current deployment and its costs are documented in the deployment runbook.
Changes on a local branch remain unshipped until the owner chooses a release.
Payment activation requires the owner's business decisions and provider setup.

## Delivery sequence

### Phase 16 — Public entry

Implemented locally. Explain the learning workflow on the home page, retain
profile lookup and guest Practice, and publish a transparent pricing page.
Verify direct links, browser history, keyboard access and small screens.

### Phase 17 — Recall checkpoints

Implemented locally. Add optional topic checks with explanations and a revisit
queue. Keep quiz results separate from judged submissions and manual targets.
Verify each topic, profile isolation and repeat scheduling. Checkpoints currently
remain in the browser. Alternate forms are used for spaced recall.

### Phase 18 — Account protection

Implemented locally. Bound sign-in attempts using shared SQLite and D1 counters.
Give users a retry interval without revealing whether an account exists.
Verify concurrent attempts, successful sign-in and recovery.

### Phase 19 — Optional paid reports

Implemented locally, disabled by default. Offer a one-time account unlock for
downloadable reports derived from opt-in synced Practice records. Explain the
price and data requirements before hosted checkout. Verify account isolation,
signed webhooks, delayed fulfillment, duplicate events, refunds, disputes and
test/live separation. Follow the billing setup guide before any activation.

### Phase 20 — Findable learning resources

Implemented locally. Generate stable, JavaScript-free topic pages with worked
examples, public metadata and a sitemap. Links open the matching Practice topic
while preserving the learner's difficulty target. Search indexing and discovery
have not been measured.

### Phase 21 — First-session completion

Measure completion of the guest learning flow using an explicit, opt-in event
vocabulary. Track completed sessions alongside accepted starts, with a defined
denominator and time window. Review measurement bias before using the result
for product decisions. Implemented locally with explicit consent, bounded retention, withdrawal and a read-only aggregate report. The sample is voluntary and checklist completion can be self-reported.

### Phase 22 — Better evidence

Implemented locally. Add alternate checkpoint variants for spaced retrieval.
Keep self-assessment separate from Codeforces verdicts and verify sparse
histories, legacy records and repeated attempts.

### Phase 23 — Retention and recovery

The optional short return session preserves existing plans and targets.
Weekly in-app Practice reminders are opt-in, respect local time and quiet
hours, and deduplicate retries. Evaluation against actual return rates still
requires a consented study. Review existing notification controls before adding
any new delivery mechanism.

### Phase 24 — Commercial operations

The local scenario estimator, offline billing configuration checker and read-only retained-record aggregate report are available. The aggregate report cannot establish profit or settlement. Before enabling sales, define support ownership, refund policy, tax handling,
privacy disclosures and a reconciliation procedure. Exercise a provider sandbox
end to end. Track gross receipts, refunds, provider fees, infrastructure costs
and support time separately. Review net contribution before changing prices.

### Phase 25 — Product experiments

Run small, reversible experiments against a stated hypothesis. Compare eligible
cohorts over the same time window and report sample sizes. Stop experiments
that reduce learning completion or increase support burden. Keep a record of
decisions and remove unsuccessful variants.

The local [experiment evaluator](experiments.md) reviews predeclared aggregate
counts. Variant assignment and real user experiments remain future work.

### Phase 26 — Interactive explanations

Implemented locally for binary search, prefix sums, two pointers and breadth-first
search. Learners step through bounded examples and check their reasoning. More
topics require their own verified examples.

### Phase 27 — Portable training backups

Implemented locally. Preview and merge a matching profile's backup without
replacing current plans or settings. Sync must be off during a local merge.
Backups contain private journal text and should be stored carefully.

### Phase 28 — Faster editor loading

Implemented locally. Load the selected language on demand and preserve drafts
when loading fails. Compare initial JavaScript against the recorded baseline.

### Phase 29 — Voluntary feedback

Implemented locally. Collect explicitly submitted product feedback with bounded
storage and retention. Operators still need to review feedback and handle
infrastructure logs according to their own policies.

### Phase 30 — Data transparency

Implemented locally. Explain browser storage, optional sync and external services
on a public page. Settings describes the actual profile export and cache controls.
The operator must review public disclosures before launch.

### Phase 31 — Public support and account controls

Implemented locally. Provide public troubleshooting and an optional explicitly
configured support address. Account deletion requires password confirmation and
preserves local browser data. Operators must establish a support and retention
process before accepting payments.

### Phase 32 — Accessible and correct learning

Implemented locally. Keyboard and reduced-motion checks cover key workflows.
Walkthrough cell contrast, curriculum boundaries, reference examples and
diagnostic coverage have focused regressions. The public beginner path links
learners into the matching Practice topic.

### Phase 33 — Reliable local learning

Implemented locally. Target and learning preference changes rebase on the latest
browser copy, with retry on storage failure. Solver runs stop when inputs change.
A lesson-only session remains available when recommendations fail, with an
explicit rebuild after matching problems become available.

### Phase 34 — Product validation

Invite a small, consenting group to try the beginner path and report where they
get stuck. Review opt-in completion alongside qualitative feedback and its
selection bias. Improve the weakest step before expanding acquisition.

### Phase 35 — Commercial launch review

Review the offer with potential buyers and establish support, refund, tax and
privacy responsibilities. Verify checkout, fulfillment and refunds in a
provider sandbox. Review actual costs and reconcile provider records before
considering a live launch. The owner decides whether and when to activate it.

## Design references

The practice flow draws on general learning patterns discussed in
[USACO Guide's practice guidance](https://usaco.guide/general/practicing),
the [CSES problem collection](https://cses.fi/problemset/text/2433) and the
[Codeforces problemset](https://codeforces.com/problemset/). These references
provide context for sequencing and practice. The workspace maintains its own
explanations and links to external problem statements.

## Release criteria

- Run focused tests followed by the repository's full frontend and backend checks.
- Compare lint and bundle warnings with the unchanged base revision.
- Exercise desktop, mobile, keyboard and reduced-motion flows with controlled
  fixtures. Keep real accounts and payment methods out of automated tests.
- Review data retention, account isolation, failure recovery and migration
  compatibility before shipping.
- Treat revenue as an observed business result. Validate demand with actual
  opt-in users before investing in acquisition or paid infrastructure.
