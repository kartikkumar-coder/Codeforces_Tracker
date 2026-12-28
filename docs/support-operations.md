# Support operations

Signed-in support conversations are separate from anonymous product feedback and
external email. The account holder can read their own conversations. Authorized
administrators can review and reply through **Support → Admin queue**. Users
can follow a generic in-app reply notification to Support and read the reply
under **My conversations**. Replies do not send email. Assign an operator to
check the queue regularly before launch.

Use the needs-reply filter to find open conversations whose latest message is
from the user. The full queue also includes closed conversations and threads
awaiting the user. Check the latest messages before replying because the
conversation can change while it is open.

## Access and handling

Use a designated administrator account on a trusted device. Administrator access
is granted through the existing operator process described in
[Deployment](deployment.md#11-provision-the-owner-as-administrator). Never share
sessions or grant administrator access through a customer request. The admin
queue exposes an opaque account ID for triage, without an account email.
Keep that identifier private. Messages do not expose the individual
administrator identity.
Messages identify the author as the user or support. This limits attribution
when multiple administrators share the queue.

Treat all subjects and messages as untrusted, potentially sensitive text. Do not
copy them into public issues, analytics, logs or unapproved tools. Never ask for
passwords, reset links, API keys, full card numbers or security codes. For
payment questions, reconcile the existing transaction through the approved
provider process before suggesting another payment. Do not claim a refund or
account change has occurred without verifying it through that process.

## Read-only checks

The following queries return aggregate counts and timestamps only. Run them
against the intended database using an authorized read-only connection or
approved D1 operator process. Keep results in protected operational storage.
They do not return message text, subjects or account identifiers.

```sql
SELECT status, COUNT(*) AS conversations, MIN(updated_at) AS oldest_updated_at
FROM support_conversations GROUP BY status;

SELECT COUNT(*) AS closed_eligible_for_cleanup
FROM support_conversations
WHERE status = 'closed'
  AND updated_at < CAST(strftime('%s', 'now') AS INTEGER) - 90 * 86400;

SELECT COUNT(*) AS messages FROM support_messages;
```

Timestamps are Unix seconds. An old open conversation can indicate an unanswered
request or a thread awaiting the user. Review the queue in the authenticated
interface to distinguish them. The interface contains private text. Conversation
GET requests do not change the stored conversations.

## Lifecycle and launch checks

Conversations start open and close permanently. Each account can have up to ten
open and 100 total conversations. The message limit is 100 per conversation.
Creation and user replies are rate limited. Closed conversations become eligible
for deletion after 90 days. The scheduled job removes up to 25 eligible threads
per invocation, including their messages. Cleanup can lag during outages or a
backlog. Open threads remain until closed or the account is deleted.
Account deletion removes owned conversations and messages from the application
database. Backups and external email have separate retention policies.
Each new administrator reply creates a generic in-app notification without
message text. Reply and notification are stored together. Retrying the same
reply does not create a second notification.

Apply migration `0017_support_conversations.sql` before deploying the API.
Record the protected recovery bookmark as described in [Deployment](deployment.md#20-production-release-safeguards-and-recovery).
Before release, verify the support migration and account-deletion guards on a
local or staging fixture, and confirm that a regular account cannot access the
admin queue or another account's threads. Confirm that the operator has a
monitored support channel, a queue review schedule and a process for escalating
payment or security reports. The public mailbox is configured separately as
described in [Public support](public-support.md). Review retention and access
policies for the actual deployment before accepting real messages.
