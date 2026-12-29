"""User-related API routes."""
from typing import List

from fastapi import APIRouter, HTTPException, Path, Query, Response

from backend.services import (
    cf_api_service,
    CodeforcesAPIError,
)
from backend.services.cf_api import CACHE_HEADER_NAME, STALE_EXPIRY_HEADER_NAME, STALE_HEADER_NAME
from backend.models import (
    APIResponse,
    CFUser,
    CFRatingChange,
    CFSubmission,
    ErrorResponse,
    UserStatsResponse,
)

router = APIRouter(prefix="/user", tags=["users"])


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
    "/{handle}",
    response_model=APIResponse[CFUser],
    responses={
        404: {"model": ErrorResponse, "description": "User not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_user(
    response: Response,
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
) -> APIResponse[CFUser]:
    """Get Codeforces user info by handle."""
    try:
        user = await cf_api_service.get_user_info(handle)
        _apply_cache_headers(response)
        return APIResponse(data=user)
    except CodeforcesAPIError as e:
        if e.status_code == 404:
            raise HTTPException(status_code=404, detail=e.args[0])
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/{handle}/rating",
    response_model=APIResponse[List[CFRatingChange]],
    responses={
        404: {"model": ErrorResponse, "description": "User not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_rating_history(
    response: Response,
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
) -> APIResponse[List[CFRatingChange]]:
    """Get user rating history."""
    try:
        rating_history = await cf_api_service.get_user_rating_history(handle)
        _apply_cache_headers(response)
        return APIResponse(data=rating_history)
    except CodeforcesAPIError as e:
        if e.status_code == 404:
            raise HTTPException(status_code=404, detail=e.args[0])
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/{handle}/submissions",
    response_model=APIResponse[List[CFSubmission]],
    responses={
        404: {"model": ErrorResponse, "description": "User not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_submissions(
    response: Response,
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
    count: int = Query(1000, ge=1, le=10000, description="Number of submissions to fetch"),
    from_page: int = Query(1, ge=1, alias="from", description="Starting page"),
    fresh: bool = Query(False, description="Bypass the submission cache once after an official submit"),
) -> APIResponse[List[CFSubmission]]:
    """Get user submissions."""
    try:
        submissions = await cf_api_service.get_user_submissions(handle, count, from_page, fresh=fresh)
        _apply_cache_headers(response)
        return APIResponse(data=submissions)
    except CodeforcesAPIError as e:
        if e.status_code == 404:
            raise HTTPException(status_code=404, detail=e.args[0])
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/{handle}/stats",
    response_model=APIResponse[UserStatsResponse],
    responses={
        404: {"model": ErrorResponse, "description": "User not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_user_stats(
    response: Response,
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
) -> APIResponse[UserStatsResponse]:
    """Get comprehensive user statistics."""
    try:
        stats = await cf_api_service.get_user_stats(handle)
        _apply_cache_headers(response)
        return APIResponse(data=stats)
    except CodeforcesAPIError as e:
        if e.status_code == 404:
            raise HTTPException(status_code=404, detail=e.args[0])
        raise HTTPException(status_code=e.status_code, detail=e.args[0])
