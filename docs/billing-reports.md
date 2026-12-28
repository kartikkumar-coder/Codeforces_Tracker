# Optional paid Practice reports

The report offer is disabled by default. The free learning workspace remains
available without payment. A one-time purchase unlocks downloadable Markdown
reports for the purchasing account's synced Practice profiles. Reports use
review priorities, self-rated review history and saved goals to build a
four-week study plan. The plan links to public topic lessons and assigns distinct
due problems from the learner's own records when available. It explains the
ranking and omits journal notes. It does not predict ratings or earnings.
The same account can download an iCalendar file with four all-day weekly
reminders. The dates start on the current UTC date and can be moved after
import. The file contains suggested study tasks and omits journal text.
Importing a new export can create duplicates in some calendar applications.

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
| `SUPPORT_PUBLIC_EMAIL` | Public, monitored support mailbox required for new checkout |

The first two values are secrets. Keep them out of `wrangler.toml`, source control
and screenshots. Follow the existing release process to set Worker secrets.
Some secret-management commands publish a Worker version, so review their
effects before running them. Changing the checkout flag to false stops new
checkout while preserving access and webhook processing. Keep the matching
configuration available for existing purchases and outstanding webhooks.
Test-mode purchases never unlock live-mode access.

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
valid public support address and should only be used in the intended environment. A passing result cannot verify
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
metadata before they are recorded.

Review the provider dashboard for failed deliveries and unresolved disputes.
An uncertain checkout may need operator review. Never manually grant access
from a redirect parameter. Account deletion removes local purchase links.
Minimal payment identifiers used for refund and dispute ordering remain in the
database. Define a retention and reconciliation policy before live sales.

The implementation has local controlled tests. A real provider sandbox and the
deployed Worker must be verified by the owner before launch. No live payment
or sales activity is implied by the local tests.

See [billing operations](billing-operations.md) for the retained-record aggregate report and its accounting limitations.

## References

- [Stripe Checkout sessions](https://docs.stripe.com/api/checkout/sessions)
- [Stripe webhook signatures](https://docs.stripe.com/webhooks/signature)
- [Stripe disputes](https://docs.stripe.com/api/disputes/object)
