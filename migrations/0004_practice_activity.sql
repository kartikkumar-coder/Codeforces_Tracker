CREATE TABLE IF NOT EXISTS practice_activity (
 user_id TEXT NOT NULL, handle_key TEXT NOT NULL, contest_id INTEGER NOT NULL,
 problem_index TEXT NOT NULL, kind TEXT NOT NULL, occurred_at REAL NOT NULL,
 PRIMARY KEY(user_id, handle_key, contest_id, problem_index, kind)
);

CREATE TRIGGER IF NOT EXISTS practice_activity_insert AFTER INSERT ON practice_queue
BEGIN
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'saved', NEW.saved_at
 WHERE NEW.saved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'solved', NEW.solved_at
 WHERE NEW.solved = 1 AND NEW.solved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
END;

CREATE TRIGGER IF NOT EXISTS practice_activity_update AFTER UPDATE ON practice_queue
BEGIN
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'saved', NEW.saved_at
 WHERE NEW.saved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'solved', NEW.solved_at
 WHERE NEW.solved = 1 AND NEW.solved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
END;

INSERT OR IGNORE INTO practice_activity SELECT user_id, handle_key, contest_id, problem_index, 'saved', saved_at FROM practice_queue WHERE saved_at IS NOT NULL;

INSERT OR IGNORE INTO practice_activity SELECT user_id, handle_key, contest_id, problem_index, 'solved', solved_at FROM practice_queue WHERE solved = 1 AND solved_at IS NOT NULL;
