"""Notification contracts, scheduling, delivery and storage parity."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock

import anyio
import httpx
import pytest

import backend.notification_job as job
import backend.routes.notifications as routes
import backend.services.notification_email as email_delivery
from backend.models import CFContest, CFRatingChange, CFSubmission
from backend.services.notifications import NotificationPreferences, NotificationService
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from friend_api_fakes import FriendEnv, account_id, signed_in_client


@pytest.fixture
def notifications(
    friend_env: FriendEnv, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> NotificationService:
    service = NotificationService(SqliteDatabase(str(tmp_path / "auth.db")))
    anyio.run(service.init_db)
    monkeypatch.setattr(routes, "notification_service", service)
    monkeypatch.setattr(job, "notification_service", service)
    return service


def test_preferences_inbox_and_read_are_account_scoped(notifications: NotificationService) -> None:
    with signed_in_client("first@example.com") as first, signed_in_client("second@example.com") as second:
        assert first.get("/api/notifications/preferences").json()["preferences"]["handle"] == ""
        assert first.put("/api/notifications/preferences", json={"handle": "bad handle"}).status_code == 422
        assert first.put("/api/notifications/preferences", json={"handle": "tourist"}).status_code == 200
        assert first.get("/api/notifications/preferences").json()["preferences"]["handle"] == "tourist"
        assert second.get("/api/notifications/preferences").json()["preferences"]["handle"] == ""
        assert first.post("/api/notifications/test").status_code == 200
        assert first.post("/api/notifications/test").status_code == 200
        inbox = first.get("/api/notifications/inbox").json()
        assert inbox["unread"] == 1
        assert second.get("/api/notifications/inbox").json()["items"] == []
        second.post("/api/notifications/read/" + inbox["items"][0]["id"])
        assert first.get("/api/notifications/inbox").json()["unread"] == 1
        first.post("/api/notifications/read")
        assert first.get("/api/notifications/inbox").json()["unread"] == 0


def test_email_requires_configuration_verification_and_opt_in(
    notifications: NotificationService, monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(routes, "email_configured", lambda: False)
    with signed_in_client() as client, signed_in_client("other@example.com") as other:
        assert client.post("/api/notifications/email/request").status_code == 503
        assert client.put("/api/notifications/preferences", json={
            "handle": "tourist", "weekly_summary": True, "weekly_email": True,
        }).status_code == 422
        send = AsyncMock()
        monkeypatch.setattr(routes, "email_configured", lambda: True)
        monkeypatch.setattr(routes, "public_url", lambda: "https://example.com")
        monkeypatch.setattr(routes, "send_email", send)
        assert client.post("/api/notifications/email/request").status_code == 200
        assert send.await_args is not None
        token = str(send.await_args.args[2]).split("notification-verify=")[1]
        assert client.post("/api/notifications/email/request").status_code == 429
        assert other.post("/api/notifications/email/verify", json={"token": token}).status_code == 400
        assert client.post("/api/notifications/email/verify", json={"token": token}).status_code == 200
        assert client.post("/api/notifications/email/verify", json={"token": token}).status_code == 400
        saved = client.put("/api/notifications/preferences", json={
            "handle": "tourist", "weekly_summary": True, "weekly_email": True,
        })
        assert saved.status_code == 200
        assert saved.json()["email_verified"] is True


@pytest.mark.anyio
async def test_notification_storage_matches_d1(tmp_path: Path) -> None:
    async def exercise(service: NotificationService) -> tuple[object, ...]:
        await service.save_preferences("a", NotificationPreferences(handle="tourist"))
        await service.create_event("a", "rating:1", "rating_change", "Rating", "Updated", "/contests")
        await service.create_event("a", "rating:1", "rating_change", "Rating", "Updated", "/contests")
        await service.mark_read("b")
        before = await service.inbox("a")
        await service.mark_read("a")
        after = await service.inbox("a")
        return (await service.preferences("a"), len(before), before[0]["read_at"], after[0]["read_at"] is not None)

    local = NotificationService(SqliteDatabase(str(tmp_path / "local.db")))
    await local.init_db()
    connection = migrated_connection()
    async with d1_environment(connection) as d1:
        assert await exercise(NotificationService(d1)) == await exercise(local)


@pytest.mark.anyio
async def test_scheduled_events_deduplicate_and_respect_preferences(
    notifications: NotificationService, monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = datetime(2026, 12, 21, 19, tzinfo=timezone.utc).timestamp()
    contest = CFContest.model_validate({
        "id": 1, "name": "Round", "type": "CF", "phase": "BEFORE", "frozen": False,
        "duration_seconds": 7200, "start_time_seconds": int(now + 1800), "relative_time_seconds": -1800,
    })
    rating = CFRatingChange.model_validate({
        "contest_id": 2, "contest_name": "Round 2", "handle": "tourist", "rank": 1,
        "rating_update_time_seconds": int(now - 300), "old_rating": 1200, "new_rating": 1250,
    })
    submission = CFSubmission.model_validate({
        "id": 1, "contest_id": 2, "creation_time_seconds": int(now - 86400),
        "relative_time_seconds": 0, "problem": {"index": "A"}, "verdict": "OK",
    })
    monkeypatch.setattr(job.cf_api_service, "get_contests", AsyncMock(return_value=[contest]))
    monkeypatch.setattr(job.cf_api_service, "get_user_rating_history", AsyncMock(return_value=[rating]))
    monkeypatch.setattr(job.cf_api_service, "get_user_submissions", AsyncMock(return_value=[submission]))
    prefs = NotificationPreferences(handle="tourist", weekly_summary=True, new_features=True)
    await notifications.save_preferences("a", prefs)
    await job._contest_reminders(now)
    await job._contest_reminders(now)
    await job._generate("a", prefs, now)
    await job._generate("a", prefs, now)
    inbox = await notifications.inbox("a")
    assert {item["kind"] for item in inbox} == {
        "contest_reminder", "rating_change", "streak_reminder", "weekly_summary", "new_features",
    }
    assert len(inbox) == 5
    await job._generate("b", NotificationPreferences(handle="tourist", contest_reminder=False,
        rating_change=False, streak_reminder=False), now)
    assert await notifications.inbox("b") == []


@pytest.mark.anyio
async def test_email_outbox_retries_and_cancels_on_opt_out(
    notifications: NotificationService, monkeypatch: pytest.MonkeyPatch,
) -> None:
    with signed_in_client() as client:
        owner = account_id(client)
    token = await notifications.request_verification(owner)
    assert token and await notifications.verify_email(owner, token)
    prefs = NotificationPreferences(handle="tourist", weekly_summary=True, weekly_email=True)
    await notifications.save_preferences(owner, prefs)
    await notifications.create_event(owner, "weekly:1", "weekly_summary", "Summary", "Body", "/overview", email=True)
    send = AsyncMock(side_effect=[RuntimeError("offline"), None])
    monkeypatch.setattr(job, "email_configured", lambda: True)
    monkeypatch.setattr(job, "send_email", send)
    await job.deliver_email()
    row = await notifications.database.fetch_one("SELECT * FROM notifications WHERE user_id=?", (owner,))
    assert row and row["email_state"] == "pending" and row["email_attempts"] == 1
    await notifications.database.execute("UPDATE notifications SET next_attempt_at=0 WHERE user_id=?", (owner,))
    await job.deliver_email()
    row = await notifications.database.fetch_one("SELECT * FROM notifications WHERE user_id=?", (owner,))
    assert row and row["email_state"] == "sent"
    assert send.await_args_list[0].args[3] == send.await_args_list[1].args[3]
    await notifications.create_event(owner, "weekly:2", "weekly_summary", "Summary", "Body", "/overview", email=True)
    await notifications.save_preferences(owner, prefs.model_copy(update={"weekly_email": False}))
    await job.deliver_email()
    assert send.await_count == 2


@pytest.mark.anyio
async def test_scheduled_contest_without_email_and_feature_retention(
    notifications: NotificationService, monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = datetime(2026, 12, 21, 19, tzinfo=timezone.utc).timestamp()
    contest = CFContest.model_validate({
        "id": 1, "name": "Round", "type": "CF", "phase": "BEFORE", "frozen": False,
        "duration_seconds": 7200, "start_time_seconds": int(now + 1800), "relative_time_seconds": -1800,
    })
    monkeypatch.setattr(job, "now_seconds", lambda: now)
    monkeypatch.setattr(job, "email_configured", lambda: False)
    monkeypatch.setattr(job.cf_api_service, "get_contests", AsyncMock(return_value=[contest]))
    monkeypatch.setattr(job.cf_api_service, "get_user_rating_history", AsyncMock(return_value=[]))
    monkeypatch.setattr(job.cf_api_service, "get_user_submissions", AsyncMock(return_value=[]))
    await notifications.save_preferences("a", NotificationPreferences(handle="tourist", new_features=True))
    await job.run_notifications()
    assert {item["kind"] for item in await notifications.inbox("a")} == {"contest_reminder", "new_features"}
    await notifications.database.execute("UPDATE notifications SET created_at=?", (now - 91 * 86400,))
    await job.run_notifications()
    assert {item["kind"] for item in await notifications.inbox("a")} == {"new_features"}


@pytest.mark.anyio
async def test_email_transport_contract(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RESEND_API_KEY", "test-key")
    monkeypatch.setenv("NOTIFICATION_FROM_EMAIL", "Tracker <test@example.com>")
    monkeypatch.setenv("NOTIFICATION_PUBLIC_URL", "https://tracker.example.com")
    requests: list[httpx.Request] = []

    def respond(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200 if len(requests) == 1 else 503, json={"id": "test"})

    client = httpx.AsyncClient
    monkeypatch.setattr(email_delivery.httpx, "AsyncClient", lambda **kwargs: client(
        transport=httpx.MockTransport(respond), **kwargs
    ))
    await email_delivery.send_email("reader@example.com", "Summary", "Activity", "weekly/test")
    assert requests[0].headers["Authorization"] == "Bearer test-key"
    assert requests[0].headers["Idempotency-Key"] == "weekly/test"
    assert json.loads(requests[0].content)["to"] == ["reader@example.com"]
    with pytest.raises(email_delivery.EmailDeliveryError) as failure:
        await email_delivery.send_email("reader@example.com", "Summary", "Activity", "weekly/test")
    assert failure.value.status == 503


@pytest.mark.anyio
async def test_inbox_pagination_counts_all_unread(notifications: NotificationService) -> None:
    with signed_in_client() as client:
        owner = account_id(client)
        for index in range(105):
            await notifications.create_event(owner, f"test:{index}", "test", "Test", "Body", "/settings")
        first = client.get("/api/notifications/inbox").json()
        second = client.get("/api/notifications/inbox", params={"offset": first["next_offset"]}).json()
        assert first["unread"] == second["unread"] == 105
        assert len(first["items"]) == 100 and len(second["items"]) == 5
        assert second["next_offset"] is None
        assert not {item["id"] for item in first["items"]} & {item["id"] for item in second["items"]}
        assert client.get("/api/notifications/inbox", params={"offset": -1}).status_code == 422
