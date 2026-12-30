-- Delivery state contains only fixed workflow names and operational timestamps.
CREATE TABLE IF NOT EXISTS workflow_alert_deliveries (
    workflow TEXT NOT NULL CHECK (workflow IN ('operational', 'availability')),
    started_at INTEGER NOT NULL CHECK (started_at >= 0),
    attempts INTEGER NOT NULL CHECK (attempts >= 1),
    next_attempt_at INTEGER NOT NULL CHECK (next_attempt_at >= 0),
    claim_token TEXT,
    sent_at INTEGER,
    PRIMARY KEY (workflow, started_at)
);
