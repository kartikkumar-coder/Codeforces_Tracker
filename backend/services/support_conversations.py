"""Account-scoped support conversations over SQLite and D1."""
from __future__ import annotations

import hashlib
import json
from uuid import uuid4

from backend.services.auth import AuthService, auth_service
from backend.services.notifications import SCHEMA as NOTIFICATION_SCHEMA, now_seconds
from backend.services.support_schema import SUPPORT_SCHEMA
from backend.storage import D1Database, Database, Row, Statement, row_as_int

RETENTION_SECONDS = 90 * 86400
CLEANUP_BATCH = 25
MAX_OPEN = 10
MAX_TOTAL = 100
MAX_MESSAGES = 100
NEW_PER_HOUR = 5
MESSAGES_PER_HOUR = 30
PAGE_SIZE = 100
NEEDS_REPLY = """CASE WHEN c.status='open' AND
    (SELECT m.author FROM support_messages m WHERE m.conversation_id=c.id ORDER BY m.position DESC LIMIT 1)='user'
    THEN 1 ELSE 0 END"""


class SupportError(Exception):
    """A safe, actionable support API error."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _summary(row: Row, admin: bool) -> dict[str, object]:
    result: dict[str, object] = {
        "id": str(row["id"]), "category": str(row["category"]), "subject": str(row["subject"]),
        "status": str(row["status"]), "revision": row_as_int(row, "revision"),
        "updatedAt": row_as_int(row, "updated_at"),
    }
    if admin:
        result["accountId"] = str(row["user_id"])
        result["needsReply"] = bool(row_as_int(row, "needs_reply"))
    return result


def _scope(actor: str, admin: bool) -> tuple[str, tuple[str, ...]]:
    if admin:
        return "EXISTS (SELECT 1 FROM users WHERE id=? AND is_admin=1)", (actor,)
    return "c.user_id=?", (actor,)


async def prune_support_conversations(db: Database, now: int) -> int:
    """Delete at most one batch of expired closed conversations."""
    result = await db.execute(
        """DELETE FROM support_conversations WHERE id IN (
           SELECT id FROM support_conversations WHERE status='closed' AND updated_at<?
           ORDER BY updated_at, id LIMIT ?)""",
        (now - RETENTION_SECONDS, CLEANUP_BATCH),
    )
    return result.rowcount


class SupportService:
    """Serialize conditional mutations in database batches, including on D1."""

    def __init__(self, auth: AuthService | None = None) -> None:
        self._auth = auth

    @property
    def database(self) -> Database:
        return (self._auth or auth_service).database

    async def init_db(self) -> None:
        """Initialize native storage at startup; D1 is managed by migrations."""
        db = self.database
        if not isinstance(db, D1Database):
            await db.init_schema((*NOTIFICATION_SCHEMA, *SUPPORT_SCHEMA))

    async def list(
        self, actor: str, admin: bool = False, offset: int = 0, needs_reply: bool | None = None,
    ) -> list[dict[str, object]]:
        scope, params = _scope(actor, admin)
        filter_sql = f" AND ({NEEDS_REPLY})=?" if admin and needs_reply is not None else ""
        filter_params = (int(needs_reply),) if admin and needs_reply is not None else ()
        rows = await self.database.fetch_all(
            f"""SELECT c.*, {NEEDS_REPLY} AS needs_reply FROM support_conversations c WHERE {scope}{filter_sql}
                ORDER BY c.updated_at DESC, c.id DESC LIMIT ? OFFSET ?""",
            (*params, *filter_params, PAGE_SIZE, offset),
        )
        return [_summary(row, admin) for row in rows]

    async def _row(self, conversation: str, actor: str, admin: bool) -> Row:
        scope, params = _scope(actor, admin)
        row = await self.database.fetch_one(
            f"SELECT c.*, {NEEDS_REPLY} AS needs_reply FROM support_conversations c WHERE c.id=? AND {scope}",
            (conversation, *params),
        )
        if row is None:
            raise SupportError(404, "Conversation not found.")
        return row

    async def detail(self, conversation: str, actor: str, admin: bool = False) -> dict[str, object]:
        scope, params = _scope(actor, admin)
        # One statement keeps the revision, triage state and messages in the
        # same SQLite/D1 snapshot even when another request replies or closes.
        rows = await self.database.fetch_all(
            f"""SELECT c.*, {NEEDS_REPLY} AS needs_reply, m.id AS message_id,
                       m.author AS message_author, m.message AS message_text, m.created_at AS message_created_at
                FROM support_conversations c LEFT JOIN support_messages m ON m.conversation_id=c.id
                WHERE c.id=? AND {scope} ORDER BY m.position LIMIT ?""", (conversation, *params, MAX_MESSAGES),
        )
        if not rows:
            raise SupportError(404, "Conversation not found.")
        return {**_summary(rows[0], admin), "messages": [
            {"id": str(item["message_id"]), "author": str(item["message_author"]), "message": str(item["message_text"]),
             "createdAt": row_as_int(item, "message_created_at")} for item in rows if item["message_id"] is not None
        ]}

    async def create(self, actor: str, request_id: str, category: str, subject: str, message: str) -> dict[str, object]:
        db = self.database
        now = int(now_seconds())
        conversation, message_id = str(uuid4()), str(uuid4())
        fingerprint = hashlib.sha256(json.dumps(
            [category, subject, message], ensure_ascii=False, separators=(",", ":"),
        ).encode()).hexdigest()
        statements = [
            Statement(
                """INSERT INTO support_conversations
                   (id,user_id,creation_request_id,creation_hash,category,subject,status,revision,created_at,updated_at)
                   SELECT ?,?,?,?, ?,?,'open',1,?,? FROM users WHERE id=?
                   AND (SELECT COUNT(*) FROM support_conversations WHERE user_id=?)<?
                   AND (SELECT COUNT(*) FROM support_conversations WHERE user_id=? AND status='open')<?
                   AND (SELECT COUNT(*) FROM support_conversations WHERE user_id=? AND created_at>?)<?
                   AND (SELECT COUNT(*) FROM support_messages m JOIN support_conversations c
                        ON c.id=m.conversation_id WHERE c.user_id=? AND m.author='user' AND m.created_at>?)<?
                   ON CONFLICT(user_id,creation_request_id) DO NOTHING""",
                (conversation, actor, request_id, fingerprint, category, subject, now, now, actor,
                 actor, MAX_TOTAL, actor, MAX_OPEN, actor, now - 3600, NEW_PER_HOUR,
                 actor, now - 3600, MESSAGES_PER_HOUR),
            ),
            Statement(
                """INSERT INTO support_messages(id,conversation_id,request_id,author,message,position,created_at)
                   SELECT ?,id,?,'user',?,1,? FROM support_conversations
                   WHERE id=? AND user_id=? AND creation_request_id=? AND creation_hash=?""",
                (message_id, request_id, message, now, conversation, actor, request_id, fingerprint),
            ),
        ]
        results = await db.batch(statements)
        if not results[0].rowcount:
            existing = await db.fetch_one(
                "SELECT id,creation_hash FROM support_conversations WHERE user_id=? AND creation_request_id=?",
                (actor, request_id),
            )
            if existing is None:
                raise SupportError(429, "Support conversation limit reached. Try again later.")
            if existing["creation_hash"] != fingerprint:
                raise SupportError(409, "This request ID was already used for a different conversation.")
            conversation = str(existing["id"])
        return await self.detail(conversation, actor)

    async def add_message(
        self, conversation: str, actor: str, request_id: str, message: str, revision: int, admin: bool = False,
    ) -> dict[str, object]:
        db = self.database
        scope, params = _scope(actor, admin)
        author = "support" if admin else "user"
        now, message_id = int(now_seconds()), str(uuid4())
        # A user's rate limit includes initial messages. Admin replies have the per-conversation cap.
        rate = "" if admin else """AND (SELECT COUNT(*) FROM support_messages m JOIN support_conversations owned
            ON owned.id=m.conversation_id WHERE owned.user_id=c.user_id AND m.author='user' AND m.created_at>?)<?"""
        rate_params: tuple[int, ...] = () if admin else (now - 3600, MESSAGES_PER_HOUR)
        statements = [
            Statement(
                f"""INSERT INTO support_messages(id,conversation_id,request_id,author,message,position,created_at)
                    SELECT ?,c.id,?,?,?,(SELECT COUNT(*)+1 FROM support_messages WHERE conversation_id=c.id),?
                    FROM support_conversations c WHERE c.id=? AND {scope} AND c.status='open' AND c.revision=?
                    AND (SELECT COUNT(*) FROM support_messages WHERE conversation_id=c.id)<?
                    {rate} ON CONFLICT(conversation_id,request_id) DO NOTHING""",
                (message_id, request_id, author, message, now, conversation, *params, revision,
                 MAX_MESSAGES, *rate_params),
            ),
            Statement(
                """UPDATE support_conversations SET revision=revision+1,updated_at=?
                   WHERE id=? AND EXISTS (SELECT 1 FROM support_messages WHERE id=?)""",
                (now, conversation, message_id),
            ),
        ]
        if admin:
            # The generated message ID exists only when this attempt inserted a
            # new reply. Retried requests cannot create a second notification.
            statements.append(Statement(
                """INSERT INTO notifications(id,user_id,kind,title,body,href,created_at,email_state)
                   SELECT ?,c.user_id,'support_reply','Support replied',
                          'A reply is available in your support conversation.','/support',?,'none'
                   FROM support_messages m JOIN support_conversations c ON c.id=m.conversation_id
                   WHERE m.id=? ON CONFLICT(id) DO NOTHING""",
                ("support-reply:" + message_id, now, message_id),
            ))
        results = await db.batch(statements)
        if not results[0].rowcount:
            row = await self._row(conversation, actor, admin)
            existing = await db.fetch_one(
                "SELECT author,message FROM support_messages WHERE conversation_id=? AND request_id=?",
                (conversation, request_id),
            )
            if existing is not None:
                if existing["author"] != author or existing["message"] != message:
                    raise SupportError(409, "This request ID was already used for a different message.")
            elif row["status"] != "open" or row_as_int(row, "revision") != revision:
                raise SupportError(409, "Conversation changed. Refresh before replying.")
            else:
                raise SupportError(429, "Support message limit reached. Try again later.")
        return await self.detail(conversation, actor, admin)

    async def close(self, conversation: str, actor: str, revision: int, admin: bool = False) -> dict[str, object]:
        db = self.database
        scope, params = _scope(actor, admin)
        result = await db.execute(
            f"""UPDATE support_conversations AS c SET status='closed',revision=revision+1,updated_at=?
                WHERE c.id=? AND {scope} AND c.status='open' AND c.revision=?""",
            (int(now_seconds()), conversation, *params, revision),
        )
        if not result.rowcount:
            row = await self._row(conversation, actor, admin)
            if row["status"] != "closed":
                raise SupportError(409, "Conversation changed. Refresh before closing.")
        return await self.detail(conversation, actor, admin)


support_service = SupportService()
