"""Native schema for operational schedule monitoring. D1 uses migrations."""

WORKFLOW_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS workflow_heartbeats (
       workflow TEXT PRIMARY KEY CHECK (workflow IN ('operational', 'availability')),
       scheduled_at INTEGER NOT NULL CHECK (scheduled_at >= 0))""",
    """CREATE TABLE IF NOT EXISTS workflow_watch_state (
       workflow TEXT PRIMARY KEY CHECK (workflow IN ('operational', 'availability')),
       observed_at INTEGER NOT NULL CHECK (observed_at >= 0),
       outcome TEXT NOT NULL CHECK (outcome IN ('fresh', 'overdue', 'unavailable')))""",
    """CREATE TABLE IF NOT EXISTS workflow_incidents (
       workflow TEXT NOT NULL CHECK (workflow IN ('operational', 'availability')),
       started_at INTEGER NOT NULL CHECK (started_at >= 0),
       initial_outcome TEXT NOT NULL CHECK (initial_outcome IN ('overdue', 'unavailable')),
       recovered_at INTEGER CHECK (recovered_at IS NULL OR recovered_at >= started_at),
       PRIMARY KEY (workflow, started_at))""",
    """CREATE UNIQUE INDEX IF NOT EXISTS idx_workflow_incident_open
       ON workflow_incidents(workflow) WHERE recovered_at IS NULL""",
    """CREATE INDEX IF NOT EXISTS idx_workflow_incident_time ON workflow_incidents(started_at DESC)""",
    """CREATE INDEX IF NOT EXISTS idx_workflow_incident_recovered
       ON workflow_incidents(recovered_at) WHERE recovered_at IS NOT NULL""",
    """CREATE TABLE IF NOT EXISTS workflow_alert_deliveries (
    workflow TEXT NOT NULL CHECK (workflow IN ('operational', 'availability')),
    started_at INTEGER NOT NULL CHECK (started_at >= 0),
    attempts INTEGER NOT NULL CHECK (attempts >= 1),
    next_attempt_at INTEGER NOT NULL CHECK (next_attempt_at >= 0),
    claim_token TEXT,
    sent_at INTEGER,
    PRIMARY KEY (workflow, started_at)
);""",
)
