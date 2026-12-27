-- Aggregate only. Payment records are retained operational data, not a ledger.
WITH modes(live) AS (VALUES (0), (1)),
classified AS (
  SELECT p.live, p.amount,
    CASE
      WHEN COALESCE(r.refunded, 0) = 1 THEN 'refunded'
      WHEN EXISTS (SELECT 1 FROM billing_disputes d
        WHERE d.payment_intent = p.payment_intent AND d.live = p.live AND d.blocked = 1) THEN 'blocked'
      ELSE 'active'
    END AS status
  FROM billing_purchases p
  LEFT JOIN billing_restrictions r ON r.payment_intent = p.payment_intent AND r.live = p.live
)
SELECT m.live,
  COUNT(c.amount) AS recorded_purchases,
  COALESCE(SUM(c.amount), 0) AS recorded_original_usd_cents,
  COALESCE(SUM(CASE WHEN c.status = 'refunded' THEN 1 ELSE 0 END), 0) AS fully_refunded_purchases,
  COALESCE(SUM(CASE WHEN c.status = 'refunded' THEN c.amount ELSE 0 END), 0) AS fully_refunded_original_usd_cents,
  COALESCE(SUM(CASE WHEN c.status = 'blocked' THEN 1 ELSE 0 END), 0) AS blocked_purchases,
  COALESCE(SUM(CASE WHEN c.status = 'active' THEN 1 ELSE 0 END), 0) AS active_purchases,
  (SELECT COUNT(*) FROM billing_checkouts q WHERE q.live = m.live AND q.state = 'pending') AS pending_checkouts
FROM modes m LEFT JOIN classified c ON c.live = m.live
GROUP BY m.live
ORDER BY m.live;
