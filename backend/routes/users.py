"""User-related API routes."""
from typing import List

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query

from backend.middleware import CurrentSession, require_user
from backend.services import (
    cf_api_service,
    friends_service,
    CodeforcesAPIError,
)
from backend.services.friends import (
    FriendAlreadyExistsError,
    FriendListFullError,
    MAX_FRIENDS_PER_OWNER,
    normalize_handle,
)
from backend.models import (
    APIResponse,
    CFUser,
    CFRatingChange,
    CFSubmission,
    ErrorResponse,
    FriendHandleRequest,
    FriendListEntry,
    FriendListResponse,
    FriendMutationResponse,
    FriendRemovalResponse,
    UserStatsResponse,
)

router = APIRouter(prefix="/user", tags=["users"])


def _owner_key(handle: str) -> str:
    """Normalize an owner path handle and reject a blank identity."""
    owner_key = normalize_handle(handle)
    if not owner_key:
        raise HTTPException(status_code=400, detail="Owner handle must not be blank.")
    return owner_key


@router.get(
    "/{handle}",
    response_model=APIResponse[CFUser],
    responses={
        404: {"model": ErrorResponse, "description": "User not found"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_user(
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
) -> APIResponse[CFUser]:
    """Get Codeforces user info by handle."""
    try:
        user = await cf_api_service.get_user_info(handle)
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
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
) -> APIResponse[List[CFRatingChange]]:
    """Get user rating history."""
    try:
        rating_history = await cf_api_service.get_user_rating_history(handle)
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
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
    count: int = Query(1000, ge=1, le=10000, description="Number of submissions to fetch"),
    from_page: int = Query(1, ge=1, alias="from", description="Starting page"),
) -> APIResponse[List[CFSubmission]]:
    """Get user submissions."""
    try:
        submissions = await cf_api_service.get_user_submissions(handle, count, from_page)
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
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
) -> APIResponse[UserStatsResponse]:
    """Get comprehensive user statistics."""
    try:
        stats = await cf_api_service.get_user_stats(handle)
        return APIResponse(data=stats)
    except CodeforcesAPIError as e:
        if e.status_code == 404:
            raise HTTPException(status_code=404, detail=e.args[0])
        raise HTTPException(status_code=e.status_code, detail=e.args[0])


@router.get(
    "/{handle}/friends",
    response_model=APIResponse[FriendListResponse],
    responses={
        400: {"model": ErrorResponse, "description": "Owner handle must not be blank"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def get_user_friends(
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
) -> APIResponse[FriendListResponse]:
    """Get an owner's application-level friend list."""
    owner_key = _owner_key(handle)
    stored_handles = await friends_service.list_friend_handles(owner_key)
    entries: List[FriendListEntry] = []

    if stored_handles:
        try:
            lookup_results = await cf_api_service.get_users_info(
                [friend_key for _, friend_key in stored_handles]
            )
        except CodeforcesAPIError as error:
            raise HTTPException(status_code=error.status_code, detail=error.args[0])
        for display_handle, friend_key in stored_handles:
            user = lookup_results.get(friend_key)
            entries.append(
                FriendListEntry(
                    handle=display_handle,
                    status="resolved" if user is not None else "unresolved",
                    user=user,
                )
            )

    return APIResponse(
        data=FriendListResponse(
            owner_handle=owner_key,
            friends=entries,
            count=len(entries),
            limit=MAX_FRIENDS_PER_OWNER,
        ),
        message="Application-level friend list.",
    )


@router.post(
    "/{handle}/friends",
    response_model=APIResponse[FriendMutationResponse],
    status_code=201,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid owner or self-add"},
        404: {"model": ErrorResponse, "description": "Codeforces user not found"},
        409: {"model": ErrorResponse, "description": "Duplicate or list limit reached"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def add_user_friend(
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
    request: FriendHandleRequest = Body(...),
    current: CurrentSession = Depends(require_user),
) -> APIResponse[FriendMutationResponse]:
    """Add a Codeforces user to an owner's application-level friend list."""
    owner_key = _owner_key(handle)
    friend_key = normalize_handle(request.friend_handle)
    if friend_key == owner_key:
        raise HTTPException(
            status_code=400,
            detail="A handle cannot be added to its own application-level friend list.",
        )

    try:
        user = await cf_api_service.get_user_info(friend_key)
    except CodeforcesAPIError as error:
        # Codeforces answers HTTP 400 for a handle that does not exist.
        if error.status_code in (404, 400):
            raise HTTPException(status_code=404, detail="Codeforces user not found.")
        raise HTTPException(status_code=error.status_code, detail=error.args[0])

    try:
        count = await friends_service.add_friend(owner_key, user.handle)
    except FriendAlreadyExistsError:
        raise HTTPException(
            status_code=409,
            detail="Friend is already in this application-level list.",
        )
    except FriendListFullError:
        raise HTTPException(
            status_code=409,
            detail="Friend list limit reached (50). Remove a friend before adding another.",
        )

    return APIResponse(
        data=FriendMutationResponse(
            owner_handle=owner_key,
            friend=FriendListEntry(handle=user.handle, status="resolved", user=user),
            count=count,
            limit=MAX_FRIENDS_PER_OWNER,
        ),
        message="Friend added.",
    )


@router.delete(
    "/{handle}/friends",
    response_model=APIResponse[FriendRemovalResponse],
    responses={
        400: {"model": ErrorResponse, "description": "Owner handle must not be blank"},
        404: {"model": ErrorResponse, "description": "Friend is not in this application-level list"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
)
async def remove_user_friend(
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
    request: FriendHandleRequest = Body(...),
    current: CurrentSession = Depends(require_user),
) -> APIResponse[FriendRemovalResponse]:
    """Remove a handle from an owner's application-level friend list."""
    owner_key = _owner_key(handle)
    removal = await friends_service.remove_friend(owner_key, request.friend_handle)
    if removal is None:
        raise HTTPException(
            status_code=404,
            detail="Friend is not in this application-level list.",
        )

    display_handle, count = removal
    return APIResponse(
        data=FriendRemovalResponse(
            owner_handle=owner_key,
            friend_handle=display_handle,
            count=count,
            limit=MAX_FRIENDS_PER_OWNER,
        ),
        message="Friend removed.",
    )
