# Password recovery

From Sign in, select **Forgot password?** and enter the account email. If an
account exists, the user receives a link valid for 30 minutes. Opening the link
lets them set a new password. Successful recovery signs out all existing sessions.
The link is single-use and requesting a newer link invalidates the previous one.

## Email configuration

Recovery uses the same email provider as weekly notifications. Resend is the
default. Add a sending-only
`RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` to the gitignored local
`.env.cloudflare` file. Use a sender on a domain verified with Resend, for
example `CF Tracker <notifications@example.com>`. Keep the key out of chat and
shell history.

Check the settings, then install both secrets on the existing Worker:

```powershell
node scripts/configure-recovery-email.mjs --check
node scripts/configure-recovery-email.mjs --apply
```

The apply command sends only the selected provider settings to Wrangler through
standard input and immediately deploys a new Worker version. The check validates local settings
only and cannot verify domain ownership or provider delivery. Test delivery with
an account you control after installation.

### Without a domain

Brevo supports verifying an individual sender email with a code. Create a
[Brevo account](https://www.brevo.com/), then open Settings, Senders, Domains,
IPs, Senders and add your email address. Enter the verification code from your
inbox. Create an API key under Settings, SMTP & API, API Keys & MCP. Brevo may
require account approval before sending.

Add these values to the gitignored local `.env.cloudflare` using a text editor.
Keep the existing Cloudflare credentials in that file.

```dotenv
BREVO_API_KEY=your_private_api_key
NOTIFICATION_FROM_EMAIL="CF Tracker <your_verified_email@gmail.com>"
```

Check the local settings without sending mail or changing the Worker.

```powershell
node scripts/configure-recovery-email.mjs --check --provider brevo
```

The Worker must contain the Brevo integration before enabling it. After an
authorized deployment of that code, the following command installs the selected
settings and deploys a new Worker version.

```powershell
node scripts/configure-recovery-email.mjs --apply --provider brevo
```

Brevo can rewrite free-email sender addresses to its own sending address.
Inbox placement is uncertain and Brevo recommends authenticating a domain for
long-term delivery. See [sender verification](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email)
and [sender rewriting](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders).
The configuration check cannot confirm provider approval or actual delivery.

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
npm.cmd run test:run -- src/features/account/__tests__/auth-dialog.test.tsx src/features/account/__tests__/reset-password.test.tsx --maxWorkers=1 --minWorkers=1
node --test scripts/configure-recovery-email.test.mjs
```

For a live delivery check, request a link for an account you control, open it,
set a new password, confirm old sessions no longer work, and sign in with the
new password. Avoid sharing reset links or API keys.
