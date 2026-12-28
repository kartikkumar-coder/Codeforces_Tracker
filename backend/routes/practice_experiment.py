"""Optional anonymous Practice experiment. No account or profile fields are accepted."""
from __future__ import annotations

import sys
import time

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import ValidationError

from backend.services.first_session import LocalMeasurementLimiter
from backend.services.practice_experiment import (
    ExperimentConflict, ExperimentInput, experiment_service, experiment_window,
)

router = APIRouter(prefix="/practice-experiment", tags=["Practice experiment"])
PRIVATE = {"Cache-Control": "no-store"}
limiter = LocalMeasurementLimiter()


def experiment_now() -> int:
    return int(time.time())


@router.get("")
async def availability(response: Response) -> dict[str, bool]:
    """Publish availability without setting a cookie or recording a visit."""
    window = experiment_window()
    now = experiment_now()
    response.headers.update(PRIVATE)
    return {"available": bool(window and window.starts_at <= now < window.ends_at),
            "processing": bool(window and window.starts_at <= now <= window.ends_at + 4 * 3600)}


@router.post("")
async def record(request: Request) -> Response:
    """Assign or record an explicitly consented action for this experiment."""
    from fastapi.responses import JSONResponse

    now = experiment_now()
    address = (request.headers.get("cf-connecting-ip") if sys.platform == "emscripten"
               else request.client.host if request.client else None) or "unknown"
    if not limiter.allow(address, now):
        raise HTTPException(429, "Please try later.", headers=PRIVATE)
    if request.query_params or request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "Expected JSON without query parameters.", headers=PRIVATE)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 512:
            raise HTTPException(413, "Request too large.", headers=PRIVATE)
        body.extend(chunk)
    try:
        data = ExperimentInput.model_validate_json(bytes(body))
    except (ValidationError, ValueError, UnicodeError):
        raise HTTPException(422, "Invalid experiment request.", headers=PRIVATE) from None
    try:
        arm = await experiment_service.record(data, experiment_window(), now)
    except ExperimentConflict:
        raise HTTPException(409, "This experiment session is unavailable.", headers=PRIVATE) from None
    except Exception:
        raise HTTPException(503, "Experiment is unavailable. Try again.", headers=PRIVATE) from None
    if data.action == "assign":
        return JSONResponse({"arm": arm}, headers=PRIVATE)
    return Response(status_code=204, headers=PRIVATE)
