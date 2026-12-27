"""SQLite initialization statements matching migration 0009."""

PEER_STUDY_SCHEMA = (
    """
CREATE TABLE IF NOT EXISTS study_challenges (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    owner_friend_key TEXT NOT NULL,
    topic_id TEXT NOT NULL,
    owner_target INTEGER NOT NULL CHECK (owner_target BETWEEN 1 AND 20),
    owner_completed INTEGER NOT NULL CHECK (owner_completed BETWEEN 0 AND owner_target),
    invite_hash TEXT UNIQUE,
    invite_expires INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    peer_id TEXT,
    peer_friend_key TEXT,
    peer_target INTEGER CHECK (peer_target BETWEEN 1 AND 20),
    peer_completed INTEGER CHECK (peer_completed BETWEEN 0 AND peer_target),
    CHECK (peer_id IS NULL OR peer_id <> owner_id)
);
""",
    """
CREATE INDEX IF NOT EXISTS idx_study_challenges_owner ON study_challenges(owner_id);
""",
    """
CREATE INDEX IF NOT EXISTS idx_study_challenges_peer ON study_challenges(peer_id);
""",
    """
CREATE TRIGGER IF NOT EXISTS revoke_study_on_friend_removal
AFTER DELETE ON friends BEGIN
    DELETE FROM study_challenges
    WHERE (owner_id = OLD.user_id AND owner_friend_key = OLD.friend_handle_key)
       OR (peer_id = OLD.user_id AND peer_friend_key = OLD.friend_handle_key);
END;
""",
    """
CREATE TRIGGER IF NOT EXISTS revoke_study_on_account_removal
AFTER DELETE ON users BEGIN
    DELETE FROM study_challenges WHERE owner_id = OLD.id OR peer_id = OLD.id;
END;
""",
)
