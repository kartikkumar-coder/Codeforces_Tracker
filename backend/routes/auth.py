"""Account routes: the session and the data the signed-in account owns."""
from __future__ import annotations

import asyncio
import logging
import sys
from datetime import datetime, timezone
from typing import Final, Literal, TypeVar

from fastapi import APIRouter, BackgroundTasks, Body, Depends, HTTPException, Path, Request, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.config import get_settings
from backend.middleware import CurrentSession, require_browser_intent, require_user
from backend.models import (
    APIResponse,
    ErrorResponse,
    FriendHandleRequest,
    FriendListEntry,
    FriendListResponse,
    FriendMutationResponse,
    FriendRemovalResponse,
)
from backend.services import (
    CodeforcesAPIError,
    auth_service,
    cf_api_service,
    friends_service,
)
from backend.services.account_data import (
    AppearancePreferences,
    PreferencesPayload,
    PreferencesResponse,
    PracticeItem,
    PracticeItems,
    SavedHandleInput,
    SavedHandlesResponse,
    account_data_service,
)
from backend.services.cf_api import CACHE_HEADER_NAME, STALE_EXPIRY_HEADER_NAME, STALE_HEADER_NAME
from backend.services.auth import Account, AuthError, Session
from backend.services import login_throttle, password_reset
from backend.services.account_deletion import DeletionUnavailableError, delete_account
from backend.services.account_export import ExportAuthenticationError, ExportTooLarge, export_account
from backend.services.notification_email import EmailDeliveryError, email_configured, public_url, send_email
from backend.services.training_sync import (
    MAX_REQUEST_BYTES,
    TrainingConflictError,
    TrainingDelete,
    TrainingSizeError,
    TrainingSnapshot,
    TrainingUpdate,
    training_sync_service,
)
from backend.services.friends import (
    FriendAlreadyExistsError,
    FriendListFullError,
    MAX_FRIENDS_PER_OWNER,
    normalize_handle,
)

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)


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

AUTH_REQUIRED: Final[dict[int | str, dict[str, object]]] = {
    401: {"model": ErrorResponse, "description": "Authentication required"},
}

_PRIVATE_HEADERS: Final = {"Cache-Control": "no-store"}
_HANDLE_PATTERN: Final = r"^[A-Za-z0-9_.-]{1,24}$"
_REGISTRATION_LIMIT: Final = 30
_REGISTRATION_WINDOW: Final = 3600
_PrivateModel = TypeVar("_PrivateModel", bound=BaseModel)
_recovery_tasks: set[asyncio.Task[None]] = set()


def _json_body_schema(model: type[BaseModel]) -> dict[str, object]:
    """Document bodies parsed privately outside FastAPI's default validation."""
    return {"requestBody": {"required": True, "content": {"application/json": {"schema": model.model_json_schema()}}}}


async def _private_json(request: Request, model: type[_PrivateModel]) -> _PrivateModel:
    """Bound credential bodies and keep validation errors from echoing secrets."""
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "JSON is required.", headers=_PRIVATE_HEADERS)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 4096:
            raise HTTPException(413, "Request is too large.", headers=_PRIVATE_HEADERS)
        body.extend(chunk)
    try:
        return model.model_validate_json(bytes(body))
    except (ValidationError, ValueError, UnicodeError):
        raise HTTPException(422, "Invalid request.", headers=_PRIVATE_HEADERS) from None


async def _training_body(request: Request) -> bytes:
    """Bound the body before parsing it, including chunked requests."""
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            raise HTTPException(413, "Training request is too large", headers=_PRIVATE_HEADERS)
        body.extend(chunk)
    return bytes(body)


def _check_training_account(request: Request, current: CurrentSession) -> None:
    """Reject stale requests issued before an account switch."""
    if request.headers.get("x-training-account") != current.account.id:
        raise HTTPException(412, "Training account changed", headers=_PRIVATE_HEADERS)


def _account_data_owner(request: Request, response: Response, current: CurrentSession = Depends(require_user)) -> CurrentSession:
    """Reject account data requests made by a tab belonging to another session."""
    if request.headers.get("x-account-id") != current.account.id:
        raise HTTPException(412, "Account changed. Refresh and try again.", headers=_PRIVATE_HEADERS)
    response.headers.update(_PRIVATE_HEADERS)
    return current


@router.get("/training/{handle}", responses=AUTH_REQUIRED)
async def get_training(
    request: Request,
    response: Response,
    handle: str = Path(..., pattern=_HANDLE_PATTERN),
    current: CurrentSession = Depends(require_user),
) -> TrainingSnapshot:
    _check_training_account(request, current)
    response.headers.update(_PRIVATE_HEADERS)
    return await training_sync_service.get(current.account.id, handle)


@router.put("/training/{handle}", responses=AUTH_REQUIRED)
async def put_training(
    request: Request,
    response: Response,
    handle: str = Path(..., pattern=_HANDLE_PATTERN),
    current: CurrentSession = Depends(require_user),
) -> TrainingSnapshot:
    _check_training_account(request, current)
    try:
        payload = TrainingUpdate.model_validate_json(await _training_body(request))
        snapshot = await training_sync_service.replace(
            current.account.id, handle, payload.state, payload.expected_revision,
        )
    except TrainingConflictError as exc:
        raise HTTPException(409, "Training revision conflict", headers=_PRIVATE_HEADERS) from exc
    except TrainingSizeError as exc:
        raise HTTPException(413, "Training state is too large", headers=_PRIVATE_HEADERS) from exc
    except (ValidationError, ValueError, UnicodeError) as exc:
        raise HTTPException(422, "Invalid training data", headers=_PRIVATE_HEADERS) from exc
    response.headers.update(_PRIVATE_HEADERS)
    return snapshot


@router.delete("/training/{handle}", responses=AUTH_REQUIRED)
async def delete_training(
    request: Request,
    response: Response,
    handle: str = Path(..., pattern=_HANDLE_PATTERN),
    current: CurrentSession = Depends(require_user),
) -> TrainingSnapshot:
    _check_training_account(request, current)
    try:
        payload = TrainingDelete.model_validate_json(await _training_body(request))
        snapshot = await training_sync_service.replace(
            current.account.id, handle, None, payload.expected_revision,
        )
    except TrainingConflictError as exc:
        raise HTTPException(409, "Training revision conflict", headers=_PRIVATE_HEADERS) from exc
    except ValidationError as exc:
        raise HTTPException(422, "Invalid training data", headers=_PRIVATE_HEADERS) from exc
    response.headers.update(_PRIVATE_HEADERS)
    return snapshot


class Credentials(BaseModel):
    """The credentials sent to register or to log in."""

    model_config = ConfigDict(extra="forbid", strict=True)
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class RegistrationCredentials(Credentials):
    """Require a recoverable email address for new accounts."""

    email: str = Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class DeleteAccountRequest(BaseModel):
    """Explicit confirmation and current password for irreversible account deletion."""

    model_config = ConfigDict(extra="forbid", strict=True)
    password: str = Field(min_length=1, max_length=256)
    confirmation: Literal["DELETE"]


class AccountExportRequest(BaseModel):
    """The current password for a private account data download."""

    model_config = ConfigDict(extra="forbid", strict=True)
    password: str = Field(min_length=1, max_length=256)


@router.post("/export-account", openapi_extra=_json_body_schema(AccountExportRequest))
async def export_account_data(request: Request, response: Response,
                              current: CurrentSession = Depends(require_user)) -> dict[str, object]:
    """Download account-owned data after reauthentication and a session recheck."""
    require_browser_intent(request)
    if request.headers.get("x-account-id") != current.account.id:
        raise HTTPException(412, "Account changed. Refresh and try again.", headers=_PRIVATE_HEADERS)
    payload = await _private_json(request, AccountExportRequest)
    if not await password_reset.allow_attempt(auth_service, current.account.id, "account-export", limit=5):
        raise HTTPException(429, "Too many attempts. Try again later.", headers={**_PRIVATE_HEADERS, "Retry-After": "900"})
    try:
        result = await export_account(auth_service, current.account.id, current.session.id, payload.password)
    except ExportAuthenticationError:
        raise HTTPException(403, "Password or session changed. Sign in again and retry.", headers=_PRIVATE_HEADERS) from None
    except ExportTooLarge:
        raise HTTPException(413, "This account exceeds the download limit. Use individual exports or contact support.",
                            headers=_PRIVATE_HEADERS) from None
    except Exception:
        raise HTTPException(503, "Account export is temporarily unavailable.", headers=_PRIVATE_HEADERS) from None
    response.headers.update(_PRIVATE_HEADERS)
    return result


@router.post("/delete-account", status_code=204)
async def remove_account(request: Request, current: CurrentSession = Depends(require_user)) -> Response:
    """Delete the signed-in account after reauthentication and explicit confirmation."""
    if request.headers.get("x-account-id") != current.account.id:
        raise HTTPException(412, "Account changed. Refresh and try again.", headers=_PRIVATE_HEADERS)
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "JSON is required.", headers=_PRIVATE_HEADERS)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 4096:
            raise HTTPException(413, "Request is too large.", headers=_PRIVATE_HEADERS)
        body.extend(chunk)
    try:
        payload = DeleteAccountRequest.model_validate_json(bytes(body))
    except (ValidationError, ValueError, UnicodeError):
        raise HTTPException(422, "Enter your password and type DELETE to confirm.", headers=_PRIVATE_HEADERS) from None
    if not await password_reset.allow_attempt(auth_service, current.account.id, "account-delete", limit=5):
        raise HTTPException(429, "Too many attempts. Try again later.", headers={**_PRIVATE_HEADERS, "Retry-After": "900"})
    try:
        result = await delete_account(auth_service, current.account.id, current.session.id, payload.password)
    except DeletionUnavailableError:
        raise HTTPException(503, "Account deletion is temporarily unavailable.", headers=_PRIVATE_HEADERS) from None
    except Exception:
        # Database or transport failures may contain sensitive values.
        raise HTTPException(503, "Account deletion could not be confirmed.", headers=_PRIVATE_HEADERS) from None
    if result == "invalid":
        raise HTTPException(403, "The current password is incorrect.", headers=_PRIVATE_HEADERS)
    if result == "pending":
        raise HTTPException(409, "Resolve your pending checkout before deleting your account.", headers=_PRIVATE_HEADERS)
    if result == "changed":
        raise HTTPException(409, "Your session or password changed. Sign in again and retry.", headers=_PRIVATE_HEADERS)
    # Revoked cookies are inert. Avoid clearing a newer session created while
    # this request was in flight in another tab.
    return Response(status_code=204, headers=_PRIVATE_HEADERS)


class ResetRequest(BaseModel):
    """An account email to receive a recovery link."""

    model_config = ConfigDict(extra="forbid", strict=True)
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class ResetConfirmation(BaseModel):
    """A single-use recovery token and replacement password."""

    model_config = ConfigDict(extra="forbid", strict=True)
    token: str = Field(min_length=43, max_length=43, pattern=r"^[A-Za-z0-9_-]+$")
    password: str = Field(min_length=8, max_length=256)


def _auth_address(request: Request) -> str:
    """Trust the edge address only inside the Worker runtime."""
    if sys.platform == "emscripten":
        return request.headers.get("cf-connecting-ip") or "unknown"
    return request.client.host if request.client else "unknown"


async def _deliver_recovery(address: str) -> None:
    """Issue and deliver after the response, with failures kept out of the response."""
    try:
        allowed = await password_reset.allow_attempt(
            auth_service, address.lower(), "recipient", limit=5, window_seconds=3600,
        )
        issued = await password_reset.issue_token(auth_service, address) if allowed else None
        if issued is not None:
            email, token = issued
            try:
                await asyncio.wait_for(send_email(
                    email, "Reset your CF Tracker password",
                    "Use this link to reset your password within 30 minutes. "
                    "If you did not request this, you can ignore this email.\n\n"
                    + public_url() + "/reset-password#token=" + token,
                    "password-reset/" + password_reset.token_hash(token),
                ), timeout=20)
            except Exception as exc:
                if isinstance(exc, EmailDeliveryError):
                    logger.warning("Password recovery email provider returned HTTP %s", exc.status)
                else:
                    logger.warning("Password recovery email delivery failed (%s)", type(exc).__name__)
                await password_reset.revoke_token(auth_service, token)
    except Exception as exc:
        # Issuance and cleanup failures must never disclose account existence or secrets.
        logger.warning("Password recovery processing failed (%s)", type(exc).__name__)


def _start_worker_recovery(address: str) -> None:
    """Keep delivery alive after a Worker response, with its request binding context."""
    from workers import wait_until  # type: ignore[import-not-found]  # noqa: PLC0415

    task = asyncio.create_task(_deliver_recovery(address))
    _recovery_tasks.add(task)
    task.add_done_callback(_recovery_tasks.discard)
    try:
        wait_until(task)
    except Exception:
        task.cancel()
        raise


@router.post("/forgot-password", openapi_extra=_json_body_schema(ResetRequest))
async def forgot_password(
    request: Request, response: Response, background_tasks: BackgroundTasks,
) -> dict[str, bool]:
    """Accept recovery requests without exposing account or provider timing."""
    payload = await _private_json(request, ResetRequest)
    response.headers.update(_PRIVATE_HEADERS)
    if not await password_reset.allow_attempt(auth_service, _auth_address(request), "request"):
        raise HTTPException(429, "Too many attempts. Please try again later.",
                            headers={**_PRIVATE_HEADERS, "Retry-After": str(password_reset.retry_after())})
    if not email_configured():
        raise HTTPException(503, "Password recovery email is temporarily unavailable.", headers=_PRIVATE_HEADERS)
    if sys.platform == "emscripten":
        _start_worker_recovery(payload.email)
    else:
        background_tasks.add_task(_deliver_recovery, payload.email)
    return {"success": True}


@router.post("/reset-password", openapi_extra=_json_body_schema(ResetConfirmation))
async def confirm_password_reset(request: Request, response: Response) -> dict[str, bool]:
    """Consume a recovery link and revoke all existing account sessions."""
    payload = await _private_json(request, ResetConfirmation)
    response.headers.update(_PRIVATE_HEADERS)
    if not await password_reset.allow_attempt(auth_service, _auth_address(request), "confirm"):
        raise HTTPException(429, "Too many attempts. Please try again later.",
                            headers={**_PRIVATE_HEADERS, "Retry-After": str(password_reset.retry_after())})
    if not await password_reset.reset_password(auth_service, payload.token, payload.password):
        raise HTTPException(400, "This reset link is invalid or has expired. Request a new one.", headers=_PRIVATE_HEADERS)
    return {"success": True}


class AccountWire(BaseModel):
    """The account shape on the wire: snake_case, matching the frontend."""

    id: str
    email: str
    is_admin: bool
    created_at: str
    last_login_at: str | None = None


class AccountResponse(BaseModel):
    """A bare account envelope.

    This is deliberately NOT the shared `APIResponse` envelope: the frontend
    reads `response.data.user`, so the body must be `{"user": {...}}`.
    """

    user: AccountWire


def _timestamp(value: float) -> str:
    """Format a stored timestamp as an ISO-8601 UTC string."""
    return datetime.fromtimestamp(value, tz=timezone.utc).isoformat()


def _account_wire(account: Account) -> AccountWire:
    """Serialise an account for the wire."""
    return AccountWire(
        id=account.id,
        email=account.email,
        is_admin=account.is_admin,
        created_at=_timestamp(account.created_at),
        last_login_at=(
            None if account.last_login_at is None else _timestamp(account.last_login_at)
        ),
    )


def _set_session_cookie(response: Response, session: Session) -> None:
    """Attach the session cookie for a freshly issued session."""
    settings = get_settings()
    token = session.token
    if token is None:
        raise HTTPException(status_code=500, detail="The session could not be issued.")
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=int(settings.session_ttl_days * 86400),
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/",
    )


async def _saved_handles_payload(user_id: str) -> SavedHandlesResponse:
    """Build the saved-handles payload for one account."""
    handles = await account_data_service.list_saved_handles(user_id)
    return SavedHandlesResponse(handles=[item.handle for item in handles])


@router.post("/register", response_model=AccountResponse, openapi_extra=_json_body_schema(RegistrationCredentials))
async def register(request: Request, response: Response) -> AccountResponse:
    """Create an ordinary account and sign it in."""
    payload = await _private_json(request, RegistrationCredentials)
    if not await password_reset.allow_attempt(
        auth_service, _auth_address(request), "register",
        limit=_REGISTRATION_LIMIT, window_seconds=_REGISTRATION_WINDOW,
    ):
        raise HTTPException(429, "Too many registration attempts. Try again later.",
                            headers={**_PRIVATE_HEADERS, "Retry-After": str(password_reset.retry_after(_REGISTRATION_WINDOW))})
    try:
        account = await auth_service.register(payload.email, payload.password)
        session = await auth_service.login(account.email, payload.password)
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail, headers=_PRIVATE_HEADERS) from exc
    response.headers.update(_PRIVATE_HEADERS)
    _set_session_cookie(response, session)
    return AccountResponse(user=_account_wire(session.account))


@router.post("/login", response_model=AccountResponse, openapi_extra=_json_body_schema(Credentials))
async def login(request: Request, response: Response) -> AccountResponse:
    """Verify credentials and issue a session."""
    payload = await _private_json(request, Credentials)
    # Reject oversized inputs before invoking the password derivation function.
    if not payload.email.strip() or len(payload.email) > 254 or len(payload.password) > 256:
        raise HTTPException(401, "Incorrect email or password.", headers=_PRIVATE_HEADERS)
    reservation = await login_throttle.reserve(auth_service, _auth_address(request), payload.email)
    if reservation is None:
        raise HTTPException(
            429, "Too many sign-in attempts. Please try again later.",
            headers={**_PRIVATE_HEADERS, "Retry-After": str(login_throttle.retry_after())},
        )
    try:
        session = await auth_service.login(payload.email, payload.password)
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail, headers=_PRIVATE_HEADERS) from exc
    try:
        await login_throttle.release_success(auth_service, reservation)
    except Exception as exc:
        # The session already exists. A failed refund must not strand the user.
        logger.warning("Sign-in budget refund failed (%s)", type(exc).__name__)
    response.headers.update(_PRIVATE_HEADERS)
    _set_session_cookie(response, session)
    return AccountResponse(user=_account_wire(session.account))


@router.post("/logout")
async def logout(request: Request) -> dict[str, bool]:
    """End the current session.

    Leave the cookie in place after revocation. A delayed logout response must
    not clear a newer login cookie from another tab. The revoked token is inert
    and expires normally or is replaced by the next login.
    """
    # Older same-origin browser clients send Origin without the custom header.
    require_browser_intent(request)
    settings = get_settings()
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        session = await auth_service.resolve_session(token)
        if session is not None:
            await auth_service.logout(session.id)
    return {"success": True}


@router.get("/me", response_model=AccountResponse)
async def me(current: CurrentSession = Depends(require_user)) -> AccountResponse:
    """Return the signed-in account."""
    return AccountResponse(user=_account_wire(current.account))


@router.get("/friends", response_model=APIResponse[FriendListResponse], responses=AUTH_REQUIRED)
async def get_account_friends(
    response: Response,
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[FriendListResponse]:
    """Return the signed-in account's application-level friend list."""
    stored_handles = await friends_service.list_friend_handles(current.account.id)
    entries: list[FriendListEntry] = []
    if stored_handles:
        try:
            lookup = await cf_api_service.get_users_info([key for _, key in stored_handles])
        except CodeforcesAPIError as error:
            raise HTTPException(status_code=error.status_code, detail=str(error.args[0]))
        for display_handle, friend_key in stored_handles:
            user = lookup.get(friend_key)
            entries.append(
                FriendListEntry(
                    handle=display_handle,
                    status="resolved" if user is not None else "unresolved",
                    user=user,
                )
            )
    _apply_cache_headers(response)
    return APIResponse(
        data=FriendListResponse(
            owner_handle=current.account.id,
            friends=entries,
            count=len(entries),
            limit=MAX_FRIENDS_PER_OWNER,
        ),
        message="Application-level friend list.",
    )


@router.post(
    "/friends",
    response_model=APIResponse[FriendMutationResponse],
    status_code=201,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Codeforces user not found"},
        409: {"model": ErrorResponse, "description": "Duplicate or list limit reached"},
    },
)
async def add_account_friend(
    request: FriendHandleRequest = Body(...),
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[FriendMutationResponse]:
    """Add a Codeforces user to the signed-in account's friend list."""
    friend_key = normalize_handle(request.friend_handle)
    try:
        user = await cf_api_service.get_user_info(friend_key)
    except CodeforcesAPIError as error:
        # Codeforces answers HTTP 400 for a handle that does not exist.
        if error.status_code in (404, 400):
            raise HTTPException(status_code=404, detail="Codeforces user not found.")
        raise HTTPException(status_code=error.status_code, detail=str(error.args[0]))
    try:
        count = await friends_service.add_friend(current.account.id, user.handle)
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
            owner_handle=current.account.id,
            friend=FriendListEntry(handle=user.handle, status="resolved", user=user),
            count=count,
            limit=MAX_FRIENDS_PER_OWNER,
        ),
        message="Friend added.",
    )


@router.delete(
    "/friends/{friend_handle}",
    response_model=APIResponse[FriendRemovalResponse],
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Friend is not in this list"},
    },
)
async def remove_account_friend(
    friend_handle: str = Path(
        ..., description="Codeforces handle", min_length=1, max_length=24
    ),
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[FriendRemovalResponse]:
    """Remove a friend from the signed-in account's list.

    The handle travels in the path and no request body is read: several
    proxies and edge adapters drop a DELETE body.
    """
    removal = await friends_service.remove_friend(
        current.account.id, friend_handle.strip().lower()
    )
    if removal is None:
        raise HTTPException(
            status_code=404,
            detail="Friend is not in this application-level list.",
        )
    removed_handle, removed_count = removal
    return APIResponse(
        data=FriendRemovalResponse(
            owner_handle=current.account.id,
            friend_handle=removed_handle,
            count=removed_count,
            limit=MAX_FRIENDS_PER_OWNER,
        ),
        message="Friend removed.",
    )


def _practice_account(request: Request, response: Response, current: CurrentSession = Depends(require_user)) -> CurrentSession:
    """Reject queue operations started under a different signed-in account."""
    if request.headers.get("x-practice-account") != current.account.id:
        raise HTTPException(412, "Account changed. Refresh and try again.", headers=_PRIVATE_HEADERS)
    response.headers.update(_PRIVATE_HEADERS)
    return current


@router.get(
    "/practice/{handle}/progress", response_model=APIResponse[dict[str, int]], responses=AUTH_REQUIRED
)
async def get_practice_progress(handle: str = Path(..., min_length=1, max_length=24), current: CurrentSession = Depends(_practice_account)) -> APIResponse[dict[str, int]]:
    return APIResponse(data=await account_data_service.practice_progress(current.account.id, handle))


@router.get(
    "/practice/{handle}", response_model=APIResponse[PracticeItems], responses=AUTH_REQUIRED
)
async def get_practice(handle: str = Path(..., min_length=1, max_length=24), current: CurrentSession = Depends(_practice_account)) -> APIResponse[PracticeItems]:
    return APIResponse(data=PracticeItems(items=await account_data_service.list_practice(current.account.id, handle)))


@router.post(
    "/practice/{handle}", response_model=APIResponse[PracticeItems], responses=AUTH_REQUIRED
)
async def save_practice(payload: PracticeItem, handle: str = Path(..., min_length=1, max_length=24), current: CurrentSession = Depends(_practice_account)) -> APIResponse[PracticeItems]:
    await account_data_service.save_practice(current.account.id, handle, payload)
    return APIResponse(data=PracticeItems(items=await account_data_service.list_practice(current.account.id, handle)))


@router.delete(
    "/practice/{handle}/{contest_id}/{index}", response_model=APIResponse[PracticeItems], responses=AUTH_REQUIRED
)
async def remove_practice(handle: str = Path(..., min_length=1, max_length=24), contest_id: int = Path(..., gt=0), index: str = Path(..., min_length=1, max_length=32), current: CurrentSession = Depends(_practice_account)) -> APIResponse[PracticeItems]:
    await account_data_service.remove_practice(current.account.id, handle, contest_id, index)
    return APIResponse(data=PracticeItems(items=await account_data_service.list_practice(current.account.id, handle)))


@router.put(
    "/practice/{handle}/solved", response_model=APIResponse[PracticeItems], responses=AUTH_REQUIRED
)
async def mark_practice_solved(payload: PracticeItem, handle: str = Path(..., min_length=1, max_length=24), current: CurrentSession = Depends(_practice_account)) -> APIResponse[PracticeItems]:
    await account_data_service.mark_practice_solved(current.account.id, handle, payload)
    return APIResponse(data=PracticeItems(items=await account_data_service.list_practice(current.account.id, handle)))


@router.get(
    "/saved-handles", response_model=APIResponse[SavedHandlesResponse], responses=AUTH_REQUIRED
)
async def get_saved_handles(
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[SavedHandlesResponse]:
    """Return the handles the signed-in account keeps."""
    return APIResponse(data=await _saved_handles_payload(current.account.id))


@router.post(
    "/saved-handles", response_model=APIResponse[SavedHandlesResponse], responses=AUTH_REQUIRED
)
async def add_saved_handle(
    payload: SavedHandleInput = Body(...),
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[SavedHandlesResponse]:
    """Save one handle for the signed-in account."""
    await account_data_service.add_saved_handle(current.account.id, payload.handle)
    return APIResponse(data=await _saved_handles_payload(current.account.id))


@router.delete(
    "/saved-handles/{handle}", response_model=APIResponse[SavedHandlesResponse], responses=AUTH_REQUIRED
)
async def remove_saved_handle(
    handle: str = Path(..., description="Codeforces handle", min_length=1, max_length=24),
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[SavedHandlesResponse]:
    """Remove one saved handle from the signed-in account."""
    await account_data_service.remove_saved_handle(current.account.id, handle)
    return APIResponse(data=await _saved_handles_payload(current.account.id))


@router.get(
    "/preferences", response_model=APIResponse[PreferencesResponse], responses=AUTH_REQUIRED
)
async def get_preferences(
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[PreferencesResponse]:
    """Return the signed-in account's appearance preferences."""
    preferences = await account_data_service.get_preferences(current.account.id)
    return APIResponse(data=PreferencesResponse(preferences=preferences))


@router.put(
    "/preferences",
    response_model=APIResponse[PreferencesResponse],
    responses={
        400: {"model": ErrorResponse, "description": "Unknown appearance value"},
        401: {"model": ErrorResponse, "description": "Authentication required"},
    },
)
async def put_preferences(
    payload: PreferencesPayload = Body(...),
    current: CurrentSession = Depends(_account_data_owner),
) -> APIResponse[PreferencesResponse]:
    """Replace the signed-in account's appearance preferences."""
    try:
        preferences = AppearancePreferences.model_validate(
            {
                "theme": payload.preferences.theme,
                "color_scheme": payload.preferences.color_scheme,
                "atmosphere": payload.preferences.atmosphere,
                "motion": payload.preferences.motion,
            }
        )
    except ValidationError as error:
        raise HTTPException(
            status_code=400, detail="Unknown appearance preference value."
        ) from error
    await account_data_service.set_preferences(current.account.id, preferences)
    return APIResponse(data=PreferencesResponse(preferences=preferences))
