-- Task 6b: the D1 schema for the public platform.
--
-- cache and friends keep the runtime schema byte for byte, so ONE statement
-- serves both backends. users and sessions are todo 8's fixed text.
-- friends_legacy_archive holds rows whose owner cannot be attributed to an
-- account instead of dropping them.
--
-- The account re-key of friends (owner_handle -> user_id) and the legacy-row
-- data migration are todo 11's: the live data/cf_tracker.db still holds the
-- legacy owner_handle column and its five rows, and renaming it here would
-- break the local database and the rows it holds.
--
-- No cache row is migrated: D1 starts with an empty cache.

CREATE TABLE IF NOT EXISTS cache (
    key TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires_at REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cache_expires ON cache(expires_at);

CREATE TABLE IF NOT EXISTS friends (
    owner_handle TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (owner_handle, friend_handle_key),
    CHECK (owner_handle = lower(owner_handle)),
    CHECK (friend_handle_key = lower(friend_handle_key)),
    CHECK (owner_handle <> friend_handle_key)
);

CREATE INDEX IF NOT EXISTS idx_friends_owner_handle
    ON friends(owner_handle);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL,
    last_login_at REAL
);

CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at REAL NOT NULL,
    expires_at REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS saved_handles (
    user_id TEXT NOT NULL,
    handle TEXT NOT NULL,
    handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (user_id, handle_key)
);

CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY,
    theme TEXT NOT NULL,
    color_scheme TEXT NOT NULL,
    atmosphere TEXT NOT NULL,
    motion TEXT NOT NULL,
    updated_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS friends_legacy_archive (
    owner_handle TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (owner_handle, friend_handle_key)
);
