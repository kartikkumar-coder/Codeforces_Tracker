"""Portable support storage and account-lifecycle guards."""

SUPPORT_TRIGGER_NAMES = (
    "remove_support_on_account_removal", "remove_support_messages_on_conversation_removal",
    "require_support_conversation_account", "require_support_message_account",
)

SUPPORT_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS support_conversations (
       id TEXT PRIMARY KEY, user_id TEXT NOT NULL, creation_request_id TEXT NOT NULL,
       creation_hash TEXT NOT NULL, category TEXT NOT NULL CHECK(category IN ('account','practice','payment','other')),
       subject TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('open','closed')),
       revision INTEGER NOT NULL CHECK(revision>0), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
       UNIQUE(user_id,creation_request_id))""",
    """CREATE INDEX IF NOT EXISTS idx_support_owner_updated
       ON support_conversations(user_id,updated_at DESC)""",
    """CREATE INDEX IF NOT EXISTS idx_support_closed
       ON support_conversations(status,updated_at)""",
    """CREATE INDEX IF NOT EXISTS idx_support_updated
       ON support_conversations(updated_at DESC,id DESC)""",
    """CREATE TABLE IF NOT EXISTS support_messages (
       id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, request_id TEXT NOT NULL,
       author TEXT NOT NULL CHECK(author IN ('user','support')), message TEXT NOT NULL,
       position INTEGER NOT NULL CHECK(position>0), created_at INTEGER NOT NULL,
       UNIQUE(conversation_id,request_id), UNIQUE(conversation_id,position))""",
    """CREATE INDEX IF NOT EXISTS idx_support_message_created
       ON support_messages(conversation_id,created_at)""",
    """CREATE TRIGGER IF NOT EXISTS remove_support_on_account_removal AFTER DELETE ON users BEGIN
       DELETE FROM support_conversations WHERE user_id=OLD.id;
    END""",
    """CREATE TRIGGER IF NOT EXISTS remove_support_messages_on_conversation_removal
       AFTER DELETE ON support_conversations BEGIN
       DELETE FROM support_messages WHERE conversation_id=OLD.id;
    END""",
    """CREATE TRIGGER IF NOT EXISTS require_support_conversation_account BEFORE INSERT ON support_conversations
       WHEN NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.user_id) BEGIN
       SELECT RAISE(ABORT, 'account no longer exists'); END""",
    """CREATE TRIGGER IF NOT EXISTS require_support_message_account BEFORE INSERT ON support_messages
       WHEN NOT EXISTS (SELECT 1 FROM support_conversations c JOIN users u ON u.id=c.user_id
                        WHERE c.id=NEW.conversation_id) BEGIN
       SELECT RAISE(ABORT, 'conversation no longer exists'); END""",
)
