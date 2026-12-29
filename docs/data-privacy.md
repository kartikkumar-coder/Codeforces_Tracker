# Data and privacy information

The public `/privacy` page explains the workspace's current data flows. It is
product information and needs an operator review before a public launch. The
operator should supply their own contact details, retention decisions and any
required disclosures for the actual service and hosting configuration.

Practice keeps local progress in browser storage. Optional training sync sends
the supported snapshot, including journal notes, to the signed-in account.
Learning diagnostic answers, delayed transfer schedules and results, coding lab drafts,
competition opportunity plans, self-reported prize amounts and certain
preferences remain local. Lab code can be downloaded separately. Transfer
drafts can be cleared in the transfer editor. Transfer reflection text stays
in the open view and is not saved or sent. These records are excluded from
training backups. Turning sync off preserves
the server copy until the learner deletes it through the sync controls.

Codeforces profile and problem requests use public Codeforces data. Statement
fallbacks can contact a public archive or reader. The browser loads execution
tools from a CDN when running code. The hosting provider and external services
may retain request metadata under their own policies. Review those settings and
the current service policies before launch.

Optional page performance diagnostics, Practice readiness measurements and
Practice catalog diagnostics have separate browser-local consent controls.
Readiness measurements contain a duration, a ready or unavailable outcome and
a broad screen-size category and exclude saved plans. Catalog diagnostics contain first-page decoded
size, parse and request times, cache status or a failure, and screen-size
category. They exclude topics, queries and account identifiers. Anonymous histograms become
eligible for cleanup after 30 UTC days, subject to scheduled cleanup. Hosting
providers may retain request metadata under their own policies.

Feedback is submitted only after consent. Its record excludes account and
handle fields, although people can include identifying information in free text.
See [Product feedback](product-feedback.md) for storage and cleanup details.
Signed-in support conversations are separate from anonymous feedback. Their
messages and conversation status are stored with the account so the account
holder and authorized support administrators can read them. Avoid including
passwords, reset links, API keys or payment card details. Open conversations
remain until closed or the account is deleted. Closed conversations become
eligible for cleanup after 90 days. Scheduled cleanup runs in bounded batches
and can be delayed. Account deletion removes owned conversations
and their messages from the application database. See
[Support operations](support-operations.md) for access and retention guidance.
An administrator reply creates an in-app notification without the message text.
This does not send an email.
Optional guest Practice guidance studies record a hashed token, assignment time,
variant and exposure, start, completion or confusion flags. Records become eligible for cleanup
after 35 days, subject to the scheduled job. Withdrawal clears outcomes and
excludes the assignment from reporting. See [Experiments](experiments.md).
Optional payment checkout uses Stripe. See [Paid Practice reports](billing-reports.md)
for payment records and operational considerations.

The Settings profile download contains the viewed Codeforces profile. It is not
a complete account, support conversation or Practice export. Cache clearing removes cached API data.
Practice backup and sync controls manage training data separately.
Account deletion requires the current password and removes account-owned server
data. Hashed authentication counters, payment restriction and dispute references,
provider records, logs and backups have separate retention policies. Browser-local records may remain. See [Account deletion](account-deletion.md)
for exceptions, pending payments and migration details.

## Operational logs

Worker application logs retain bounded operational events and generic logger
severity information. Invocation logging is disabled and query-string
redaction is enabled. Cloudflare may attach platform metadata including request
context. Review provider retention, access controls and costs for the deployed
configuration. The scheduled monitoring workflow reads operational telemetry
and publishes aggregate counts and alert status in GitHub Actions. It does not
print raw log records or account identifiers.
