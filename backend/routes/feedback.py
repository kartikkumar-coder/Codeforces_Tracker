"""Public, opt-in product feedback. No account data is read or stored."""
from __future__ import annotations

import re
import secrets
import sys

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import ValidationError

from backend.services.operational_metrics import feedback_rejection_event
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
    if request.query_params:
        feedback_rejection_event("invalid")
        raise HTTPException(400, "Feedback does not accept query parameters.", headers=PRIVATE)
    token = request.headers.get("x-feedback-submission")
    if token is not None and not re.fullmatch(r"[a-f0-9]{64}", token):
        feedback_rejection_event("invalid")
        raise HTTPException(400, "Invalid feedback submission identifier.", headers=PRIVATE)
    if not local_feedback_limiter.allow(_address(request), now):
        feedback_rejection_event("local_limit")
        raise HTTPException(429, "Please wait before sending more feedback.", headers={
            **PRIVATE, "Retry-After": str(LOCAL_WINDOW - now % LOCAL_WINDOW),
        })
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        feedback_rejection_event("invalid")
        raise HTTPException(415, "Feedback must be JSON.", headers=PRIVATE)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY_BYTES:
            feedback_rejection_event("invalid")
            raise HTTPException(413, "Feedback is too large.", headers=PRIVATE)
        body.extend(chunk)
    try:
        feedback = FeedbackInput.model_validate_json(bytes(body))
    except (ValidationError, ValueError, UnicodeError):
        # Validation errors can contain submitted text, so never return them.
        feedback_rejection_event("invalid")
        raise HTTPException(422, "Check the feedback fields and consent.", headers=PRIVATE) from None
    try:
        result = await feedback_service.accept(feedback, now, token or secrets.token_hex(32))
    except Exception:
        # Database errors may contain submitted data. Keep the response generic.
        feedback_rejection_event("storage_error")
        raise HTTPException(503, "Feedback could not be saved. Please try again.", headers=PRIVATE) from None
    if result == "conflict":
        feedback_rejection_event("conflict")
        raise HTTPException(409, "This submission identifier was used for different feedback.", headers=PRIVATE)
    if result == "full":
        feedback_rejection_event("global_limit")
        raise HTTPException(429, "Feedback is temporarily at capacity. Please try later.", headers={
            **PRIVATE, "Retry-After": str(GLOBAL_WINDOW - now % GLOBAL_WINDOW),
        })
    return Response(status_code=201, headers=PRIVATE)
