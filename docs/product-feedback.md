# Product feedback

The feedback button opens a voluntary form for guests and signed-in users. The
person selects an area and category, optionally writes up to 500 characters,
and explicitly consents before submission. The form never attaches the current
page, account, handle, code, browser storage or session cookie. It asks people
to omit passwords, code and personal information from free text. People can
still enter sensitive information themselves, so operators should handle
messages carefully.

The application stores an internal row number, area, category, optional text,
consent version and UTC day. The endpoint does not read account credentials.
The browser also generates a random identifier for each submitted draft. A
short-lived receipt stores its hash, a keyed payload fingerprint, a random
operation identifier and the creation time. It contains no message text,
account identifier or network address. The browser reuses the identifier for
an uncertain retry of the same draft and creates a new one for changed content.
Network addresses are used in a bounded, isolate-local rate limiter and are
not persisted by the feedback feature. The application skips its request log
for this endpoint. Hosting providers and edge infrastructure may have their
own access logs, retention policies and network metadata. Review those
settings before enabling production traffic.

The local limiter permits five requests per address per 15-minute fixed
window. A shared database counter permits at most 100 accepted submissions per
hour across isolates. Local buckets can be evicted or reset by an isolate
restart. The global cap remains in effect, but a distributed sender could
exhaust it. Monitor capacity and use appropriate edge abuse controls if needed.
Receipt creation, capacity reservation and feedback storage happen in one
database batch. A retry with the same identifier and content succeeds without
another record or capacity charge, even when the global cap is full. Reusing
an identifier with different content is rejected. Legacy clients without an
identifier remain supported and receive a new server-generated identifier for
each request, so their retries can still create duplicates. The local limiter
also applies to retries.

Migrations `0012_product_feedback.sql` and `0016_feedback_receipts.sql` create
the D1 tables. Apply migrations before deploying the updated Worker. Native
SQLite creates the tables on first use. The scheduled notification job removes
up to 200 feedback rows per run once they are older than 90 UTC days, up to 200
receipts older than 24 hours, and old rate windows. Receipt deduplication is
available only while the receipt exists. Cleanup
depends on the job running and may lag during outages or a backlog. Monitor
scheduled-job failures and the oldest stored day. Native development needs its
notification loop running for automatic cleanup.

Operators with database access can review the oldest records first. Treat all
free text as untrusted and potentially sensitive. Restrict access, avoid
copying messages into public issues, and review the oldest day regularly.

```sql
SELECT id, area, category, message, consent_version, created_day
FROM product_feedback ORDER BY created_day, id LIMIT 100;

SELECT MIN(created_day) AS oldest_day FROM product_feedback;
```

`created_day` is the UTC day number since the Unix epoch. To remove a reviewed
record, an authorized operator can delete its internal `id` after verifying
the record still matches the intended entry. Feedback is anonymous, so the
service cannot locate a person's submission by account. Database backups and
provider logs have separate retention schedules.

```sql
DELETE FROM product_feedback WHERE id = ? AND created_day = ?;
```

Run focused checks from the repository root.

```powershell
python -m pytest backend/tests/test_product_feedback.py backend/tests/test_d1_adapter.py backend/tests/test_notifications.py -q
npm.cmd run test:run -- src/features/feedback/__tests__/FeedbackControl.test.tsx --maxWorkers=1 --minWorkers=1
```

The scheduled job emits bounded feedback health gauges after cleanup. The
operational monitor checks capacity, cleanup lag and missing gauges. Rejection
logs contain only fixed categories, sampled per isolate. They cannot establish
an exact rejection rate. See the [operations guide](operations-monitoring.md)
for thresholds and startup timing.

## Review feedback themes

An authorized operator can count area and category selections over an explicit
UTC date range using a protected SQLite snapshot. The end date is exclusive.
The report opens the snapshot read-only and never selects message text.

```powershell
python -m scripts.report_feedback_themes --database PATH_TO_SNAPSHOT --start 2026-12-01 --end 2027-01-01
```

For D1, generate the equivalent read-only SQL and run it through the approved
operator query process against the intended database.

```powershell
python -m scripts.report_feedback_themes --sql --start 2026-12-01 --end 2027-01-01
```

Counts describe voluntary submissions, including selections without text. They
do not count distinct people or establish prevalence. Unrecognized values are
grouped as `unknown`. Keep reports in restricted storage and avoid publishing
small counts. Review any free text separately under the existing access rules.
