CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT PRIMARY KEY,
    handle TEXT NOT NULL DEFAULT '',
    contest_reminder INTEGER NOT NULL DEFAULT 1,
    rating_change INTEGER NOT NULL DEFAULT 1,
    streak_reminder INTEGER NOT NULL DEFAULT 1,
    weekly_summary INTEGER NOT NULL DEFAULT 0,
    weekly_email INTEGER NOT NULL DEFAULT 0,
    new_features INTEGER NOT NULL DEFAULT 0,
    reminder_hour INTEGER NOT NULL DEFAULT 18,
    updated_at REAL NOT NULL,
    email_verified_at REAL,
    verification_hash TEXT,
    verification_expires REAL,
    verification_requested_at REAL
);
CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    href TEXT NOT NULL,
    created_at REAL NOT NULL,
    read_at REAL,
    email_state TEXT NOT NULL DEFAULT 'none',
    email_attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_notifications_owner ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_email ON notifications(email_state, next_attempt_at);
CREATE TABLE IF NOT EXISTS notification_scan (
    id INTEGER PRIMARY KEY,
    cursor TEXT NOT NULL DEFAULT ''
);
