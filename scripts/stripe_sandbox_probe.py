"""Opt-in Stripe test-mode checkout probe using a temporary local database."""
from __future__ import annotations

import argparse
import asyncio
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx

from backend.services.auth import USERS_SCHEMA_SQL
from backend.services.billing import BillingService
from backend.services.billing_provider import BillingConfig
from backend.services.training_sync import TrainingSyncService
from backend.storage import SqliteDatabase


class ProbeError(Exception):
    """A fixed, non-sensitive probe failure."""


def is_test_key(value: str) -> bool:
    """Accept only a Stripe secret test key, never a live or publishable key."""
    return bool(re.fullmatch(r"sk_test_[A-Za-z0-9]{16,200}", value))


async def expire_session(config: BillingConfig, session_id: str) -> None:
    """Expire only a verified test checkout on Stripe's fixed API host."""
    if config.live or not is_test_key(config.secret_key) or not re.fullmatch(r"cs_test_[A-Za-z0-9]{1,250}", session_id):
        raise ProbeError("Invalid test session or key.")
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            response = await client.post(
                "https://api.stripe.com/v1/checkout/sessions/" + session_id + "/expire",
                headers={"Authorization": "Bearer " + config.secret_key,
                         "Idempotency-Key": "cf-probe-expire-" + session_id},
            )
            data = response.json() if response.status_code == 200 else None
        if not isinstance(data, dict) or data.get("id") != session_id or data.get("livemode") is not False or data.get("status") != "expired":
            raise ProbeError("Test checkout could not be expired.")
    except (httpx.HTTPError, ValueError):
        raise ProbeError("Test checkout could not be expired.") from None


async def run_probe(key: str) -> None:
    """Create, reuse and expire a test checkout with a fictional local account."""
    if not is_test_key(key):
        raise ProbeError("A Stripe test secret key is required.")
    config = BillingConfig(key, "whsec_local_probe", "https://example.com", 499, False)
    with TemporaryDirectory(prefix="cf-stripe-test-") as directory:
        database = SqliteDatabase(str(Path(directory) / "probe.db"))
        await database.init_schema((USERS_SCHEMA_SQL,))
        await database.execute(
            "INSERT INTO users(id,email,password_hash,created_at) VALUES (?,?,?,?)",
            ("probe", "probe@example.test", "unused-fixture-hash", 1),
        )
        await TrainingSyncService(database).replace("probe", "ProbeLearner", {
            "version": 1, "training": {"version": 1, "minutes": 60, "cards": [],
            "dismissed": [], "journal": [], "plan": None}, "target": None, "adaptive": False,
            "goal": {"kind": "topic", "rating": None, "topicId": "graphs",
                     "weeklyMinutes": 120, "updatedAt": 1},
        }, 0)
        service = BillingService(database)
        await service.init_db()
        stage = "creation"
        try:
            first = await service.checkout("probe", config, "ProbeLearner")
            stage = "reuse"
            second = await service.checkout("probe", config, "ProbeLearner")
            if first != second or await service.entitled("probe", False):
                raise ProbeError("Test checkout reuse or entitlement check failed.")
        except Exception:
            raise ProbeError("Test checkout " + stage + " failed.") from None
        finally:
            row = await database.fetch_one("SELECT session_id FROM billing_checkouts WHERE user_id=? AND live=0", ("probe",))
            session_id = row["session_id"] if row is not None else None
            if isinstance(session_id, str):
                await expire_session(config, session_id)
        if not isinstance(session_id, str):
            raise ProbeError("Test checkout was not recorded.")
        try:
            await service.confirm("probe", config)
            if await service.has_pending("probe", False) or await service.entitled("probe", False):
                raise ProbeError("Test checkout expiry was not reflected locally.")
        except Exception:
            raise ProbeError("Test checkout confirmation failed.") from None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute-test", action="store_true", help="Create and expire a Stripe test checkout")
    args = parser.parse_args()
    if not args.execute_test:
        parser.error("Pass --execute-test to authorize creating a test checkout.")
    key = os.getenv("STRIPE_TEST_SECRET_KEY", "")
    if not is_test_key(key):
        print("FAIL: STRIPE_TEST_SECRET_KEY must be a Stripe test secret key.")
        return 1
    try:
        asyncio.run(run_probe(key))
    except Exception as exc:
        message = str(exc) if isinstance(exc, ProbeError) else "Test probe failed."
        print("FAIL: " + message)
        print("A test session without a recorded response may remain until its automatic expiry.")
        return 1
    print("PASS: Stripe test checkout created, reused, expired and confirmed without entitlement.")
    print("This does not verify hosted payment, webhook delivery, refunds or disputes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
