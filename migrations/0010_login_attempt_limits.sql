CREATE TABLE IF NOT EXISTS login_attempt_limits (
    bucket TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    hits INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempt_limits_window ON login_attempt_limits(window_start);
