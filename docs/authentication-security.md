# Authentication and recovery

New passwords use PBKDF2-HMAC-SHA256 with 100,000 iterations and a random
salt. Successful sign-in upgrades older hashes using a conditional update.
An intervening password change prevents the upgrade and sign-in. Existing
hashes remain usable until the next successful sign-in or password reset.
The native runtime derives hashes in a worker thread. The Python Worker uses
WebCrypto.

Session lookup checks the live session and current administrator flag again
before accepting it. Logout, password reset and account deletion revoke
sessions. A request already authorized before revocation can still finish.
Session expiry is bounded by the original creation time and configured TTL.

Recovery requests return the same acceptance response for known and unknown
addresses. Delivery runs after the response. The Worker registers the task
with the Worker wait-until facility and native FastAPI uses a background task. Provider delivery
is bounded to 20 seconds. Failed delivery attempts revoke the corresponding
token when possible. Delivery is best effort and has no durable retry queue.
Users can request another link after the cooldown if delivery fails.

Sign-in, registration and recovery have shared database-backed fixed-window
limits. Registration returns a conflict for an existing address because
successful registration immediately signs the user in. This makes registration
an account-existence signal. Address limits also cannot prevent all
distributed abuse. Recovery uses per-address and per-recipient limits.
New registrations require an email format accepted by recovery. Previously
created accounts can still sign in with their stored identifier.

Credential endpoints bound JSON bodies and return generic validation errors
without echoing passwords or recovery tokens. Recovery links carry the token
in the URL fragment. Database rows store token digests.
