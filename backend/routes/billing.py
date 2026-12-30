"""Optional hosted checkout and private Practice report downloads."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.middleware import CurrentSession, require_user
from backend.services.billing import BillingError, billing_service
from backend.services.billing_provider import (
    BillingConfig, ProviderError, billing_config, billing_policy_urls, checkout_enabled, verify_webhook,
)
from backend.services.notifications import now_seconds
from backend.services.practice_report import practice_calendar, practice_report
from backend.services.training_sync import TrainingSnapshot, TrainingSyncService

router = APIRouter(prefix="/billing", tags=["Practice reports"])
PRIVATE = {"Cache-Control": "no-store", "Vary": "Cookie"}


class CheckoutRequest(BaseModel):
    """The terms and profile explicitly selected in the offer shown to the user."""

    model_config = ConfigDict(extra="forbid", strict=True)
    amountUsdCents: int = Field(ge=100, le=99999)
    testMode: bool
    handle: str = Field(min_length=1, max_length=24, pattern=r"^[A-Za-z0-9_.-]+$")
    termsUrl: str = Field(min_length=1, max_length=2048)
    refundPolicyUrl: str = Field(min_length=1, max_length=2048)


def _account(request: Request, current: CurrentSession) -> str:
    if request.headers.get("x-billing-account") != current.account.id:
        raise HTTPException(412, "Account changed. Refresh and try again.", headers=PRIVATE)
    return current.account.id


async def _limit(user_id: str, action: str, limit: int) -> None:
    allowed, retry_after = await billing_service.allow_action(user_id, action, limit)
    if not allowed:
        raise HTTPException(429, "Too many payment requests. Try again later.",
                            headers={**PRIVATE, "Retry-After": str(retry_after)})


@router.get("/offer")
async def offer(response: Response) -> dict:
    """Publish only the price and availability needed for an informed choice."""
    response.headers["Cache-Control"] = "no-store"
    config = billing_config()
    policies = billing_policy_urls()
    available = config is not None and checkout_enabled() and policies is not None
    result = {"available": available, "amountUsdCents": config.amount if available and config else None,
              "testMode": bool(available and config and not config.live)}
    if available and policies:
        return {**result, "termsUrl": policies[0], "refundPolicyUrl": policies[1]}
    return result


@router.get("/status")
async def status(request: Request, response: Response, current: CurrentSession = Depends(require_user)) -> dict:
    user_id = _account(request, current)
    config = billing_config()
    live = config.live if config else True
    entitled = await billing_service.entitled(user_id, live)
    purchased = await billing_service.purchase_exists(user_id, live)
    pending = await billing_service.has_pending(user_id, live)
    profiles = await billing_service.profiles(user_id)
    response.headers.update(PRIVATE)
    return {"entitled": entitled, "reviewRequired": purchased and not entitled, "pending": pending,
            "profiles": profiles[:100], "moreProfiles": len(profiles) > 100}


@router.post("/confirm")
async def confirm(request: Request, response: Response, current: CurrentSession = Depends(require_user)) -> dict:
    user_id = _account(request, current)
    config = billing_config()
    if not config:
        raise HTTPException(503, "Payment confirmation is unavailable.", headers=PRIVATE)
    if request.headers.get("origin") != config.origin:
        raise HTTPException(403, "Invalid request origin.", headers=PRIVATE)
    await _limit(user_id, "confirm", 30)
    try:
        await billing_service.confirm(user_id, config)
    except ProviderError as exc:
        raise HTTPException(503, "Payment confirmation could not be checked. Try again.", headers=PRIVATE) from exc
    response.headers.update(PRIVATE)
    return {"entitled": await billing_service.entitled(user_id, config.live)}


@router.post("/checkout")
async def checkout(payload: CheckoutRequest, request: Request, response: Response,
                   current: CurrentSession = Depends(require_user)) -> dict:
    user_id = _account(request, current)
    config = billing_config()
    policies = billing_policy_urls()
    if not config or not checkout_enabled() or policies is None:
        raise HTTPException(503, "Checkout is unavailable.", headers=PRIVATE)
    if request.headers.get("origin") != config.origin:
        raise HTTPException(403, "Invalid request origin.", headers=PRIVATE)
    if (payload.amountUsdCents != config.amount or payload.testMode != (not config.live)
            or (payload.termsUrl, payload.refundPolicyUrl) != policies):
        raise HTTPException(409, "Offer terms changed. Refresh the offer before checkout.", headers=PRIVATE)
    await _limit(user_id, "checkout", 12)
    try:
        url = await billing_service.checkout(user_id, config, payload.handle)
    except BillingError as exc:
        raise HTTPException(exc.status, exc.message, headers=PRIVATE) from exc
    except ProviderError as exc:
        raise HTTPException(503, "Checkout could not be reached. Try again.", headers=PRIVATE) from exc
    response.headers.update(PRIVATE)
    return {"url": url}


@router.get("/readiness/{handle}")
async def readiness(request: Request, response: Response,
                    handle: str = Path(..., pattern=r"^[A-Za-z0-9_.-]{1,24}$"),
                    current: CurrentSession = Depends(require_user)) -> dict:
    """Preview report evidence for one account-owned synced profile."""
    user_id = _account(request, current)
    try:
        result = await billing_service.preview(user_id, handle)
    except BillingError as exc:
        raise HTTPException(exc.status, exc.message, headers=PRIVATE) from exc
    response.headers.update(PRIVATE)
    return dict(result)


async def _report_snapshot(request: Request, handle: str, current: CurrentSession) -> tuple[TrainingSnapshot, BillingConfig | None]:
    user_id = _account(request, current)
    config = billing_config()
    if not await billing_service.entitled(user_id, config.live if config else True):
        raise HTTPException(403, "Practice reports are not unlocked.", headers=PRIVATE)
    training = TrainingSyncService(billing_service.database)
    snapshot = await training.get(user_id, handle)
    if snapshot.state is None:
        raise HTTPException(404, "No synced Practice profile found.", headers=PRIVATE)
    return snapshot, config


@router.get("/reports/{handle}")
async def report(request: Request, handle: str = Path(..., pattern=r"^[A-Za-z0-9_.-]{1,24}$"),
                 current: CurrentSession = Depends(require_user)) -> Response:
    snapshot, config = await _report_snapshot(request, handle, current)
    assert snapshot.state is not None
    try:
        content = practice_report(handle, snapshot.state, snapshot.revision, int(now_seconds() * 1000),
                                  public_origin=config.origin if config else None)
    except (ValidationError, ValueError, OverflowError) as exc:
        raise HTTPException(409, "The synced profile could not be read. Sync it again.", headers=PRIVATE) from exc
    return Response(content, media_type="text/plain", headers={
        **PRIVATE, "Content-Disposition": f'attachment; filename="practice-report-{handle}.md"',
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/reports/{handle}/calendar")
async def report_calendar(request: Request, handle: str = Path(..., pattern=r"^[A-Za-z0-9_.-]{1,24}$"),
                          current: CurrentSession = Depends(require_user)) -> Response:
    snapshot, _config = await _report_snapshot(request, handle, current)
    assert snapshot.state is not None
    try:
        content = practice_calendar(handle, snapshot.state, snapshot.revision, int(now_seconds() * 1000), current.account.id)
    except (ValidationError, ValueError, OverflowError) as exc:
        raise HTTPException(409, "The synced profile could not be read. Sync it again.", headers=PRIVATE) from exc
    return Response(content, media_type="text/calendar", headers={
        **PRIVATE, "Content-Disposition": f'attachment; filename="practice-plan-{handle}.ics"',
        "X-Content-Type-Options": "nosniff",
    })


@router.post("/webhook")
async def webhook(request: Request) -> Response:
    config = billing_config()
    if not config:
        raise HTTPException(503, "Webhook is not configured.")
    chunks = bytearray()
    async for chunk in request.stream():
        if len(chunks) + len(chunk) > 262_144:
            raise HTTPException(413, "Webhook body is too large.")
        chunks.extend(chunk)
    raw = bytes(chunks)
    if not verify_webhook(raw, request.headers.get("stripe-signature", ""), config.webhook_secret):
        raise HTTPException(400, "Invalid webhook signature.")
    try:
        event = json.loads(raw)
    except (ValueError, UnicodeError) as exc:
        raise HTTPException(400, "Invalid webhook body.") from exc
    if not isinstance(event, dict) or event.get("livemode") is not config.live:
        raise HTTPException(400, "Webhook mode does not match.")
    try:
        await billing_service.apply_event(event, config)
    except ProviderError as exc:
        raise HTTPException(503, "Payment event could not be verified. Retry later.") from exc
    return Response(status_code=200)
