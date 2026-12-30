# Optional first-session measurement

Guests without a Codeforces profile can explicitly agree to measure their next daily plan. Nothing is sent or stored for measurement before agreement and a newly started plan containing at least one practice or stretch problem. Cancelling before starting leaves no measurement record. Signed-in users and guests with a handle are excluded.

The first eligible opted-in plan per browser is the denominator when its `started` request is accepted. A `completed` event means every task in that same checklist was marked done or completed automatically within four hours. Manual marks count. This measures checklist completion, not verified learning or accepted solutions. The window is enforced by the browser from plan creation and by the server from receipt of the start.

## Privacy and controls

The browser generates a versioned token after consent with 224 random bits and its creation second. Requests contain the token, bounded event name and consent. An independently selected, default-off option also sends a fixed landing-page category on start. Requests omit cookies and referrers. The server stores a hash of the token, its server start time and completion/revocation flags. The optional category is stored separately and removed on withdrawal or expiry. It does not store URLs, account IDs, handles, code, journal text, IP addresses or user agents in measurement tables. Network infrastructure may still process ordinary connection metadata. Application request logging excludes this route.

When grouping is selected, the browser uses the initial document path or a
same-origin public lesson referrer on a direct Practice handoff. Only `home`,
`practice`, `topics`, `other` or a known `topic:<id>` is sent. No raw URL,
query, external referrer or search source is sent. Referrer restrictions can
make a lesson handoff appear as Practice. This is a page category, and it does
not establish that a start came from search. Existing sessions retain their
original measurement protocol.

A browser-local claim prevents another first-session sample. The tab's session storage holds the token and retry state. After returning to Practice or reloading, collection stays paused until the learner explicitly resumes it. A pending withdrawal may retry automatically. Stop and remove sends a revocation and prevents a delayed start from recreating the record. Removal can be retried in the same tab after a network failure. Closing the tab or clearing storage can remove the token needed to request removal. The claim stays until browser storage is cleared.

The server accepts at most 500 creation/event requests per hour across instances, and an isolate-local limiter allows 60 per address per hour with bounded memory. Revocation of a known session bypasses the global creation quota so withdrawal remains possible. Unknown-token revocations and retries consume the global quota. These are basic abuse controls, not bot protection. A scheduled cleanup removes records older than 30 days and revoked tombstones after four hours plus five minutes in bounded batches. New starts require a token issued within four hours, allowing up to five minutes of future clock skew. This prevents a delayed start from recreating a pruned tombstone. Older tokens may retry or revoke existing records, but cannot create new ones. Cleanup depends on the scheduled job running successfully.

Apply `migrations/0014_first_session.sql` to D1 before enabling this version. Native SQLite creates the same schema on first use. The endpoint returns an unavailable response if storage fails, and the learner can retry or stop measurement.
Apply `migrations/0026_first_session_landings.sql` before deploying landing grouping.

## Owner report

For a native SQLite database, run the read-only report with an explicit database path.

~~~powershell
python scripts/report-first-session.py --database C:\path\to\cf_tracker.db --days 7
python scripts/report-first-session.py --database C:\path\to\cf_tracker.db --days 7 --by-landing
~~~

For D1, use the same aggregate SQL in `scripts/report-first-session.py` against the intended database, binding the inclusive start and exclusive end as UTC Unix seconds. The report uses whole UTC days whose four-hour window has closed, excludes revoked sessions, and suppresses daily cohorts with fewer than ten starts. It accepts up to 28 days to avoid partially retained cohorts. It returns counts and percentages only. Do not export individual rows.

The denominator includes only accepted opt-in starts. It excludes people who decline, cannot store data, abandon before a plan starts, or never deliver the start. Offline failures, blocked requests, server limits, browser resets, multiple devices, concurrent tabs and self-reported tasks can bias the result. The token deduplicates retries for a session, and the browser claim is best effort across simultaneous tabs. This is not a unique-person measure or a causal estimate of learning outcomes.

The landing report includes only separately consented starts, with at least ten
starts per category over the closed UTC window. For D1 use `LANDING_QUERY` with
the same inclusive start and exclusive end. Compare these aggregate counts with
Search Console page clicks for the same dates only as descriptive context.
Search clicks and all-source opted-in starts have different populations and
cannot be used as a search conversion rate. Missing or suppressed categories
are not zero. Review consent coverage and attribution limitations before use.

The separately consented [Practice guidance study](experiments.md) also records
ready-preview exposure and full-plan starts in v2. Its assigned and exposed
denominators are reported separately. The two measures cannot be joined to
identify a learner or interpreted as measurements of verified learning.

## Verification

~~~powershell
python -m pytest backend/tests/test_first_session.py -q
npm.cmd run test:run -- src/features/practice/__tests__/first-session-measurement.test.tsx
~~~
