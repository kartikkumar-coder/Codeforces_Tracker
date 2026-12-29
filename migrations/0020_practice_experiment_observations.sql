CREATE TABLE IF NOT EXISTS practice_experiment_observations (
    token_hash TEXT PRIMARY KEY,
    exposed INTEGER NOT NULL DEFAULT 0 CHECK (exposed IN (0, 1)),
    started INTEGER NOT NULL DEFAULT 0 CHECK (started IN (0, 1))
);
