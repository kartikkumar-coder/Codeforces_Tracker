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
