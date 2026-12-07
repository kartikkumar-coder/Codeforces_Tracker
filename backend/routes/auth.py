"""Account routes: register, login, logout and the current session."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from backend.config import get_settings
from backend.middleware import CurrentSession, require_user
from backend.services import auth_service
from backend.services.auth import Account, AuthError, Session

router = APIRouter(prefix="/auth", tags=["auth"])


class Credentials(BaseModel):
    """The credentials sent to register or to log in."""

    email: str
    password: str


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


def _clear_session_cookie(response: Response) -> None:
    """Remove the session cookie."""
    settings = get_settings()
    response.delete_cookie(key=settings.session_cookie_name, path="/")


@router.post("/register", response_model=AccountResponse)
async def register(payload: Credentials, response: Response) -> AccountResponse:
    """Create an ordinary account and sign it in."""
    try:
        account = await auth_service.register(payload.email, payload.password)
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    session = await auth_service.create_session(account)
    _set_session_cookie(response, session)
    return AccountResponse(user=_account_wire(session.account))


@router.post("/login", response_model=AccountResponse)
async def login(payload: Credentials, response: Response) -> AccountResponse:
    """Verify credentials and issue a session."""
    try:
        session = await auth_service.login(payload.email, payload.password)
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    _set_session_cookie(response, session)
    return AccountResponse(user=_account_wire(session.account))


@router.post("/logout")
async def logout(request: Request, response: Response) -> dict[str, bool]:
    """End the current session.

    Signing out always succeeds locally: the cookie is cleared even when the
    session was already gone, so a stale browser can always sign out.
    """
    settings = get_settings()
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        session = await auth_service.resolve_session(token)
        if session is not None:
            await auth_service.logout(session.id)
    _clear_session_cookie(response)
    return {"success": True}


@router.get("/me", response_model=AccountResponse)
async def me(current: CurrentSession = Depends(require_user)) -> AccountResponse:
    """Return the signed-in account."""
    return AccountResponse(user=_account_wire(current.account))
