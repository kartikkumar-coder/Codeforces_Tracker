# Optional paid Practice reports

The report offer is disabled by default. The free learning workspace remains
available without payment. A one-time purchase unlocks downloadable Markdown
reports for the purchasing account's synced Practice profiles. Reports use
review priorities, self-rated review history and saved goals to build a
four-week study plan. The plan links to public topic lessons and directs learners
to their due reviews by topic when available. It contains no Codeforces problem
links or statements. It explains the ranking and omits journal notes. It does
not predict ratings or earnings.
The same account can download an iCalendar file with four all-day weekly
reminders. The dates start on the current UTC date and can be moved after
import. The file contains suggested study tasks and omits journal text.
Importing a new export can create duplicates in some calendar applications.

Before checkout, select a synced profile and preview the evidence counts and
first suggested week, including its exercise, check, stage and time allocation.
The preview uses the same plan as the report and omits private notes and problem
identifiers. Suggestions can change after a profile sync. A
profile qualifies when it has a topic goal, a due review, a review in the last
28 days, or an unresolved journal entry. Empty snapshots and rating-only goals
do not qualify. Add evidence in Practice and sync again to make a profile
eligible. Existing purchasers can still download reports for any synced profile.
The purchase unlocks reports for the account, including future synced profiles.
Checkout checks the displayed USD amount and test/live mode again and rejects
changed terms or policy URLs. Refresh the offer and preview before explicitly retrying.

## Before activation

The owner must decide whether to sell the offer, set a price and confirm that
the payment provider supports their business and location. Establish customer
support, refund and dispute handling, privacy disclosures, applicable tax
handling and terms before accepting money. The integration currently charges a
fixed USD amount with no automatic tax calculation. Provider fees and taxes
can reduce net receipts. No revenue is guaranteed.

Set `SUPPORT_PUBLIC_EMAIL` to a validated public mailbox that the operator
monitors for payment and account issues. The offer and new checkout stay disabled
when this address is missing or invalid. Existing report access, confirmation
and signed webhooks remain available with valid billing configuration. The
notification sender address is never used as a fallback.

Publish the owner-reviewed terms and refund policy at public HTTPS URLs and
configure both links before enabling checkout. The application validates URL
syntax and presents the links with the offer. It cannot verify policy content,
availability or legal suitability. Use a new URL when publishing materially
changed terms so a stale checkout is rejected.

Use a separate test environment and Stripe test keys first. Configure a
snapshot webhook destination for the following events.

- `checkout.session.completed`
- `checkout.session.expired`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `charge.refunded`
- `charge.dispute.created`
- `charge.dispute.closed`

The endpoint is `https://YOUR-WORKER/api/billing/webhook`. A workers.dev HTTPS
hostname can be used if it is the actual public origin. A custom domain is not
required. The configured origin must match the browser origin exactly.

## Configuration

Set these values through the environment or the approved Worker configuration
process. Never commit keys or paste them into logs.

| Setting | Meaning |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe secret key for the selected environment |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for that environment's snapshot endpoint |
| `BILLING_PUBLIC_URL` | Exact HTTPS origin, without a path |
| `BILLING_AMOUNT_USD_CENTS` | Integer from 100 to 99999 |
| `BILLING_CHECKOUT_ENABLED` | Set to `true` only when ready to accept checkout |
| `BILLING_LIVE_LAUNCH_REVIEWED` | Set to `true` only after the owner completes the live launch review |
| `SUPPORT_PUBLIC_EMAIL` | Public, monitored support mailbox required for new checkout |
| `BILLING_TERMS_URL` | Public HTTPS URL of the owner-reviewed purchase terms |
| `BILLING_REFUND_POLICY_URL` | Public HTTPS URL of the owner-reviewed refund policy |

The first two values are secrets. Keep them out of `wrangler.toml`, source control
and screenshots. Follow the existing release process to set Worker secrets.
Some secret-management commands publish a Worker version, so review their
effects before running them. Changing the checkout flag to false stops new
checkout while preserving access and webhook processing. Keep the matching
configuration available for existing purchases and outstanding webhooks.
Test-mode purchases never unlock live-mode access.

Live checkout also requires `BILLING_LIVE_LAUNCH_REVIEWED=true`. Before setting
it, record the rights decision, provider eligibility, successful sandbox checks,
support ownership, policy review and cost reconciliation. This flag records the
owner's attestation and cannot verify those steps. See the
[commercial validation guide](commercial-validation.md) for the rights review.

For a local environment whose variables are already set, the offline checker
uses the same configuration validation as the application and prints no values.
It makes no network requests and does not inspect Worker secrets.

~~~powershell
python scripts/check-billing-readiness.py
python scripts/check-billing-readiness.py --require test
~~~

The second command exits unsuccessfully unless checkout is enabled with valid
test-mode settings. `--require configured` checks configuration while checkout
may remain disabled. `--require live` checks the enabled live configuration and
valid public support address and both policy links and should only be used in the intended environment. A passing result cannot verify
that credentials belong together, the origin is reachable or webhooks arrive.
Use the sandbox verification below for those checks.

Apply migration `0011_billing_reports.sql` through the normal migration process
before enabling the route in a release. The app initializes the same schema
for local SQLite. The repository's CI deployment workflow applies D1 migrations
before publishing.

## Sandbox verification

1. Set up the test environment with checkout enabled and a test webhook.
2. Sign in to a test account, enable Practice sync and save a profile.
3. Open Pricing, confirm the displayed one-time price and use Stripe test mode.
4. Return to Pricing and download the report after confirmation. Check a second
   account cannot access the first account's report.
5. Exercise cancellation, a delayed webhook, repeated confirmation, a full
   refund and a dispute in the test environment. Partial refunds retain access.
   An unresolved dispute blocks access and a second purchase. A won or closed
   inquiry restores access when no other dispute blocks it.
6. Verify webhook delivery and reconcile any failed events in the provider
   dashboard. Disable checkout if fulfillment cannot be verified.

## Operations

The server verifies the webhook signature over the original bytes, checks
payment mode, amount and account association, and records fulfillment
idempotently. The browser's return URL never grants access. The confirmation
endpoint can retrieve an existing checkout from Stripe if delivery was delayed.
Refund and dispute events are checked against the payment intent's report
metadata or an existing local purchase, as well as its ID and mode. The
metadata check also permits a restriction to arrive before fulfillment.

Review the provider dashboard for failed deliveries and unresolved disputes.
An uncertain checkout may need operator review. Never manually grant access
from a redirect parameter. Account deletion removes local purchase links.
Minimal payment identifiers used for refund and dispute ordering remain in the
database. Define a retention and reconciliation policy before live sales.

The implementation has local controlled tests. A real provider sandbox and the
deployed Worker must be verified by the owner before launch. No live payment
or sales activity is implied by the local tests.

The HTTP lifecycle fixture exercises request encoding, idempotent retry,
signature verification, account isolation, refunds and disputes against a
mock Stripe transport. It does not verify provider delivery or credentials.

See [billing operations](billing-operations.md) for the retained-record aggregate report and its accounting limitations.

The read-only release smoke check expects checkout to be disabled by default.
For an intentionally enabled environment, specify the expected mode and price
and require support, for example `python scripts/smoke-public-release.py ORIGIN
--billing test --amount-usd-cents 499 --support configured`. Update the release
expectation through the reviewed deployment process before enabling checkout.

## References

- [Stripe Checkout sessions](https://docs.stripe.com/api/checkout/sessions)
- [Stripe webhook signatures](https://docs.stripe.com/webhooks/signature)
- [Stripe disputes](https://docs.stripe.com/api/disputes/object)


### Optional provider test-mode probe

After arranging an authorized Stripe test environment, provide a test secret
through the local `STRIPE_TEST_SECRET_KEY` environment variable and run
`python -m scripts.stripe_sandbox_probe --execute-test` from the repository root.
The command refuses live keys and creates a fictional account in a temporary
SQLite database. It creates a Stripe test checkout, verifies reuse, expires it
and checks that the local pending state clears without granting access. The
checkout URL and secret are never printed. If creation succeeds but its
response is lost, an unrecorded test session can remain until its automatic
expiry. The probe does not complete a payment or verify hosted checkout,
webhook delivery, refunds, disputes or the deployed Worker. Complete those
checks in an isolated, authorized test environment before live activation.

## Study stages

The report includes original guided, independent and transfer exercises for each
curriculum topic. Guided exercises include an answer to check after attempting
the task. Each week explains its suggested stage and gives a check. Two distinct
recent Good or Easy self-ratings with no unresolved entry can start a topic at
the independent stage. Later stages are conditional suggestions. Repeat an
earlier stage if its check is difficult. Calendar reminders use the same plan
and omit the guided answers. These suggestions do not establish mastery or
prove that the paid offer is worth buying.
