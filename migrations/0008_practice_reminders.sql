CREATE TABLE IF NOT EXISTS practice_reminder_preferences (
    user_id TEXT PRIMARY KEY REFERENCES notification_preferences(user_id) ON DELETE CASCADE,
    enabled INTEGER NOT NULL DEFAULT 0,
    time_zone TEXT NOT NULL DEFAULT 'UTC',
    reminder_hour INTEGER NOT NULL DEFAULT 18,
    quiet_start INTEGER NOT NULL DEFAULT 22,
    quiet_end INTEGER NOT NULL DEFAULT 8
);
