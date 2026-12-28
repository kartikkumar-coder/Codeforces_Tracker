-- Anonymous, short-lived receipts make retries safe after a lost response.
CREATE TABLE IF NOT EXISTS feedback_receipts (
    token_hash TEXT PRIMARY KEY,
    payload_mac TEXT NOT NULL,
    operation_id TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_receipts_created ON feedback_receipts(created_at);
