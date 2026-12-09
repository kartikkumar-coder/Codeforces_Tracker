-- Task 11a-i: re-key the friend list from the URL owner handle to the account id.
--
-- The old shape keyed the list on owner_handle, so ANY caller could address any
-- list. The new shape keys it on the signed-in account's user_id:
--
--     CREATE TABLE friends (
--         user_id TEXT NOT NULL,
--         friend_handle TEXT NOT NULL,
--         friend_handle_key TEXT NOT NULL,
--         created_at REAL NOT NULL,
--         PRIMARY KEY (user_id, friend_handle_key),
--         CHECK (user_id <> friend_handle_key)
--     );
--     CREATE INDEX idx_friends_user_id ON friends(user_id);
--
-- The two lower() CHECK constraints disappear: user_id is an account id, not a
-- handle, and the friend key is normalised by the service, not by the schema.
--
-- This is a SCHEMA step and it copies NO rows into the new table: a legacy
-- owner_handle cannot be attributed to an account from SQL alone. The legacy
-- rows are archived (never dropped) and the owner's own rows are re-keyed by
-- the operator-run data script, backend/scripts/migrate_legacy_friends.py.
--
-- Safe to apply to a database that already holds the old shape: the legacy rows
-- are preserved in friends_legacy_archive before the old table is replaced.

CREATE TABLE IF NOT EXISTS friends_legacy_archive (
    owner_handle TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (owner_handle, friend_handle_key)
);

INSERT OR IGNORE INTO friends_legacy_archive (
    owner_handle,
    friend_handle,
    friend_handle_key,
    created_at
)
SELECT owner_handle, friend_handle, friend_handle_key, created_at
FROM friends;

DROP TABLE friends;

CREATE TABLE friends (
    user_id TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (user_id, friend_handle_key),
    CHECK (user_id <> friend_handle_key)
);

CREATE INDEX IF NOT EXISTS idx_friends_user_id ON friends(user_id);
