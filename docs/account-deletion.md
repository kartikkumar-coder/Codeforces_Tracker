# Account deletion

Signed-in users can delete their CF Tracker account from Settings. The form
requires the current password and the exact word `DELETE`. It removes the
account and account-owned server data, revokes every session and password reset
token, and ends access to paid reports. It does not delete a Codeforces account
or issue a refund. Users who forgot their password can use password recovery.

The server checks the account displayed by the client, limits password attempts
to five per account per 15-minute window, verifies the password, and checks the
same session and password hash again in the deletion statement. A pending
checkout blocks deletion until it is resolved. If checkout cannot be resolved
in Pricing, an operator must reconcile it with the payment provider before
changing its state. Deletion never contacts the payment provider or cancels a
checkout. A network error can leave the outcome uncertain. Check sign-in before
retrying.

The database deletes owned rows, support conversations and their messages, and
shared study challenges in the same statement as the user. Insert guards reject
late writes for a deleted account.
Payment restrictions and disputes retain provider identifiers without an
account ID so late events can still be handled. Hashed security counters become
eligible for scheduled cleanup 24 hours after their window starts. Cleanup can
lag during outages or a backlog. Public caches, anonymous feedback, provider
records, logs and backups have separate retention policies. Legacy friend archive rows cannot be attributed
reliably to accounts and are preserved for operator review. An email already
being delivered may still arrive after deletion.

Apply migrations `0013_account_removal.sql` and `0017_support_conversations.sql`
before deploying the new API. The API fails closed when required triggers are
missing. Native SQLite initializes the schema before deletion. A database with legacy `friends.owner_handle` rows must
first use the existing operator-run friend re-key migration. Review backups and
legacy archives according to your retention policy. Browser-local drafts and
settings are not deleted by the server and may remain on other devices.

```powershell
python -m pytest backend/tests/test_account_deletion.py backend/tests/test_password_reset.py backend/tests/test_billing.py -q
npm.cmd run test:run -- src/features/account/__tests__/account-deletion.test.tsx --maxWorkers=1 --minWorkers=1
```
