"""Codeforces Tracker Backend - Modular FastAPI Application."""
import asyncio
import sys
import time
from contextlib import suppress
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from backend.config import get_settings
from backend.utils import setup_logging, get_logger
from backend.services import auth_service, cache_service, cf_api_service, friends_service
from backend.middleware import CurrentSession, require_admin, require_admin_mutation, setup_middleware
from backend.middleware.security_headers import SecurityHeadersMiddleware
from backend.routes import auth_router, users_router, general_router
from backend.routes.notifications import router as notifications_router
from backend.routes.peer_study import router as peer_study_router
from backend.routes.billing import router as billing_router
from backend.routes.support import router as support_router
from backend.services.practice_catalog_index import practice_catalog_index_store
from backend.services.peer_study import peer_study_service
from backend.services.notifications import notification_service
from backend.services.support_conversations import support_service
from backend.services.workflow_schema import WORKFLOW_SCHEMA
from backend.notification_job import local_notification_loop
from backend.models import HealthCheckResponse, APIResponse
from backend.docs.openapi import setup_openapi
from backend.site_routes import is_spa_path


# Setup logging
setup_logging()
logger = get_logger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan handler."""
    # The Worker runs this lifespan once per request, and its deployment
    # snapshot freezes the wall clock at zero. A monotonic baseline captured
    # here is valid on both runtimes: elapsed process time natively, and the
    # duration of the current request lifespan on the Worker.
    app.state.startup_time = time.monotonic()
    # Startup
    logger.info(f"Starting {settings.app_name} v{settings.app_version}")
    logger.info(f"Environment: {settings.environment}")

    # Initialize database
    await cache_service.init_db()
    await practice_catalog_index_store.init_db()
    await friends_service.init_db()
    await auth_service.init_db()
    await peer_study_service.init_db()
    await notification_service.init_db()
    await support_service.init_db()
    if sys.platform != "emscripten":
        await auth_service.database.init_schema(WORKFLOW_SCHEMA)
    logger.info("Cache database initialized")
    logger.info("Friends database initialized")
    logger.info("Account database initialized")

    # Warm up Codeforces API service
    await cf_api_service._get_client()
    logger.info("HTTP client initialized")

    task = None if sys.platform == "emscripten" else asyncio.create_task(local_notification_loop())
    yield

    # Shutdown
    logger.info("Shutting down...")
    if task is not None:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
    await cf_api_service.close()
    logger.info("HTTP client closed")


# Create FastAPI app
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Codeforces Tracker API - Track competitive programming stats",
    docs_url="/docs" if settings.debug else None,
    redoc_url="/redoc" if settings.debug else None,
    lifespan=lifespan,
)
app.state.startup_time = time.monotonic()

# Setup OpenAPI documentation
setup_openapi(app)

# Setup middleware
setup_middleware(app)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=settings.cors_allow_credentials,
    allow_methods=settings.cors_allow_methods,
    allow_headers=settings.cors_allow_headers,
    expose_headers=["X-CF-Stale", "X-CF-Cache", "X-CF-Cache-Expired-At"],
)
# Include security headers on CORS preflight responses as well as API responses.
app.add_middleware(SecurityHeadersMiddleware)

# Include routers
app.include_router(users_router, prefix="/api")
app.include_router(general_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(notifications_router, prefix="/api")
app.include_router(peer_study_router, prefix="/api")
app.include_router(billing_router, prefix="/api")
app.include_router(support_router, prefix="/api")


REPOSITORY_ROOT = Path(__file__).resolve().parent
DIST_ROOT = REPOSITORY_ROOT / "dist"
STATIC_ROOT = REPOSITORY_ROOT / "static"
PUBLIC_ROOT = REPOSITORY_ROOT / "public"


# Serve React build from dist folder (production)
if (DIST_ROOT / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST_ROOT / "assets"), name="assets")
if STATIC_ROOT.is_dir():
    app.mount("/static", StaticFiles(directory=STATIC_ROOT), name="static")


# Health check endpoint (also available at /health via general router)
@app.get("/health", response_model=HealthCheckResponse, include_in_schema=False)
async def health_check() -> HealthCheckResponse:
    """Health check endpoint."""
    return HealthCheckResponse(
        status="healthy",
        version=settings.app_version,
        timestamp=datetime.now(timezone.utc),
        uptime_seconds=time.monotonic() - app.state.startup_time,
    )


# API version endpoint
@app.get("/api/version", response_model=APIResponse[dict])
async def api_version() -> APIResponse[dict]:
    """Get API version information."""
    return APIResponse(data={
        "name": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
    })


# Cache management endpoints
@app.get("/api/cache/stats", response_model=APIResponse[dict])
async def cache_stats(
    current: CurrentSession = Depends(require_admin),
) -> APIResponse[dict]:
    """Get cache statistics."""
    return APIResponse(data=await cache_service.get_stats())


@app.post("/api/cache/clear", response_model=APIResponse[dict])
async def clear_cache(
    current: CurrentSession = Depends(require_admin_mutation),
) -> APIResponse[dict]:
    """Clear all cache entries."""
    count = await cache_service.clear()
    return APIResponse(data={"cleared_entries": count}, message=f"Cleared {count} cache entries")


# Serve the application and generated public pages.
@app.get("/{full_path:path}")
async def serve_spa(full_path: str) -> Response:
    """Serve React SPA for all non-API routes (SPA fallback)."""
    # Don't intercept API routes
    if full_path == "api" or full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")

    public_root = PUBLIC_ROOT.resolve()
    public_file = (PUBLIC_ROOT / full_path.lstrip("/")).resolve()
    if (
        public_file != public_root
        and public_file.is_relative_to(public_root)
        and public_file.is_file()
    ):
        return FileResponse(public_file)

    # Serve generated topic pages, sitemap and other built assets directly.
    dist_root = DIST_ROOT.resolve()
    dist_file = (DIST_ROOT / full_path.lstrip("/")).resolve()
    if dist_file.is_relative_to(dist_root):
        if dist_file.is_dir():
            dist_file = dist_file / "index.html"
        if dist_file.is_file():
            return FileResponse(dist_file)

    if not is_spa_path("/" + full_path):
        not_found = PUBLIC_ROOT / "404.html"
        if not_found.is_file():
            return FileResponse(not_found, status_code=404)
        raise HTTPException(status_code=404, detail="Page not found")

    # Serve the app shell for recognized client routes.
    index_file = DIST_ROOT / "index.html"
    if index_file.is_file():
        return FileResponse(index_file)

    # Fallback for development
    return HTMLResponse(
        content=f"""
        <html>
            <head><title>{settings.app_name}</title></head>
            <body style="font-family: system-ui; padding: 2rem; text-align: center;">
                <h1>{settings.app_name}</h1>
                <p>Frontend not built. Run <code>npm run build</code> to build the React app.</p>
                <p>API is running at <a href="/docs">/docs</a></p>
            </body>
        </html>
        """,
        status_code=200,
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.debug,
        workers=settings.workers if not settings.debug else 1,
        log_level=settings.log_level.lower(),
    )
