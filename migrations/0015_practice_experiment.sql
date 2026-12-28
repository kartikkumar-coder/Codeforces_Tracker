CREATE TABLE IF NOT EXISTS practice_experiment_runs (
    id TEXT PRIMARY KEY,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS practice_experiment_sessions (
    token_hash TEXT PRIMARY KEY,
    experiment_id TEXT NOT NULL,
    arm TEXT CHECK (arm IN ('control', 'variant') OR arm IS NULL),
    assigned_at INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    confusing INTEGER NOT NULL DEFAULT 0 CHECK (confusing IN (0, 1)),
    revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1))
);
CREATE INDEX IF NOT EXISTS idx_practice_experiment_cohort
    ON practice_experiment_sessions(experiment_id, assigned_at);
CREATE TABLE IF NOT EXISTS practice_experiment_windows (
    window_start INTEGER PRIMARY KEY,
    hits INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS practice_experiment_event_windows (
    window_start INTEGER PRIMARY KEY,
    hits INTEGER NOT NULL
);
