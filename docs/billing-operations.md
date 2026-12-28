# Billing operations aggregates

The owner report summarizes retained local purchase and checkout records without
printing account, payment or checkout identifiers. It makes no network requests
and opens an existing SQLite database read-only.

~~~powershell
python scripts/report-billing-operations.py --database C:\path\to\snapshot.db
~~~

Use a protected snapshot of the intended database. For D1, run the read-only
query in `scripts/billing-operations.sql` against the intended database through
the approved operator process. The two rows separate test and live mode.

## Interpretation

The report counts retained purchases, their original USD amounts, fully
refunded purchases, purchases blocked by an open dispute, active purchases
and pending checkouts. A pending checkout can be expired or awaiting
confirmation. Full-refund amounts are the original purchase amounts for
records marked fully refunded.

This report cannot establish revenue, settlement or profit. Partial refund
amounts, processing fees, taxes, chargebacks, payouts, currency conversion
and transaction timestamps are unavailable in these tables. Account deletion
removes linked purchase records. Reconcile against the payment provider's
financial reports and the owner's accounting records before making decisions.
Keep test-mode data separate from live financial reporting.

## Offline reconciliation

For a protected SQLite snapshot, compare retained fulfillment records with a
normalized, product-only provider export.

~~~powershell
python scripts/reconcile_billing.py --database PATH_TO_SNAPSHOT --provider-csv PATH_TO_CSV --mode test
~~~

The [fictional example](examples/billing-ledger.example.csv) shows the exact
CSV columns and order. Include captured payments for this product only, in USD
cents. Use the payment intent as the key. Supply cumulative refunded cents,
net provider fees and a `dispute_blocked` value of 1 for an unresolved or lost
dispute under the application's policy. Use 0 for a released dispute. The
provider export and snapshot must cover the same retained scope. Deleted
accounts can leave provider-only records and require manual investigation.

The tool prints counts and totals only. Exit 0 means the retained records match,
1 means a discrepancy or empty scope, and 2 means invalid input or a read error.
Partial refunds are included in provider totals but do not remove app access.
The reported amount after refunds and fees excludes taxes, dispute losses,
currency conversion, payouts and operating costs. It cannot establish profit
or settlement. D1 requires an approved read-only export or separate operator
reconciliation. Keep both inputs and any identifiers in protected storage.
