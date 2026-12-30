# Security control review

This is a scoped source and test review using
[OWASP ASVS 5.0.0](https://asvs.owasp.org/downloads/) as a reference. The
[official requirement data](https://github.com/OWASP/ASVS/blob/master/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.flat.json)
defines the identifiers below. This review does not establish ASVS conformance
or replace an independent security assessment.

| Risk and ASVS reference | Implementation and evidence | Remaining verification |
| --- | --- | --- |
| Cross-origin session termination, V3.5.2 and V3.5.3 | [Logout](../backend/routes/auth.py) requires a custom header or a matching origin. [Session tests](../backend/tests/test_session_endpoints.py) cover rejected forms, preflight, old tabs and valid logout. | Verify credentialed CORS and proxy host handling for each deployed origin. |
| Cross-origin administrator cache changes, V3.5.2 and V3.5.3 | Both cache APIs require administrator authentication and browser intent. [Session tests](../backend/tests/test_session_endpoints.py) verify rejected forms and untrusted preflight, and confirm rejected requests never call the cache. | Verify the deployed CORS allowlist and proxy origin handling. |
| Session reuse, V7.4.1 and V7.4.2 | [Authentication](../backend/services/auth.py) stores token hashes. [Recovery](../backend/tests/test_password_reset.py), [deletion](../backend/tests/test_account_deletion.py) and [delayed logout](../backend/tests/test_auth_security_audit.py) tests cover revocation and races. | Confirm the deployed cookie attributes and test revocation after operational changes. |
| Account authorization, V8.2.1, V8.2.2 and V8.3.1 | [Account routes](../backend/routes/auth.py) check the session and account marker. [Friend tests](../backend/tests/test_friends.py) and [notification tests](../backend/tests/test_notifications.py) exercise account isolation. | Review each new endpoint and its ownership checks when adding features. |
| Password guessing, V6.3.1 | [Shared login limits](../backend/services/login_throttle.py) have [atomicity and expiry tests](../backend/tests/test_login_throttle.py). | Distributed attacks and shared networks need operational monitoring and edge controls. |
| Untrusted statement markup, V1.3.1 | [Statement parsing](../backend/services/problem_statement.py) uses an allowlist with [sanitization fixtures](../backend/tests/test_problem_statement.py). | The custom parser is not an independently reviewed sanitization library. Review hostile markup and dependencies before claiming this requirement. |
| Service privileges, V13.2.2 | [Worker storage](../backend/storage/worker_env.py) selects the configured D1 binding. [Runtime wiring tests](../backend/tests/test_worker_runtime_wiring.py) check binding behavior. | Cloud account permissions, secret access and provider configuration require an owner review. |

The [runner isolation guide](runner-isolation.md) describes the separate
execution boundary and third-party runtime dependencies. Its browser fixtures
exercise the boundary with controlled code. Isolation does not remove runtime
licensing, supply-chain or resource-exhaustion risks.

Review the [operations guide](operations-monitoring.md) for alert ownership
and retention. A production penetration test, complete ASVS assessment and
independent review of hosting permissions remain outstanding.

Statement parsing now limits document length, element count and nesting before
recursive processing. Both reader and cached statement rendering reject malformed
or credentialed links and nonstandard ports. Oversized cached content shows a
recovery message with the existing link to the original statement. The native
client and Worker stop consuming public statement streams above 4 million decoded
bytes. The browser reader and companion use 3 million bytes. Network buffers and
compression can make actual transferred bytes differ. Other upstream APIs retain
their existing handling. The custom sanitizer still requires independent review.
