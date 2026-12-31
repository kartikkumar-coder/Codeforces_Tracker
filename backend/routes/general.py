"""General API routes (contests, problems, health)."""
from fastapi import APIRouter, Depends, HTTPException, Query, Path, Request, Response
from typing import List, Literal
import time
from datetime import datetime, timezone

from backend.middleware import CurrentSession, require_admin, require_admin_mutation
from backend.services import cf_api_service, CodeforcesAPIError
from backend.services.cf_api import CACHE_HEADER_NAME, STALE_EXPIRY_HEADER_NAME, STALE_HEADER_NAME
from backend.models import (
    CFContest,
    CFProblem,
    APIResponse,
    ErrorResponse,
    HealthCheckResponse,
)
from backend.config import get_settings
from backend.services.problem_statement import ProblemStatementError, get_problem_statement
from backend.services.practice_catalog import (
    build_catalog_index, catalog_page_from_index, decode_catalog_cursor, encode_catalog_cursor, parse_curated, parse_tags,
)
from backend.services.practice_catalog_index import filter_key, practice_catalog_index_store
from backend.routes.feedback import router as feedback_router
from backend.routes.first_session import router as first_session_router
from backend.routes.practice_experiment import router as practice_experiment_router
from backend.routes.performance import router as performance_router

router = APIRouter(prefix="/general", tags=["general"])
router.include_router(feedback_router)
router.include_router(first_session_router)
router.include_router(practice_experiment_router)
router.include_router(performance_router)


def _apply_cache_headers(response: Response) -> None:
    """Tell the client whether the payload is stale and where it came from.

    The service returns data, not a response, so it records the decision in a
    ContextVar; the route reads it here, in the same request task.
    """
    if cf_api_service.is_stale_response():
        response.headers[STALE_HEADER_NAME] = "1"
        if (expiry := cf_api_service.stale_expired_at()) is not None:
            response.headers[STALE_EXPIRY_HEADER_NAME] = str(expiry)
    cache_state = cf_api_service.cache_state()
    if cache_state:
        response.headers[CACHE_HEADER_NAME] = cache_state.upper()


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
        uptime_seconds=time.monotonic() - request.app.state.startup_time,
    )


@router.get(
    "/contests",
    response_model=APIResponse[List[CFContest]],
    responses={
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_contests(
    response: Response,
    gym: bool = Query(False, description="Include gym contests"),
) -> APIResponse[List[CFContest]]:
    """Get all Codeforces contests."""
    try:
        contests = await cf_api_service.get_contests(gym)
        _apply_cache_headers(response)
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
    response: Response,
    contest_id: int = Path(..., description="Contest ID"),
) -> APIResponse[CFContest]:
    """Get a specific contest by ID."""
    try:
        contests = await cf_api_service.get_contests()
        contest = next((c for c in contests if c.id == contest_id), None)
        if not contest:
            raise HTTPException(status_code=404, detail="Contest not found")
        _apply_cache_headers(response)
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
async def get_problems(response: Response, view: Literal["practice"] | None = Query(None)) -> APIResponse[dict]:
    """Get the full problemset, or only the fields used by Practice."""
    try:
        problems = await cf_api_service.get_problemset()
        _apply_cache_headers(response)
        if view == "practice":
            # Project after reading the shared cache. Other clients and stale
            # fallback continue to use the original upstream response.
            fields = ("contestId", "index", "name", "type", "rating", "tags")
            return APIResponse(data={"problems": [
                {field: problem[field] for field in fields if field in problem}
                for problem in problems.get("problems", [])
            ]})
        return APIResponse(data=problems)
    except CodeforcesAPIError as e:
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get("/practice/catalog", response_model=APIResponse[dict])
async def get_practice_catalog(
    response: Response,
    tags: str = Query("", max_length=2000),
    curated: str = Query("", max_length=2000),
    exclude: str = Query("", max_length=2000),
    min_rating: int = Query(800, ge=0, le=10000),
    max_rating: int | None = Query(None, ge=0, le=10000),
    offset: int = Query(0, ge=0, le=1000000),
    limit: int = Query(2000, ge=1, le=5000),
    version: str | None = Query(None, min_length=64, max_length=64, pattern=r"^[a-f0-9]{64}$"),
    cursor: str | None = Query(None, max_length=128),
) -> APIResponse[dict]:
    """Return a versioned public topic page without receiving learner data."""
    try:
        tag_set, curated_set, excluded_set = parse_tags(tags), parse_curated(curated), parse_tags(exclude)
        if not tag_set and not curated_set:
            raise ValueError("At least one tag or curated problem is required")
        if max_rating is not None and max_rating < min_rating:
            raise ValueError("Maximum rating must be at least the minimum rating")
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    try:
        started = time.monotonic()
        key = filter_key(tag_set, curated_set, excluded_set, min_rating, max_rating)
        if cursor is not None:
            if offset != 0 or version is not None:
                raise HTTPException(status_code=422, detail="Use either a cursor or an offset and version.")
            try:
                version, offset = decode_catalog_cursor(cursor, key)
            except ValueError as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
        page = await practice_catalog_index_store.get_page(key, offset=offset, limit=limit, version=version)
        if page is not None:
            cf_api_service.record_local_cache_hit(round((time.monotonic() - started) * 1000))
        else:
            generation: str | None = None
            source = await practice_catalog_index_store.source()
            if source is not None:
                cf_api_service.record_local_cache_hit(round((time.monotonic() - started) * 1000))
                generation, problems = source
            else:
                fallback = await cf_api_service.get_problemset()
                source = None if cf_api_service.is_stale_response() else await practice_catalog_index_store.source()
                generation, problems = source if source is not None else (None, fallback.get("problems", []))
            index = build_catalog_index(
                problems, tags=tag_set, curated=curated_set, excluded=excluded_set,
                minimum_rating=min_rating, maximum_rating=max_rating,
            )
            if generation is not None:
                await practice_catalog_index_store.put(key, generation, index)
            page = catalog_page_from_index(index, offset=offset, limit=limit, version=version)
        if page.pop("versionChanged"):
            raise HTTPException(status_code=409, detail="The problem catalog changed. Restart pagination.")
        next_offset = page["nextOffset"]
        page["nextCursor"] = encode_catalog_cursor(key, page["version"], next_offset) if next_offset is not None else None
        _apply_cache_headers(response)
        return APIResponse(data=page)
    except CodeforcesAPIError as error:
        raise HTTPException(status_code=error.status_code, detail=error.args[0]) from error


@router.get(
    "/problems/{contest_id}/{index}",
    response_model=APIResponse[CFProblem],
    responses={
        404: {"model": ErrorResponse, "description": "Problem not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_problem(
    response: Response,
    contest_id: int = Path(..., description="Contest ID"),
    index: str = Path(..., description="Problem index (e.g., 'A', 'B1')"),
) -> APIResponse[CFProblem]:
    """Get a specific problem by contest ID and index."""
    try:
        problems_data = await cf_api_service.get_problemset()
        problems = problems_data.get("problems", [])
        problem = next(
            (p for p in problems if p.get("contestId") == contest_id and p.get("index") == index),
            None,
        )
        if not problem:
            raise HTTPException(status_code=404, detail="Problem not found")
        _apply_cache_headers(response)
        return APIResponse(data=problem)
    except CodeforcesAPIError as e:
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get("/problems/{contest_id}/{index}/statement", response_model=APIResponse[dict])
async def get_problem_statement_route(
    contest_id: int = Path(..., ge=1, description="Contest ID"),
    index: str = Path(..., min_length=1, max_length=3, description="Problem index"),
) -> APIResponse[dict]:
    """Return a sanitized public statement and public sample tests."""
    try:
        problemset = await cf_api_service.get_problemset()
        problem = next(
            (item for item in problemset.get("problems", [])
             if item.get("contestId") == contest_id and item.get("index") == index),
            None,
        )
        if problem is None:
            raise HTTPException(status_code=404, detail="Problem not found")
        statement = await get_problem_statement(
            contest_id,
            index,
            str(problem.get("name", f"Problem {contest_id}{index}")),
        )
        return APIResponse(data=statement)
    except ProblemStatementError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from error
    except CodeforcesAPIError as error:
        raise HTTPException(status_code=error.status_code, detail=error.args[0]) from error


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
    current: CurrentSession = Depends(require_admin_mutation),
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
    current: CurrentSession = Depends(require_admin_mutation),
) -> APIResponse[dict]:
    """Remove expired cache entries."""
    from backend.services.cache import cache_service
    count = await cache_service.cleanup_expired()
    return APIResponse(data={"removed_entries": count}, message=f"Removed {count} expired cache entries")
