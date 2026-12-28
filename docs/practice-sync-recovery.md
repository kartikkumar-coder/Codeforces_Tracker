# Practice sync and browser recovery

Practice sync is opt-in for each account and profile. A server copy can replace
the local training snapshot after conflict resolution or when the last
acknowledged local copy is unchanged. Diagnostic answers remain local.

Applying a server snapshot updates training, goals, adaptive settings and the
selected target. Browser storage has no multi-key transaction, so the app
first saves a local recovery journal containing the previous and proposed
values. It removes the journal after all writes succeed. A failed write is
rolled back when the saved values still match the transaction.
Before committing, the app rechecks every written value. An intervening edit
leaves the journal in place for recovery and preserves the other tab’s value.

If rollback fails or the browser closes mid-apply, Practice offers recovery
before sync resumes. Recovery waits 30 seconds for a transaction started in
another tab to finish. It refuses to overwrite values changed by another tab.
Close other Practice tabs and retry recovery. If a conflicting value or
unreadable journal persists, contact support before modifying browser storage.
The journal can contain private training and target data and stays on this
device until recovery succeeds.

The journal requires additional storage space. A browser near its quota may
refuse the operation before any training data changes. Browser storage cannot
provide a fully atomic cross-tab compare-and-swap, so simultaneous writes can
still require manual review. Sync checks the persisted local snapshot before
uploading and retains the existing server revision checks.
