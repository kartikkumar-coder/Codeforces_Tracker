# Public support

The Help and support page explains account recovery, optional Practice sync and
payment report troubleshooting. It can be used without signing in. The page
offers a mail link only when an operator explicitly configures a public
mailbox. It does not send messages or submit a support ticket.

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

## Integration

Render `SupportPage` from `src/features/public/SupportPage.tsx` on the public
`/support` route and link it from the site footer. Pass the app's
`onNavigate` callback. The component uses the existing public page styles
and the existing sign-in dialog. The product feedback form remains a separate
channel without a reply address.
