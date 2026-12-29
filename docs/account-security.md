# Sign-in attempt limits

## Logout request protection

Logout requires `X-Requested-With: XMLHttpRequest` or an `Origin` matching the
request's scheme and host. This rejects cross-origin form posts before session
revocation. The custom header requires a CORS preflight for cross-origin
browser requests, so keep credentialed CORS origins restricted to trusted
clients. The same-origin fallback supports older open tabs. Logout revokes the
server-side session and leaves the now-inert cookie in place to avoid clearing
a newer login cookie after a delayed response.

## Sign-in limits

Sign-in reserves a slot in shared storage before verifying a password. Each
15-minute fixed window allows eight attempts for an email and client address
pair and 200 attempts for an address across accounts. A successful sign-in
refunds its own reservation. Earlier failures remain counted. A blocked pair
does not consume the address's budget. The response is HTTP 429 with a
`Retry-After` value, and the sign-in dialog explains the wait and offers access
to password recovery.
Resetting a password does not clear a sign-in window. The user may still need
to wait until the indicated time before signing in from that address.

The Worker uses Cloudflare's `CF-Connecting-IP` header. Native deployments use
the ASGI client address and must configure trusted reverse proxies correctly.
An unavailable address shares the `unknown` bucket. Raw addresses and emails
are not stored in this table. The SHA-256 bucket identifiers are pseudonymous
and should still be treated as sensitive. Counters become eligible for removal
24 hours after their window starts. The scheduled job removes up to 100 per
table per run, and later authentication requests also perform bounded cleanup.
Cleanup may lag during outages or a backlog.

Migration `0010_login_attempt_limits.sql` must be applied to D1 before the
updated Worker runs. Native SQLite creates the table during account schema
initialization. The deployment workflow applies migrations before deployment.

The limits protect password verification across Worker isolates. They do not
stop distributed attacks from many addresses, replace edge-level abuse
controls, protect registration from automated account creation, or guarantee
availability for users sharing a busy network. Fixed windows permit bursts
around their boundary. Monitor 429 rates and tune the limits for actual
traffic. Password recovery maintains its separate counters and token flow.

Run the focused checks from the repository root.

```powershell
python -m pytest backend/tests/test_login_throttle.py backend/tests/test_password_reset.py backend/tests/test_d1_adapter.py -q
npm.cmd run test:run -- src/features/account/__tests__/auth-dialog.test.tsx --maxWorkers=1 --minWorkers=1
```
