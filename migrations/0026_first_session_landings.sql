CREATE TABLE IF NOT EXISTS practice_first_session_landings (
    session_hash TEXT PRIMARY KEY,
    landing_page TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS remove_revoked_first_landing AFTER UPDATE OF revoked ON practice_first_sessions
WHEN NEW.revoked=1 BEGIN
    DELETE FROM practice_first_session_landings WHERE session_hash=NEW.session_hash;
END;
CREATE TRIGGER IF NOT EXISTS remove_expired_first_landing AFTER DELETE ON practice_first_sessions
BEGIN
    DELETE FROM practice_first_session_landings WHERE session_hash=OLD.session_hash;
END;
