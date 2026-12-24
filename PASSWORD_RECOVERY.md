# Password recovery

From Sign in, select **Forgot password?** and enter the account email. If an
account exists, the user receives a link valid for 30 minutes. Opening the link
lets them set a new password. Successful recovery signs out all existing sessions.
The link is single-use and requesting a newer link invalidates the previous one.

## Email configuration

Recovery uses the same Resend sender as weekly notifications. Add a sending-only
`RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` to the gitignored local
`.env.cloudflare` file. Use a sender on a domain verified with Resend, for
example `CF Tracker <notifications@example.com>`. Keep the key out of chat and
shell history.

Check the settings, then install both secrets on the existing Worker:

```powershell
node scripts/configure-recovery-email.mjs --check
node scripts/configure-recovery-email.mjs --apply
```

The apply command sends only these two secrets to Wrangler through standard input
and immediately deploys a new Worker version. The check validates local settings
only and cannot verify domain ownership or provider delivery. Test delivery with
an account you control after installation.

`NOTIFICATION_PUBLIC_URL` in `wrangler.toml` must be the tracker’s public HTTPS
origin. The link is generated from this configured origin. Apply migration
`0006_password_reset.sql` before deploying. The deployment workflow applies it
automatically.

For native development, provide the same variables in the server environment.
Use an HTTPS origin reachable by the recipient when testing real mail. Without
email configuration, the request endpoint returns an unavailable message.
Delivery failures are logged without including the address or token. Requests
always return the same success message for known and unknown accounts.

## Security and verification

Tokens contain 32 random bytes, are stored as SHA-256 digests, expire after
30 minutes, and are consumed atomically with the password change and session
revocation. The token is carried in the URL fragment and submitted in a POST
body. The reset page removes the fragment from the address bar. Requests are
limited by client address and by recipient, using shared database counters.

Run the focused tests with

```powershell
.\venv\Scripts\python.exe -m pytest backend/tests/test_password_reset.py -q
npm.cmd run test:run -- src/test/auth-dialog.test.tsx src/test/reset-password.test.tsx --maxWorkers=1 --minWorkers=1
node --test scripts/configure-recovery-email.test.mjs
```

For a live delivery check, request a link for an account you control, open it,
set a new password, confirm old sessions no longer work, and sign in with the
new password. Avoid sharing reset links or API keys.
