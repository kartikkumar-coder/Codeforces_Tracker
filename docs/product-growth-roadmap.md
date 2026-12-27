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
remain in the browser and repeat the same questions.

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

Publish stable, accessible topic pages that explain a technique and link to the
existing guided workflow. Provide page titles, descriptions and a sitemap for
public content only. Verify direct navigation, canonical URLs and no exposure
of private profiles. Measure discovery through aggregated, consent-aware data.

### Phase 21 — First-session completion

Measure where visitors leave the guest learning flow using an explicit,
privacy-reviewed event vocabulary. Test a shorter path from topic selection to
the first problem. Track completed sessions alongside starts, with a defined
denominator and time window. Keep tracking optional where required.

### Phase 22 — Better evidence

Expand checkpoint variants and use spaced retrieval to distinguish recognition
from application. Explain uncertainty and keep self-assessment separate from
Codeforces verdicts. Verify sparse histories and repeated attempts.

### Phase 23 — Retention and recovery

Test opt-in reminders and a weekly review against real return and completion
rates. Provide pause, quiet hours and unsubscribe controls. Keep notification
delivery failures visible to the owner.

### Phase 24 — Commercial operations

Before enabling sales, define support ownership, refund policy, tax handling,
privacy disclosures and a reconciliation procedure. Exercise a provider sandbox
end to end. Track gross receipts, refunds, provider fees, infrastructure costs
and support time separately. Review net contribution before changing prices.

### Phase 25 — Product experiments

Run small, reversible experiments against a stated hypothesis. Compare eligible
cohorts over the same time window and report sample sizes. Stop experiments
that reduce learning completion or increase support burden. Keep a record of
decisions and remove unsuccessful variants.

## Release criteria

- Run focused tests followed by the repository's full frontend and backend checks.
- Compare lint and bundle warnings with the unchanged base revision.
- Exercise desktop, mobile, keyboard and reduced-motion flows with controlled
  fixtures. Keep real accounts and payment methods out of automated tests.
- Review data retention, account isolation, failure recovery and migration
  compatibility before shipping.
- Treat revenue as an observed business result. Validate demand with actual
  opt-in users before investing in acquisition or paid infrastructure.
