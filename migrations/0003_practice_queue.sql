CREATE TABLE IF NOT EXISTS practice_queue (
    user_id TEXT NOT NULL,
    handle_key TEXT NOT NULL,
    contest_id INTEGER NOT NULL,
    problem_index TEXT NOT NULL,
    name TEXT NOT NULL,
    solved INTEGER NOT NULL DEFAULT 0,
    saved_at REAL,
    solved_at REAL,
    PRIMARY KEY (user_id, handle_key, contest_id, problem_index)
);
