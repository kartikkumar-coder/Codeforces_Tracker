# Estimating product economics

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
