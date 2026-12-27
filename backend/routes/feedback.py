"""Public, opt-in product feedback. No account data is read or stored."""
from __future__ import annotations

import sys

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import ValidationError

from backend.services.product_feedback import (
    GLOBAL_WINDOW, LOCAL_WINDOW, MAX_BODY_BYTES, FeedbackInput, feedback_now,
    feedback_service, local_feedback_limiter,
)

router = APIRouter(prefix="/feedback", tags=["feedback"])
PRIVATE = {"Cache-Control": "no-store"}


def _address(request: Request) -> str:
    """Use the trusted edge address only on the Worker runtime."""
    if sys.platform == "emscripten":
        return request.headers.get("cf-connecting-ip") or "unknown"
    return request.client.host if request.client else "unknown"


@router.post("")
async def submit_feedback(request: Request) -> Response:
    """Accept a bounded JSON body without reading cookies or account state."""
    now = feedback_now()
    if not local_feedback_limiter.allow(_address(request), now):
        raise HTTPException(429, "Please wait before sending more feedback.", headers={
            **PRIVATE, "Retry-After": str(LOCAL_WINDOW - now % LOCAL_WINDOW),
        })
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "Feedback must be JSON.", headers=PRIVATE)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY_BYTES:
            raise HTTPException(413, "Feedback is too large.", headers=PRIVATE)
        body.extend(chunk)
    try:
        feedback = FeedbackInput.model_validate_json(bytes(body))
    except (ValidationError, ValueError, UnicodeError):
        # Validation errors can contain submitted text, so never return them.
        raise HTTPException(422, "Check the feedback fields and consent.", headers=PRIVATE) from None
    try:
        allowed = await feedback_service.reserve_global(now)
        if allowed:
            await feedback_service.submit(feedback, now)
    except Exception:
        # Database errors may contain submitted data. Keep the response generic.
        raise HTTPException(503, "Feedback could not be saved. Please try again.", headers=PRIVATE) from None
    if not allowed:
        raise HTTPException(429, "Feedback is temporarily at capacity. Please try later.", headers={
            **PRIVATE, "Retry-After": str(GLOBAL_WINDOW - now % GLOBAL_WINDOW),
        })
    return Response(status_code=201, headers=PRIVATE)
