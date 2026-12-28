"""Public consent-gated Practice measurement endpoint."""
from __future__ import annotations

import sys

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import ValidationError

from backend.services.first_session import (
    MAX_BODY, WINDOW_SECONDS, MeasurementInput, first_session_service,
    local_measurement_limiter, measurement_now,
)

router = APIRouter(prefix="/first-session", tags=["practice measurement"])
PRIVATE = {"Cache-Control": "no-store"}


@router.post("")
async def record_first_session(request: Request) -> Response:
    now = measurement_now()
    address = (request.headers.get("cf-connecting-ip") if sys.platform == "emscripten"
               else request.client.host if request.client else None) or "unknown"
    if not local_measurement_limiter.allow(address, now):
        raise HTTPException(429, "Please try later.", headers={**PRIVATE, "Retry-After": str(WINDOW_SECONDS - now % WINDOW_SECONDS)})
    if request.query_params or request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "Expected a JSON body without query parameters.", headers=PRIVATE)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY:
            raise HTTPException(413, "Request too large.", headers=PRIVATE)
        body.extend(chunk)
    try:
        data = MeasurementInput.model_validate_json(bytes(body))
    except (ValidationError, ValueError, UnicodeError):
        raise HTTPException(422, "Invalid measurement request.", headers=PRIVATE) from None
    try:
        known_revocation = data.event == "revoked" and await first_session_service.revoke_existing(data.session)
        allowed = known_revocation or await first_session_service.reserve(now)
        recorded = known_revocation or (await first_session_service.record(data, now) if allowed else False)
    except Exception:
        raise HTTPException(503, "Measurement is unavailable.", headers=PRIVATE) from None
    if not allowed:
        raise HTTPException(429, "Please try later.", headers={**PRIVATE, "Retry-After": str(WINDOW_SECONDS - now % WINDOW_SECONDS)})
    if not recorded:
        raise HTTPException(409, "This measurement session is unavailable.", headers=PRIVATE)
    return Response(status_code=204, headers=PRIVATE)
