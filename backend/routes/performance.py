"""Opt-in anonymous performance measurements."""
import sys
import time

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import ValidationError

from backend.services.performance import PerformanceSample, performance_service
from backend.services.product_feedback import LocalFeedbackLimiter

router = APIRouter(prefix="/performance", tags=["performance"])
limiter = LocalFeedbackLimiter()
PRIVATE = {"Cache-Control": "no-store"}


@router.post("", status_code=204)
async def record_performance(request: Request) -> Response:
    """Accept bounded anonymous metrics only, with explicit consent."""
    now = int(time.time())
    address = (request.headers.get("cf-connecting-ip") or "unknown") if sys.platform == "emscripten" else (
        request.client.host if request.client else "unknown"
    )
    if request.query_params or not limiter.allow(address, now):
        raise HTTPException(429, "Performance collection is temporarily unavailable.", headers=PRIVATE)
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "JSON required.", headers=PRIVATE)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 512:
            raise HTTPException(413, "Request too large.", headers=PRIVATE)
        body.extend(chunk)
    try:
        sample = PerformanceSample.model_validate_json(bytes(body))
    except (ValidationError, ValueError):
        raise HTTPException(422, "Invalid performance sample.", headers=PRIVATE) from None
    try:
        accepted = await performance_service.record(sample, now // 86400)
    except Exception:
        raise HTTPException(503, "Performance collection unavailable.", headers=PRIVATE) from None
    if not accepted:
        raise HTTPException(429, "Daily collection limit reached.", headers=PRIVATE)
    return Response(status_code=204, headers=PRIVATE)
