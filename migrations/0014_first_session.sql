CREATE TABLE IF NOT EXISTS practice_first_sessions (
    session_hash TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1))
);
CREATE INDEX IF NOT EXISTS idx_practice_first_sessions_start ON practice_first_sessions(started_at);
CREATE TABLE IF NOT EXISTS practice_measurement_windows (
    window_start INTEGER PRIMARY KEY,
    hits INTEGER NOT NULL
);
