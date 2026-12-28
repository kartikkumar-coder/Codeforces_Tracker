CREATE TABLE IF NOT EXISTS product_feedback (
    id INTEGER PRIMARY KEY,
    area TEXT NOT NULL,
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    consent_version INTEGER NOT NULL,
    created_day INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_feedback_day ON product_feedback(created_day);
CREATE TABLE IF NOT EXISTS feedback_rate_windows (
    window_start INTEGER PRIMARY KEY,
    hits INTEGER NOT NULL
);
