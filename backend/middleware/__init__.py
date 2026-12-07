"""Middleware for logging, rate limiting, and error handling."""
import time
import logging
from typing import Callable, Dict
from collections import defaultdict
from dataclasses import dataclass

from fastapi import Request, Response, HTTPException
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

from backend.config import get_settings
from backend.services.auth import Account, Session, auth_service

logger = logging.getLogger(__name__)


class LoggingMiddleware(BaseHTTPMiddleware):
    """Middleware for request/response logging."""

    def __init__(self, app: ASGIApp):
        super().__init__(app)
        self.settings = get_settings()

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        start_time = time.time()

        # Log request
        logger.info(
            f"Request: {request.method} {request.url.path}",
            extra={
                "method": request.method,
                "path": request.url.path,
                "query_params": dict(request.query_params),
                "client_ip": request.client.host if request.client else None,
            },
        )

        try:
            response = await call_next(request)
        except Exception as e:
            # Log exception
            process_time = time.time() - start_time
            logger.exception(
                f"Request failed: {request.method} {request.url.path} - {str(e)}",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "process_time": process_time,
                    "error": str(e),
                },
            )
            raise

        process_time = time.time() - start_time

        # Log response
        logger.info(
            f"Response: {request.method} {request.url.path} - {response.status_code}",
            extra={
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "process_time": process_time,
            },
        )

        # Add timing header
        response.headers["X-Process-Time"] = str(process_time)

        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Simple in-memory rate limiting middleware."""

    def __init__(self, app: ASGIApp):
        super().__init__(app)
        self.settings = get_settings()
        self.requests: Dict[str, list] = defaultdict(list)

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if not self.settings.rate_limit_enabled:
            return await call_next(request)

        # Skip rate limiting for health checks
        if request.url.path in ("/health", "/general/health", "/general/cache/stats"):
            return await call_next(request)

        # Get client identifier (IP + User-Agent for basic identification)
        client_ip = request.client.host if request.client else "unknown"
        user_agent = request.headers.get("user-agent", "unknown")
        client_key = f"{client_ip}:{hash(user_agent) % 10000}"

        current_time = time.time()
        window_start = current_time - self.settings.rate_limit_window

        # Clean old requests
        self.requests[client_key] = [
            req_time for req_time in self.requests[client_key] if req_time > window_start
        ]

        # Check rate limit
        if len(self.requests[client_key]) >= self.settings.rate_limit_requests:
            logger.warning(f"Rate limit exceeded for {client_key}")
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
        self.requests[client_key].append(current_time)

        return await call_next(request)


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
            logger.exception(f"Unhandled error: {str(e)}", extra={"path": request.url.path})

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


def setup_middleware(app):
    """Setup all middleware for the application."""
    settings = get_settings()

    # Add middleware in order (last added = first executed)
    app.add_middleware(ErrorHandlingMiddleware)
    app.add_middleware(RateLimitMiddleware)

    if settings.log_level != "OFF":
        app.add_middleware(LoggingMiddleware)