"""Account removal and orphan prevention shared by SQLite and D1."""

# Only tables owned by an account belong here. Payment restrictions and disputes
# have no account id and must survive to handle late provider events.
OWNED_TABLES = (
    "sessions", "password_reset_tokens", "saved_handles", "user_preferences", "friends",
    "practice_queue", "practice_activity", "practice_reminder_preferences", "notification_preferences",
    "notifications", "training_sync", "billing_checkouts", "billing_purchases", "billing_limits",
)

_CLEANUP = "\n".join(f"    DELETE FROM {table} WHERE user_id = OLD.id;" for table in OWNED_TABLES)
ACCOUNT_REMOVAL_SCHEMA = (
    f"""CREATE TRIGGER IF NOT EXISTS remove_account_owned_data AFTER DELETE ON users BEGIN
{_CLEANUP}
    DELETE FROM study_challenges WHERE owner_id = OLD.id OR peer_id = OLD.id;
END""",
    *(f"""CREATE TRIGGER IF NOT EXISTS require_account_{table} BEFORE INSERT ON {table}
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END""" for table in OWNED_TABLES),
    """CREATE TRIGGER IF NOT EXISTS require_study_accounts_insert BEFORE INSERT ON study_challenges
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.owner_id)
    OR (NEW.peer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.peer_id)) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END""",
    """CREATE TRIGGER IF NOT EXISTS require_study_account_update BEFORE UPDATE OF peer_id, owner_id ON study_challenges
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.owner_id)
    OR (NEW.peer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.peer_id)) BEGIN
    SELECT RAISE(ABORT, 'account no longer exists');
END""",
)
