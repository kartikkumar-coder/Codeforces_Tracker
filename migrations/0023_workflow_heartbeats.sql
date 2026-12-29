-- Operational schedule markers only. No account data is stored here.
CREATE TABLE IF NOT EXISTS workflow_heartbeats (
    workflow TEXT PRIMARY KEY CHECK (workflow IN ('operational', 'availability')),
    scheduled_at INTEGER NOT NULL CHECK (scheduled_at >= 0)
);
