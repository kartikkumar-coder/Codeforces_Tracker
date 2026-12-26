-- Revisions remain after deletion so older devices cannot recreate deleted data.
CREATE TABLE IF NOT EXISTS training_sync (
    user_id TEXT NOT NULL,
    handle_key TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    state_json TEXT,
    PRIMARY KEY (user_id, handle_key)
);
