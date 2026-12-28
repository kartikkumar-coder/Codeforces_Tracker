# Public support

The Help and support page explains account recovery, optional Practice sync and
payment report troubleshooting. The guidance can be used without signing in.
The page offers a mail link only when an operator explicitly configures a public
mailbox. Email sent through that link uses the visitor's email client.

Signed-in users can also start a private support conversation and return to it
to read replies. An in-app notification indicates when support has replied.
Conversations belong to the signed-in account. Administrators
can read and reply to them to provide support. Closing a conversation is final;
start a new one if further help is needed. Do not include passwords, reset links,
API keys, full card details or security codes. For an uncertain payment, check
the existing purchase before paying again.

## Configuration

Set `SUPPORT_PUBLIC_EMAIL` to a mailbox that the operator owns and intends to
publish. For local development, use the process environment or the ignored
backend `.env` file. For a Worker, configure a binding with the same name in
the intended environment through the approved release process. Do not put a
private mailbox or provider API key in this setting. Do not commit local
environment files.

The endpoint `GET /api/support` returns only `{"email": "…"}` or
`{"email": null}` with `Cache-Control: no-store`. It accepts a restricted
ASCII mailbox syntax with a dotted domain and rejects whitespace, URI
parameters and control characters. An absent or invalid value produces no
contact link. The frontend independently validates the value before making a
`mailto:` link. A failed lookup can be retried while the guidance remains
available. The request omits account credentials.

Verify the public address and that it is monitored before directing customers
to it. A valid syntax check does not establish mailbox ownership or delivery.
This setting does not activate checkout, change payment status or configure
password-reset email delivery. If a payment is uncertain, check the provider
dashboard before asking the customer to pay again. Never request passwords,
reset links, full card numbers or security codes.

In-app conversations are stored with the account and are available to authorized
support administrators. Open conversations remain until closed or the account is
deleted. Closed conversations become eligible for bounded cleanup after 90 days.
Scheduled cleanup can be delayed. Deleting the account removes its
conversations and messages from the application database. Backups and external
email have separate retention policies. See [Data and privacy](data-privacy.md)
and [Support operations](support-operations.md).

## Integration

The public `/support` route links to the sign-in flow for account conversations.
Product feedback remains a separate voluntary channel without an account reply
address. In-app messages are visible to the account and authorized administrators.
