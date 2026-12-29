"""Middleware for logging, rate limiting, and error handling."""
import time
import logging
from typing import Callable
from dataclasses import dataclass
from uuid import uuid4

from fastapi import Request, Response, HTTPException
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

from backend.config import get_settings
from backend.services.auth import Account, Session, auth_service

logger = logging.getLogger(__name__)


def _route_template(request: Request) -> str:
    """Return a route pattern without user-supplied path or query values."""
    route = request.scope.get("route")
    return getattr(route, "path", None) or "<unmatched>"


class LoggingMiddleware(BaseHTTPMiddleware):
    """Middleware for request/response logging."""

    def __init__(self, app: ASGIApp):
        super().__init__(app)
        self.settings = get_settings()

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Feedback must never enter application request logs with client metadata.
        if request.url.path.rstrip("/") in {"/api/general/feedback", "/api/general/performance", "/api/general/first-session",
                                          "/api/general/practice-experiment"}:
            return await call_next(request)
        start_time = time.time()

        try:
            response = await call_next(request)
        except Exception as e:
            process_time = time.time() - start_time
            logger.error(
                "Request failed: %s %s (%s)", request.method, _route_template(request), type(e).__name__,
                extra={
                    "method": request.method,
                    "path": _route_template(request),
                    "process_time": process_time,
                    "error_type": type(e).__name__,
                },
            )
            raise

        process_time = time.time() - start_time

        # Log response
        logger.info(
            "Response: %s %s - %s", request.method, _route_template(request), response.status_code,
            extra={
                "method": request.method,
                "path": _route_template(request),
                "status_code": response.status_code,
                "process_time": process_time,
            },
        )

        # Add timing header
        response.headers["X-Process-Time"] = str(process_time)

        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """In-memory rate limiting, scoped to one worker isolate.

    The counter never leaves the isolate: a genuinely shared counter would
    cost a D1 row write per request against the Free plan's
    100 000-rows-written-per-day quota. The strict global limit is spent on
    the upstream pacer instead.
    """

    # The routers are mounted under "/api" (main.py), so the health check
    # answers at "/api/general/health"; "/health" is the app-level copy.
    # Feedback has its own local and shared limits, without logging client addresses.
    EXEMPT_PATHS = frozenset({"/health", "/api/general/health", "/api/general/feedback"})

    # Cloudflare overwrites this header at the edge, so it is the only address
    # that can be trusted here. A client-supplied "X-Forwarded-For" chain is
    # ignored on purpose.
    TRUSTED_IP_HEADER = "cf-connecting-ip"

    # Client keys whose last request fell out of the window are dropped once
    # the table grows past this size, so the per-request fallback keys cannot
    # grow the table without end.
    MAX_TRACKED_CLIENTS = 1000

    def __init__(self, app: ASGIApp):
        super().__init__(app)
        self.settings = get_settings()
        self.requests: dict[str, list[float]] = {}

    def _client_address(self, request: Request) -> str:
        """Return the address that identifies this request's bucket.

        Cloudflare overwrites CF-Connecting-IP at the edge, so it is the only
        address that can be trusted here. Without it the caller is unknown, so
        the request gets an address of its own: a shared constant would turn
        the limit into one global bucket for the whole platform.
        """
        address = request.headers.get(self.TRUSTED_IP_HEADER, "").strip()
        if address:
            return address
        return f"unknown-{uuid4().hex}"

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if not self.settings.rate_limit_enabled:
            return await call_next(request)

        # Skip rate limiting for health checks
        if request.url.path in self.EXEMPT_PATHS or request.url.path.rstrip("/") in {
            "/api/general/feedback", "/api/general/first-session",
        }:
            return await call_next(request)

        # The bucket is the client address alone, so rotating a User-Agent
        # cannot bypass the limit. Client identifiers are never logged.
        client_address = self._client_address(request)

        current_time = time.time()
        window_start = current_time - self.settings.rate_limit_window

        # Popping and re-inserting keeps the table ordered least-recently-used.
        bucket = [
            req_time
            for req_time in self.requests.pop(client_address, [])
            if req_time > window_start
        ]

        # Check rate limit
        if len(bucket) >= self.settings.rate_limit_requests:
            logger.warning("Rate limit exceeded")
            self.requests[client_address] = bucket
            self._forget_least_recent_clients()
            return JSONResponse(
                status_code=429,
                content={
                    "success": False,
                    "error": "Rate limit exceeded",
                    "detail": f"Maximum {self.settings.rate_limit_requests} requests per {self.settings.rate_limit_window} seconds",
                    "status_code": 429,
                },
            )

        # Record request
        bucket.append(current_time)
        self.requests[client_address] = bucket
        self._forget_least_recent_clients()

        return await call_next(request)

    def _forget_least_recent_clients(self) -> None:
        """Keep the tracked-client table from growing without end."""
        overflow = len(self.requests) - self.MAX_TRACKED_CLIENTS
        for _ in range(overflow):
            del self.requests[next(iter(self.requests))]



class ErrorHandlingMiddleware(BaseHTTPMiddleware):
    """Middleware for consistent error handling."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        try:
            return await call_next(request)
        except HTTPException:
            # Re-raise HTTP exceptions (they're handled by FastAPI)
            raise
        except Exception as e:
            # Log unexpected errors
            logger.error("Unhandled error (%s)", type(e).__name__, extra={"path": _route_template(request)})

            # Return generic error response
            return JSONResponse(
                status_code=500,
                content={
                    "success": False,
                    "error": "Internal server error",
                    "detail": "An unexpected error occurred. Please try again later.",
                    "status_code": 500,
                },
            )


@dataclass(frozen=True, slots=True)
class CurrentSession:
    """The authenticated session behind a request."""

    session: Session
    account: Account


async def require_user(request: Request) -> CurrentSession:
    """Resolve the session cookie into the signed-in account."""
    settings = get_settings()
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required.")
    session = await auth_service.resolve_session(token)
    if session is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    return CurrentSession(session=session, account=session.account)


async def require_admin(request: Request) -> CurrentSession:
    """Resolve the session cookie and require administrator rights.

    An anonymous caller, a non-admin account and a deployment with no admin
    configured all receive the SAME 404. The endpoints answer as if they did
    not exist, so they are not discoverable.
    """
    settings = get_settings()
    token = request.cookies.get(settings.session_cookie_name)
    session = await auth_service.resolve_session(token) if token else None
    if session is None or not session.account.is_admin:
        raise HTTPException(status_code=404, detail="Not Found")
    return CurrentSession(session=session, account=session.account)


def require_browser_intent(request: Request) -> None:
    """Reject simple cross-origin requests to cookie-authenticated mutations."""
    origin = request.headers.get("origin")
    same_origin = origin == f"{request.url.scheme}://{request.url.netloc}"
    if request.headers.get("x-requested-with") != "XMLHttpRequest" and not same_origin:
        raise HTTPException(403, "Invalid request.", headers={"Cache-Control": "no-store"})


async def require_admin_mutation(request: Request) -> CurrentSession:
    """Preserve the private admin gate before checking mutation intent."""
    current = await require_admin(request)
    require_browser_intent(request)
    return current


def setup_middleware(app):
    """Setup all middleware for the application."""
    settings = get_settings()

    # Add middleware in order (last added = first executed)
    app.add_middleware(ErrorHandlingMiddleware)
    app.add_middleware(RateLimitMiddleware)

    if settings.log_level != "OFF":
        app.add_middleware(LoggingMiddleware)
