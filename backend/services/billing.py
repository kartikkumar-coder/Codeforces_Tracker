"""Account-scoped, one-time report purchases over SQLite and D1."""
from __future__ import annotations

import re
import secrets
import sys

from backend.config import get_settings
from backend.services.billing_provider import (
    BillingConfig, ProviderError, checkout_url, stripe_request,
)
from backend.services.notifications import now_seconds
from backend.services.practice_report import ReportPreview, report_preview
from backend.services.training_sync import SCHEMA as TRAINING_SCHEMA, TrainingSyncService
from backend.storage import D1Database, Database, SqliteDatabase, Statement

BILLING_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS billing_checkouts (
       token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL,
       expires_at INTEGER NOT NULL, amount INTEGER NOT NULL, live INTEGER NOT NULL CHECK (live IN (0, 1)),
       state TEXT NOT NULL CHECK (state IN ('pending', 'completed', 'expired')),
       session_id TEXT, checkout_url TEXT, UNIQUE(session_id,live))""",
    """CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_pending_user
       ON billing_checkouts(user_id, live) WHERE state = 'pending'""",
    """CREATE TABLE IF NOT EXISTS billing_purchases (
       payment_intent TEXT NOT NULL, user_id TEXT NOT NULL, session_id TEXT NOT NULL,
       amount INTEGER NOT NULL, live INTEGER NOT NULL CHECK (live IN (0, 1)),
       PRIMARY KEY(payment_intent,live), UNIQUE(session_id,live))""",
    """CREATE INDEX IF NOT EXISTS idx_billing_purchase_user ON billing_purchases(user_id, live)""",
    """CREATE TABLE IF NOT EXISTS billing_restrictions (
       payment_intent TEXT NOT NULL, live INTEGER NOT NULL CHECK (live IN (0,1)),
       refunded INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(payment_intent,live))""",
    """CREATE TABLE IF NOT EXISTS billing_disputes (
       dispute_id TEXT NOT NULL, payment_intent TEXT NOT NULL, live INTEGER NOT NULL CHECK (live IN (0,1)),
       blocked INTEGER NOT NULL, updated INTEGER NOT NULL, rank INTEGER NOT NULL, PRIMARY KEY(dispute_id,live))""",
    """CREATE INDEX IF NOT EXISTS idx_billing_dispute_intent ON billing_disputes(payment_intent, live, blocked)""",
    """CREATE TABLE IF NOT EXISTS billing_limits (
       user_id TEXT NOT NULL, action TEXT NOT NULL, window_start INTEGER NOT NULL, hits INTEGER NOT NULL,
       PRIMARY KEY(user_id,action))""",
    """CREATE TRIGGER IF NOT EXISTS remove_billing_on_account_removal AFTER DELETE ON users BEGIN
       DELETE FROM billing_checkouts WHERE user_id = OLD.id;
       DELETE FROM billing_purchases WHERE user_id = OLD.id;
       DELETE FROM billing_limits WHERE user_id = OLD.id;
       END""",
)


class BillingError(Exception):
    """A safe, actionable billing failure."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _identifier(value: object, prefix: str) -> str | None:
    if isinstance(value, str) and re.fullmatch(prefix + r"_[A-Za-z0-9_]{3,250}", value):
        return value
    return None


class BillingService:
    """Only signed provider events or authenticated provider responses grant access."""

    def __init__(self, database: Database | None = None) -> None:
        self.database = database if database is not None else (
            D1Database() if sys.platform == "emscripten" else SqliteDatabase(get_settings().db_path)
        )
        self._ready = False

    async def init_db(self) -> None:
        if not self._ready:
            await self.database.init_schema((TRAINING_SCHEMA, *BILLING_SCHEMA))
            self._ready = True

    async def allow_action(self, user_id: str, action: str, limit: int) -> tuple[bool, int]:
        """Bound provider calls across isolates using an atomic one-minute window."""
        await self.init_db()
        now = int(now_seconds())
        window = now - now % 60
        result = await self.database.execute(
            """INSERT INTO billing_limits(user_id,action,window_start,hits) VALUES (?,?,?,1)
               ON CONFLICT(user_id,action) DO UPDATE SET
               hits=CASE WHEN window_start<>excluded.window_start THEN 1 ELSE hits+1 END,
               window_start=excluded.window_start
               WHERE window_start<>excluded.window_start OR hits<?""",
            (user_id, action, window, limit),
        )
        return result.rowcount > 0, 60 - now % 60

    async def entitled(self, user_id: str, live: bool) -> bool:
        await self.init_db()
        row = await self.database.fetch_one(
            """SELECT p.payment_intent FROM billing_purchases p
               LEFT JOIN billing_restrictions r ON r.payment_intent=p.payment_intent AND r.live=p.live
               WHERE p.user_id=? AND p.live=? AND COALESCE(r.refunded, 0)=0
                 AND NOT EXISTS (SELECT 1 FROM billing_disputes d
                   WHERE d.payment_intent=p.payment_intent AND d.live=p.live AND d.blocked=1) LIMIT 1""", (user_id, int(live)),
        )
        return row is not None

    async def purchase_exists(self, user_id: str, live: bool) -> bool:
        """An unresolved dispute must never invite a second full-price purchase."""
        await self.init_db()
        row = await self.database.fetch_one(
            """SELECT p.payment_intent FROM billing_purchases p
               LEFT JOIN billing_restrictions r ON r.payment_intent=p.payment_intent AND r.live=p.live
               WHERE p.user_id=? AND p.live=? AND COALESCE(r.refunded,0)=0 LIMIT 1""", (user_id, int(live)),
        )
        return row is not None

    async def profiles(self, user_id: str) -> list[str]:
        """List only synchronized profiles belonging to this account."""
        rows = await self.database.fetch_all(
            """SELECT handle_key FROM training_sync WHERE user_id=? AND state_json IS NOT NULL
               ORDER BY handle_key LIMIT 101""", (user_id,),
        )
        return [str(row["handle_key"]) for row in rows]

    async def preview(self, user_id: str, handle: str) -> ReportPreview:
        """Return report evidence and a privacy-safe first-week preview for a synced profile."""
        try:
            snapshot = await TrainingSyncService(self.database).get(user_id, handle)
            if snapshot.state is None:
                raise BillingError(404, "No synced Practice profile found.")
            return report_preview(snapshot.state, int(now_seconds() * 1000))
        except (ValueError, OverflowError) as exc:
            raise BillingError(409, "The synced profile could not be read. Sync it again.") from exc

    async def _require_ready(self, user_id: str, handle: str) -> None:
        try:
            preview = await self.preview(user_id, handle)
        except BillingError as exc:
            raise BillingError(409, "The selected synced profile is unavailable. Preview it again.") from exc
        if not preview["eligible"]:
            raise BillingError(409, "Add a topic goal, due review, recent review or unresolved journal entry before checkout.")

    async def _pending(self, user_id: str, live: bool) -> dict | None:
        row = await self.database.fetch_one(
            """SELECT token, created_at, expires_at, amount, live, session_id, checkout_url
               FROM billing_checkouts WHERE user_id=? AND live=? AND state='pending'""", (user_id, int(live)),
        )
        if row is None:
            return None
        return {key: row[key] for key in
                ("token", "created_at", "expires_at", "amount", "live", "session_id", "checkout_url")}

    async def checkout(self, user_id: str, config: BillingConfig, handle: str) -> str:
        await self.init_db()
        if await self.purchase_exists(user_id, config.live):
            raise BillingError(409, "A previous payment already exists. Check report access or contact the operator.")
        await self._require_ready(user_id, handle)
        for _ in range(2):
            now = int(now_seconds())
            token = secrets.token_hex(24)
            await self.database.execute(
                """INSERT OR IGNORE INTO billing_checkouts
                   (token,user_id,created_at,expires_at,amount,live,state)
                   SELECT ?,?,?,?,?,?,'pending' WHERE NOT EXISTS (
                     SELECT 1 FROM billing_purchases p
                     LEFT JOIN billing_restrictions r ON r.payment_intent=p.payment_intent AND r.live=p.live
                     WHERE p.user_id=? AND p.live=? AND COALESCE(r.refunded,0)=0)""",
                (token, user_id, now, now + 86340, config.amount, int(config.live), user_id, int(config.live)),
            )
            pending = await self._pending(user_id, config.live)
            if pending is None:
                if await self.entitled(user_id, config.live):
                    raise BillingError(409, "Reports are already unlocked.")
                raise BillingError(503, "Checkout is temporarily unavailable. Try again.")
            session_id = _identifier(pending["session_id"], "cs")
            saved_url = checkout_url(pending["checkout_url"])
            if pending["amount"] != config.amount and int(pending["expires_at"]) > now:
                raise BillingError(409, "An earlier checkout is open at a different price. Try again after it expires.")
            if session_id and saved_url and int(pending["expires_at"]) > now:
                await self.confirm(user_id, config)
                if await self.purchase_exists(user_id, config.live):
                    raise BillingError(409, "A previous payment already exists. Refresh report access.")
                if not await self.has_pending(user_id, config.live):
                    continue
                await self._require_ready(user_id, handle)
                return saved_url
            if session_id and int(pending["expires_at"]) <= now:
                await self.confirm(user_id, config)
                if await self.purchase_exists(user_id, config.live):
                    raise BillingError(409, "A previous payment already exists. Refresh report access.")
                if await self.has_pending(user_id, config.live):
                    raise BillingError(503, "Checkout is still being confirmed. Try again later.")
                continue
            if not session_id and int(pending["expires_at"]) + 300 <= now:
                # No URL was returned before the session was saved. The provider's
                # fixed expiry has passed, so this abandoned attempt cannot be paid.
                await self.database.execute(
                    "UPDATE billing_checkouts SET state='expired' WHERE token=? AND state='pending'",
                    (pending["token"],),
                )
                continue
            # Replaying the same request after a lost response uses the same provider key.
            # Stripe retains idempotency keys for at least 24 hours.
            if now - int(pending["created_at"]) >= 22 * 3600:
                raise BillingError(503, "An earlier checkout is expiring. Try again later.")
            token = str(pending["token"])
            fields = {
                "mode": "payment", "payment_method_types[0]": "card",
                "success_url": config.origin + "/pricing?checkout=return",
                "cancel_url": config.origin + "/pricing?checkout=cancel",
                "expires_at": str(pending["expires_at"]),
                "client_reference_id": user_id,
                "metadata[cf_billing_token]": token, "metadata[cf_account_id]": user_id,
                "payment_intent_data[metadata][cf_tracker_report]": "v1",
                "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd",
                "line_items[0][price_data][unit_amount]": str(pending["amount"]),
                "line_items[0][price_data][product_data][name]": "CF Tracker Practice reports",
                "line_items[0][price_data][product_data][description]":
                    "One-time unlock for downloadable reports from your synced Practice profiles.",
            }
            await self._require_ready(user_id, handle)
            session = await stripe_request(config, "POST", "/v1/checkout/sessions", fields, "cf-report-" + token)
            session_id = _identifier(session.get("id"), "cs")
            url = checkout_url(session.get("url"))
            if not session_id or not url or session.get("livemode") is not config.live:
                raise ProviderError
            saved = await self.database.execute(
                """UPDATE billing_checkouts SET session_id=?, checkout_url=?
                   WHERE token=? AND state='pending' AND (session_id IS NULL OR session_id=?)""",
                (session_id, url, token, session_id),
            )
            if saved.rowcount != 1:
                # The account or checkout may have changed while the provider
                # request was in flight. Never redirect to an untracked session.
                raise BillingError(409, "Checkout changed. Refresh report access before continuing.")
            await self._require_ready(user_id, handle)
            return url
        raise BillingError(503, "Checkout is temporarily unavailable. Try again.")

    async def has_pending(self, user_id: str, live: bool) -> bool:
        await self.init_db()
        return await self._pending(user_id, live) is not None

    async def confirm(self, user_id: str, config: BillingConfig) -> None:
        """Recover fulfillment if a signed webhook was delayed or missed."""
        await self.init_db()
        pending = await self._pending(user_id, config.live)
        if not pending:
            return
        session_id = _identifier(pending["session_id"], "cs")
        if not session_id:
            return
        session = await stripe_request(config, "GET", "/v1/checkout/sessions/" + session_id)
        if session.get("id") != session_id or session.get("livemode") is not config.live:
            raise ProviderError
        metadata = session.get("metadata")
        if not isinstance(metadata, dict) or metadata.get("cf_billing_token") != pending["token"] \
                or metadata.get("cf_account_id") != user_id:
            raise ProviderError
        if session.get("status") == "complete":
            await self.apply_checkout(session, config.live)
        elif session.get("status") == "expired":
            await self.database.execute(
                "UPDATE billing_checkouts SET state='expired' WHERE token=? AND state='pending'",
                (pending["token"],),
            )

    async def apply_checkout(self, session: dict, live: bool) -> None:
        """Record a paid, matching session. Redirect parameters never grant access."""
        await self.init_db()
        metadata = session.get("metadata")
        if not isinstance(metadata, dict):
            return
        token, user_id = metadata.get("cf_billing_token"), metadata.get("cf_account_id")
        session_id = _identifier(session.get("id"), "cs")
        intent = _identifier(session.get("payment_intent"), "pi")
        amount = session.get("amount_total")
        if (not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{48}", token)
                or not isinstance(user_id, str) or not session_id or not intent
                or session.get("livemode") is not live or session.get("mode") != "payment"
                or session.get("payment_status") != "paid" or session.get("currency") != "usd"
                or type(amount) is not int):
            return
        await self.database.batch((
            Statement(
                """UPDATE billing_checkouts SET session_id=?
                   WHERE token=? AND user_id=? AND amount=? AND live=?
                     AND (session_id IS NULL OR session_id=?)""",
                (session_id, token, user_id, amount, int(live), session_id),
            ),
            Statement(
                """INSERT OR IGNORE INTO billing_purchases(payment_intent,user_id,session_id,amount,live)
                   SELECT ?,user_id,session_id,amount,live FROM billing_checkouts
                   WHERE token=? AND user_id=? AND session_id=? AND amount=? AND live=?""",
                (intent, token, user_id, session_id, amount, int(live)),
            ),
            Statement(
                """UPDATE billing_checkouts SET state='completed'
                   WHERE token=? AND user_id=? AND session_id=? AND amount=? AND live=?
                     AND EXISTS (SELECT 1 FROM billing_purchases WHERE payment_intent=? AND session_id=? AND live=?)""",
                (token, user_id, session_id, amount, int(live), intent, session_id, int(live)),
            ),
        ))

    async def apply_event(self, event: dict, config: BillingConfig) -> None:
        """Apply snapshot events idempotently, including out-of-order restrictions."""
        await self.init_db()
        live = config.live
        if event.get("livemode") is not live:
            return
        data = event.get("data")
        obj = data.get("object") if isinstance(data, dict) else None
        if not isinstance(obj, dict) or obj.get("livemode") is not live:
            return
        kind = event.get("type")
        if kind in ("charge.refunded", "charge.dispute.created", "charge.dispute.closed"):
            intent = _identifier(obj.get("payment_intent"), "pi")
            if not intent:
                return
            payment = await stripe_request(config, "GET", "/v1/payment_intents/" + intent)
            if payment.get("id") != intent or payment.get("livemode") is not live:
                return
            metadata = payment.get("metadata")
            if not isinstance(metadata, dict) or metadata.get("cf_tracker_report") != "v1":
                # Provider metadata can be edited after fulfillment. A recorded
                # purchase still establishes ownership if that metadata changed.
                purchase = await self.database.fetch_one(
                    "SELECT payment_intent FROM billing_purchases WHERE payment_intent=? AND live=?",
                    (intent, int(live)),
                )
                if purchase is None:
                    return
        if kind in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
            await self.apply_checkout(obj, live)
        elif kind in ("checkout.session.expired", "checkout.session.async_payment_failed"):
            session_id = _identifier(obj.get("id"), "cs")
            if session_id:
                await self.database.execute(
                    "UPDATE billing_checkouts SET state='expired' WHERE session_id=? AND live=? AND state='pending'",
                    (session_id, int(live)),
                )
        elif kind == "charge.refunded":
            intent = _identifier(obj.get("payment_intent"), "pi")
            if intent and obj.get("refunded") is True:
                await self.database.execute(
                    """INSERT INTO billing_restrictions(payment_intent,live,refunded) VALUES (?,?,1)
                       ON CONFLICT(payment_intent,live) DO UPDATE SET refunded=1""", (intent, int(live)),
                )
        elif kind in ("charge.dispute.created", "charge.dispute.closed"):
            intent = _identifier(obj.get("payment_intent"), "pi")
            dispute = _identifier(obj.get("id"), "dp") or _identifier(obj.get("id"), "du")
            created = event.get("created")
            if not intent or not dispute or type(created) is not int or created < 0:
                return
            released = kind == "charge.dispute.closed" and obj.get("status") in ("won", "warning_closed", "prevented")
            rank = 2 if released else 3 if kind == "charge.dispute.closed" else 1
            await self.database.execute(
                """INSERT INTO billing_disputes(dispute_id,payment_intent,live,blocked,updated,rank)
                   VALUES (?,?,?,?,?,?) ON CONFLICT(dispute_id,live) DO UPDATE SET
                   blocked=excluded.blocked, updated=excluded.updated, rank=excluded.rank
                   WHERE excluded.updated>updated OR (excluded.updated=updated AND excluded.rank>rank)""",
                (dispute, intent, int(live), int(not released), created, rank),
            )


billing_service = BillingService()
