# Optional peer study

Signed-in learners can open Friends and create a study invitation for a saved
friend. Choose a curriculum topic and explicitly share a problem target and
completion count. Copy the single-use code and send it privately to the intended
person. The recipient previews the shared goal, chooses the inviter's label from
their own friend list and explicitly shares their own goal to join.

## Privacy and identity

The existing friend list contains one-way Codeforces handle labels. The app
does not verify which account owns a handle. Each participant selects a label
from their own list, and the invitation code grants access to whoever receives
it. Verify the recipient through a trusted channel. Codes expire after seven
days and are stored as hashes. An accepted code cannot be reused. The code is
shown once after creation, so revoke and recreate an invitation if it is lost.

Only the topic, selected target, completion count and goal update time are shared. Account
identifiers, email addresses, code, journal entries and private notes are never
included in the challenge response. Goals are updated manually. There is no
automatic access to a learner's practice history. Either participant can revoke
the challenge for both. Removing either selected friend or deleting either
account deletes the challenge, and adding the friend again does not restore it.

The challenge also shows when each shared goal was last saved and when a pending
invitation expires. Goals created before migration 0018 have no reliable update
time until the participant saves them again. Invitation codes can be copied
explicitly or selected manually if clipboard access is unavailable.

## Storage and verification

Migration `0009_peer_study.sql` creates the challenge table and revocation
triggers in D1. Local SQLite initializes the same schema after account and friend
tables. Creation and acceptance use guarded SQL statements, including the
single-use claim, so simultaneous requests cannot both accept one invitation.
The account header rejects requests started under a different signed-in session.
The owner may have up to 20 active or pending outgoing challenges. Expired
pending invitations disappear from the list and are cleaned up on the owner's
next creation.

Run `python -m pytest backend/tests/test_peer_study.py -q` and
`npm.cmd run test:run -- src/features/account/__tests__/peer-study.test.tsx`.
Tests use isolated SQLite and a D1 binding fake. A live D1 migration and
cross-device browser session require separate deployment verification.

## Practice handoff and browser check

A challenge links to its topic in Practice without changing the learner's
selected difficulty. Each participant updates their shared count manually
when they return to Friends. Opening a lesson sends no goal update.

After building, run python scripts/review-peer-study-browser.py with
Playwright and Chromium installed. Set CHROME_PATH or pass --chrome
when needed. The fixture uses two isolated browser sessions and a fake API
to check invitation, consent, updates, keyboard navigation, target preservation
and revocation on desktop and mobile. It does not replace a study with
consenting real participants.
