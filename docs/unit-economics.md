# Estimating product economics

## Observed Cloudflare usage

The repository owner can run `node scripts/request-cloudflare-usage.mjs` from an
authenticated GitHub CLI session. It starts a manual read-only workflow on main
and prints the decrypted aggregate report locally. The private key exists only
in the local process. The public workflow log contains an authenticated encrypted
report and the public recipient key. The job requires the existing Cloudflare
secrets and an API token with Account Analytics Read permission. It does not
change the Worker, database or customer records.

The report covers seven complete UTC days for the `cf-tracker` Worker and the
configured `DB` binding. Missing data or permission errors are reported as
unavailable. Cloudflare adaptive analytics can be sampled and do not replace
billing records. Worker requests omit static asset requests that bypass the
Worker, and usage excludes other account resources, storage, support, taxes and
payment costs. Use invoices, actual plan terms and a consistent learner count
before estimating profit. See [Worker metrics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/)
and [D1 metrics](https://developers.cloudflare.com/d1/observability/metrics-analytics/).

Worker results also group requests and errors by Cloudflare's invocation status.
These platform outcomes do not identify an affected route or establish the cause.

Run `node --test scripts/cloudflare-usage.test.mjs` for the query, missing-data
and encryption tests. The workflow is manual and restricted to the repository
owner. If the local process exits before retrieval, start a new request.

Use the local estimator to compare scenarios before choosing a price. It makes
no network calls and does not read customer or payment records. Supply your own
assumptions for each input.

~~~powershell
npm.cmd run economics -- --help
npm.cmd run economics -- --visitors 1000 --conversion-bps 100 --price-cents 500 --fee-bps 300 --fee-cents 30 --refund-bps 1000 --infra-cents 1000 --support-minutes-per-sale 6 --support-hourly-cents 1000
node --test scripts/unit-economics.test.mjs
~~~

The numbers above are hypothetical. They do not represent a provider's fees or
observed conversion rates. Amounts are USD cents and basis points are hundredths
of a percent. For example, 100 basis points is 1 percent.

The model estimates monthly sales, gross receipts, refunds, payment fees,
support time and infrastructure costs. It assumes fees on original sales are
retained after a refund. Optional `--acquisition-cents-per-visitor` and
`--tax-reserve-bps` model acquisition spending and a reserve on receipts after
refunds. Both default to zero. The reserve is a scenario assumption and does
not calculate tax owed. Break-even visitors assumes the supplied conversion
rate and per-visitor costs remain constant. Disputes, currency conversion and
other expenses require separate review before business decisions.

## Service cost per active learner

Use node scripts/learner-service-costs.mjs PATH_TO_AGGREGATE_JSON to estimate
monthly service cost from aggregate usage and effective rates. The tool does not
contact providers or read accounts. Use provider billing exports for usage,
include support time and fixed expenses, and reconcile against invoices. Rates
are USD cents per named unit. Reflect free tiers, discounts and taxes in the
supplied effective rates or fixed costs. Keep the learner definition and period
consistent. Signed-in Practice activity excludes guests, while consented unique
counts can be biased. A zero learner count produces a null per-learner cost.

The following input is fictional.

~~~json
{
  "period": "2026-12", "basis": "scenario", "learnerDefinition": "signed-in-practice",
  "activeLearners": 10,
  "usage": { "requests": 1000000, "rowsRead": 2000000, "rowsWritten": 3000000,
    "storageGbMonths": 2, "supportMinutes": 30 },
  "rates": { "requestCentsPerMillion": 100, "readCentsPerMillion": 10,
    "writeCentsPerMillion": 20, "storageCentsPerGbMonth": 50,
    "supportCentsPerHour": 1200, "fixedCents": 20 }
}
~~~

Use observed-usage when the usage was measured. The result still models costs from supplied rates. external-aggregate and consented-unique are also accepted learner definitions. The example totals 900 cents, or 90 cents per active learner. Run node --test scripts/learner-service-costs.test.mjs for the calculation and input-validation tests.
