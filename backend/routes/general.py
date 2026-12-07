"""General API routes (contests, problems, health)."""
from fastapi import APIRouter, Depends, HTTPException, Query, Path, Request
from typing import List
import time
from datetime import datetime, timezone

from backend.middleware import CurrentSession, require_admin
from backend.services import cf_api_service, CodeforcesAPIError
from backend.models import (
    CFContest,
    CFProblem,
    APIResponse,
    ErrorResponse,
    HealthCheckResponse,
)
from backend.config import get_settings

router = APIRouter(prefix="/general", tags=["general"])


@router.get(
    "/health",
    response_model=HealthCheckResponse,
    tags=["health"],
)
async def health_check(request: Request) -> HealthCheckResponse:
    """Health check endpoint."""
    settings = get_settings()
    return HealthCheckResponse(
        status="healthy",
        version=settings.app_version,
        timestamp=datetime.now(timezone.utc),
        uptime_seconds=time.time() - request.app.state.startup_time,
    )


@router.get(
    "/contests",
    response_model=APIResponse[List[CFContest]],
    responses={
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_contests(
    gym: bool = Query(False, description="Include gym contests"),
) -> APIResponse[List[CFContest]]:
    """Get all Codeforces contests."""
    try:
        contests = await cf_api_service.get_contests(gym)
        return APIResponse(data=contests)
    except CodeforcesAPIError as e:
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/contests/{contest_id}",
    response_model=APIResponse[CFContest],
    responses={
        404: {"model": ErrorResponse, "description": "Contest not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_contest(
    contest_id: int = Path(..., description="Contest ID"),
) -> APIResponse[CFContest]:
    """Get a specific contest by ID."""
    try:
        contests = await cf_api_service.get_contests()
        contest = next((c for c in contests if c.id == contest_id), None)
        if not contest:
            raise HTTPException(status_code=404, detail="Contest not found")
        return APIResponse(data=contest)
    except CodeforcesAPIError as e:
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/problems",
    response_model=APIResponse[dict],
    responses={
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_problems() -> APIResponse[dict]:
    """Get all Codeforces problems with statistics."""
    try:
        problems = await cf_api_service.get_problemset()
        return APIResponse(data=problems)
    except CodeforcesAPIError as e:
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/problems/{contest_id}/{index}",
    response_model=APIResponse[CFProblem],
    responses={
        404: {"model": ErrorResponse, "description": "Problem not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_problem(
    contest_id: int = Path(..., description="Contest ID"),
    index: str = Path(..., description="Problem index (e.g., 'A', 'B1')"),
) -> APIResponse[CFProblem]:
    """Get a specific problem by contest ID and index."""
    try:
        problems_data = await cf_api_service.get_problemset()
        problems = problems_data.get("problems", [])
        problem = next(
            (p for p in problems if p.contestId == contest_id and p.index == index),
            None,
        )
        if not problem:
            raise HTTPException(status_code=404, detail="Problem not found")
        return APIResponse(data=problem)
    except CodeforcesAPIError as e:
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/cache/stats",
    response_model=APIResponse[dict],
    tags=["cache"],
)
async def get_cache_stats(
    current: CurrentSession = Depends(require_admin),
) -> APIResponse[dict]:
    """Get cache statistics."""
    from backend.services.cache import cache_service
    stats = await cache_service.get_stats()
    return APIResponse(data=stats)


@router.post(
    "/cache/clear",
    response_model=APIResponse[dict],
    tags=["cache"],
)
async def clear_cache(
    current: CurrentSession = Depends(require_admin),
) -> APIResponse[dict]:
    """Clear all cache entries."""
    from backend.services.cache import cache_service
    count = await cache_service.clear()
    return APIResponse(data={"cleared_entries": count}, message=f"Cleared {count} cache entries")


@router.post(
    "/cache/cleanup",
    response_model=APIResponse[dict],
    tags=["cache"],
)
async def cleanup_cache(
    current: CurrentSession = Depends(require_admin),
) -> APIResponse[dict]:
    """Remove expired cache entries."""
    from backend.services.cache import cache_service
    count = await cache_service.cleanup_expired()
    return APIResponse(data={"removed_entries": count}, message=f"Removed {count} expired cache entries")