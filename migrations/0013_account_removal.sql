-- Remove account-owned data atomically and reject late writes to deleted accounts.

CREATE TRIGGER IF NOT EXISTS remove_account_owned_data AFTER DELETE ON users BEGIN
    DELETE FROM sessions WHERE user_id = OLD.id;
    DELETE FROM password_reset_tokens WHERE user_id = OLD.id;
    DELETE FROM saved_handles WHERE user_id = OLD.id;
    DELETE FROM user_preferences WHERE user_id = OLD.id;
    DELETE FROM friends WHERE user_id = OLD.id;
    DELETE FROM practice_queue WHERE user_id = OLD.id;
    DELETE FROM practice_activity WHERE user_id = OLD.id;
    DELETE FROM practice_reminder_preferences WHERE user_id = OLD.id;
    DELETE FROM notification_preferences WHERE user_id = OLD.id;
    DELETE FROM notifications WHERE user_id = OLD.id;
    DELETE FROM training_sync WHERE user_id = OLD.id;
    DELETE FROM billing_checkouts WHERE user_id = OLD.id;
    DELETE FROM billing_purchases WHERE user_id = OLD.id;
    DELETE FROM billing_limits WHERE user_id = OLD.id;
    DELETE FROM study_challenges WHERE owner_id = OLD.id OR peer_id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS require_account_sessions BEFORE INSERT ON sessions
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_password_reset_tokens BEFORE INSERT ON password_reset_tokens
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_saved_handles BEFORE INSERT ON saved_handles
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_user_preferences BEFORE INSERT ON user_preferences
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_friends BEFORE INSERT ON friends
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_practice_queue BEFORE INSERT ON practice_queue
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_practice_activity BEFORE INSERT ON practice_activity
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_practice_reminder_preferences BEFORE INSERT ON practice_reminder_preferences
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_notification_preferences BEFORE INSERT ON notification_preferences
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_notifications BEFORE INSERT ON notifications
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_training_sync BEFORE INSERT ON training_sync
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_billing_checkouts BEFORE INSERT ON billing_checkouts
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_billing_purchases BEFORE INSERT ON billing_purchases
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_account_billing_limits BEFORE INSERT ON billing_limits
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_study_accounts_insert BEFORE INSERT ON study_challenges
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.owner_id)
    OR (NEW.peer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.peer_id)) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;

CREATE TRIGGER IF NOT EXISTS require_study_account_update BEFORE UPDATE OF peer_id, owner_id ON study_challenges
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.owner_id)
    OR (NEW.peer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.peer_id)) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END;
