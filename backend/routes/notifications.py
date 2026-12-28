"""Authenticated notification settings and inbox endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from backend.middleware import CurrentSession, require_user
from backend.services.notification_email import email_configured, public_url, send_email
from backend.services.notifications import NotificationPreferences, notification_service, now_seconds

router = APIRouter(prefix="/notifications", tags=["notifications"])
PRIVATE = {"Cache-Control": "no-store", "Vary": "Cookie"}


def notification_account(request: Request, current: CurrentSession = Depends(require_user)) -> CurrentSession:
    """Reject requests from a form or inbox belonging to a previous account."""
    if request.headers.get("x-notification-account") != current.account.id:
        raise HTTPException(412, "Account changed. Refresh and try again.", headers=PRIVATE)
    return current


class VerificationToken(BaseModel):
    token: str = Field(min_length=20, max_length=128)


async def _settings(user_id: str) -> dict[str, object]:
    return {
        "preferences": (await notification_service.preferences(user_id)).model_dump(),
        "email_available": email_configured(),
        "email_verified": await notification_service.email_verified(user_id),
        "email_failures": await notification_service.email_failures(user_id),
    }


@router.get("/preferences")
async def get_preferences(response: Response, current: CurrentSession = Depends(notification_account)) -> dict[str, object]:
    response.headers["Cache-Control"] = "no-store"
    return await _settings(current.account.id)


@router.put("/preferences")
async def save_preferences(
    prefs: NotificationPreferences, current: CurrentSession = Depends(notification_account),
) -> dict[str, object]:
    if prefs.weekly_email and not prefs.weekly_summary:
        raise HTTPException(422, "Enable weekly summaries before weekly email.")
    if prefs.weekly_email and (
        not email_configured() or not await notification_service.email_verified(current.account.id)
    ):
        raise HTTPException(422, "Verify your email and configure email delivery first.")
    if not prefs.handle and (prefs.contest_reminder or prefs.rating_change or
                             prefs.streak_reminder or prefs.weekly_summary):
        raise HTTPException(422, "Enter a Codeforces handle for activity notifications.")
    await notification_service.save_preferences(current.account.id, prefs)
    return await _settings(current.account.id)


@router.get("/inbox")
async def inbox(
    response: Response, offset: int = Query(0, ge=0), current: CurrentSession = Depends(notification_account),
) -> dict[str, object]:
    response.headers["Cache-Control"] = "no-store"
    items = await notification_service.inbox(current.account.id, offset, 101)
    return {"items": items[:100], "unread": await notification_service.unread_count(current.account.id),
            "next_offset": offset + 100 if len(items) > 100 else None}


@router.post("/read")
async def read_all(current: CurrentSession = Depends(notification_account)) -> dict[str, bool]:
    await notification_service.mark_read(current.account.id)
    return {"success": True}


@router.post("/read/{event_id}")
async def read_one(event_id: str, current: CurrentSession = Depends(notification_account)) -> dict[str, bool]:
    await notification_service.mark_read(current.account.id, event_id)
    return {"success": True}


@router.post("/test")
async def test_notification(current: CurrentSession = Depends(notification_account)) -> dict[str, bool]:
    minute = int(now_seconds() // 60)
    await notification_service.create_event(
        current.account.id, f"test:{minute}", "test", "Test notification",
        "Your in-app notifications are working.", "/settings",
    )
    return {"success": True}


@router.post("/email/request")
async def request_email(current: CurrentSession = Depends(notification_account)) -> dict[str, bool]:
    if not email_configured():
        raise HTTPException(503, "Email delivery has not been configured.")
    token = await notification_service.request_verification(current.account.id)
    if token is None:
        raise HTTPException(429, "Email is already verified or a verification was requested within the last hour.")
    link = public_url() + "/settings#notification-verify=" + token
    try:
        await send_email(current.account.email, "Verify CF Tracker notification email",
                         "Open this link to confirm weekly summary delivery:\n" + link,
                         "verify/" + token)
    except Exception as exc:
        await notification_service.cancel_verification(current.account.id)
        raise HTTPException(503, "Could not send the verification email. Try again later.") from exc
    return {"success": True}


@router.post("/email/verify")
async def verify_email(payload: VerificationToken, current: CurrentSession = Depends(notification_account)) -> dict[str, object]:
    if not await notification_service.verify_email(current.account.id, payload.token):
        raise HTTPException(400, "This verification link has expired or was already used.")
    return {"success": True}


@router.post("/email/retry")
async def retry_email(current: CurrentSession = Depends(notification_account)) -> dict[str, bool]:
    prefs = await notification_service.preferences(current.account.id)
    if not email_configured() or not prefs.weekly_email or not await notification_service.email_verified(current.account.id):
        raise HTTPException(409, "Enable verified weekly email delivery before retrying.")
    await notification_service.retry_email(current.account.id)
    return {"success": True}
