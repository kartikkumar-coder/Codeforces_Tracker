"""OpenAPI/Swagger documentation for the backend API."""
from fastapi import FastAPI
from fastapi.openapi.utils import get_openapi
from typing import Dict, Any

from backend.config import get_settings


def custom_openapi(app: FastAPI) -> Dict[str, Any]:
    """Generate custom OpenAPI schema."""
    if app.openapi_schema:
        return app.openapi_schema

    openapi_schema = get_openapi(
        title="Codeforces Tracker API",
        version="1.0.0",
        description="""
## Codeforces Tracker API

A comprehensive API for tracking Codeforces competitive programming statistics.

### Features
- User profile and rating history
- Submission analysis and statistics
- Problem solving analytics
- Contest performance tracking
- Activity heatmaps
- Application-level friend lists

### Application-level friend lists
Each list is one-directional from the owner handle in the URL to the stored friend
handles. A list can contain at most 50 entries and is stored separately from cached API
responses. GET resolves stored Codeforces profiles concurrently; a profile that no longer
exists remains in the list with status `unresolved`. POST stores the canonical Codeforces
handle spelling after resolving the candidate, and DELETE removes a case-insensitive match.
**Adding and removing entries require a signed-in account**; the read routes stay open.

### Authentication
Most of the API stays open to guests, so a visitor can track any Codeforces handle
without an account. **Accounts are optional** and unlock persistence: an account owns its
saved handles, its friend list and its appearance settings.

- `POST /api/auth/register` and `POST /api/auth/login` accept an email and a password
  and set a session cookie. The cookie is `HttpOnly`, so scripts can never read it; the
  browser sends it automatically.
- `POST /api/auth/logout` revokes the session. Send `X-Requested-With: XMLHttpRequest`
  or a matching same-origin `Origin` header. The revoked cookie expires normally.
- `GET /api/auth/me` returns the signed-in account, or `401` when there is none.
- The cache-management routes are **administrator-only**. An anonymous caller, a
  non-administrator and a deployment with no administrator configured all receive
  `404`, so those routes are not discoverable.
- Sessions are opaque random tokens stored only as a hash. Password recovery
  uses a short-lived, single-use link sent to the account email.

Rate limiting is applied per IP address.

### Rate Limits
- 100 requests per minute per IP
- Exceeding limits returns 429 status code

### Caching
Responses are cached for 1 hour by default to reduce load on Codeforces API.

### Error Handling
All errors follow a consistent format:
```json
{
  "success": false,
  "error": "Error message",
  "detail": "Additional details",
  "status_code": 400
}
```
        """,
        routes=app.routes,
        tags=[
            {
                "name": "users",
                "description": "User profile and statistics endpoints",
            },
            {
                "name": "general",
                "description": "General endpoints (contests, problems, health)",
            },
            {
                "name": "cache",
                "description": "Cache management endpoints (administrator only)",
            },
            {
                "name": "auth",
                "description": "Account registration, sign-in and session endpoints",
            },
            {
                "name": "health",
                "description": "Health check endpoints",
            },
        ],
    )

    # Add security schemes
    openapi_schema["components"]["securitySchemes"] = {
        "SessionCookie": {
            "type": "apiKey",
            "in": "cookie",
            "name": get_settings().session_cookie_name,
            "description": (
                "The opaque session cookie set by /api/auth/login and "
                "/api/auth/register. It is HttpOnly, so only the browser can "
                "send it."
            ),
        }
    }

    # Add global security requirement (optional for now)
    openapi_schema["security"] = []

    # Add common response schemas
    openapi_schema["components"]["schemas"]["ErrorResponse"] = {
        "type": "object",
        "properties": {
            "success": {"type": "boolean", "example": False},
            "error": {"type": "string", "example": "User not found"},
            "detail": {"type": "string", "example": "User with handle 'invalid' not found"},
            "status_code": {"type": "integer", "example": 404},
        },
        "required": ["success", "error", "status_code"],
    }

    openapi_schema["components"]["schemas"]["APIResponse"] = {
        "type": "object",
        "properties": {
            "success": {"type": "boolean", "example": True},
            "data": {"type": "object"},
            "error": {"type": "string", "nullable": True},
            "message": {"type": "string", "nullable": True},
        },
        "required": ["success"],
    }

    # Add server info
    openapi_schema["servers"] = [
        {"url": "http://localhost:8000", "description": "Development server"},
        {"url": "https://api.cf-tracker.example.com", "description": "Production server"},
    ]

    app.openapi_schema = openapi_schema
    return app.openapi_schema


def setup_openapi(app: FastAPI) -> None:
    """Setup OpenAPI documentation for the app."""
    # setattr mirrors FastAPI's documented instance override without the method-assignment type error.
    setattr(app, "openapi", lambda: custom_openapi(app))

    # Add custom routes for documentation
    @app.get("/openapi.json", include_in_schema=False)
    async def get_openapi_json():
        return custom_openapi(app)

    @app.get("/docs/swagger", include_in_schema=False)
    async def swagger_ui():
        from fastapi.responses import HTMLResponse
        return HTMLResponse("""
        <!DOCTYPE html>
        <html>
        <head>
            <title>Codeforces Tracker API - Swagger UI</title>
            <link rel="stylesheet" type="text/css" href="https://unpkg.com/swagger-ui-dist@5.9.0/swagger-ui.css" />
        </head>
        <body>
            <div id="swagger-ui"></div>
            <script src="https://unpkg.com/swagger-ui-dist@5.9.0/swagger-ui-bundle.js"></script>
            <script>
                window.onload = function() {
                    SwaggerUIBundle({
                        url: '/openapi.json',
                        dom_id: '#swagger-ui',
                        deepLinking: true,
                        presets: [SwaggerUIBundle.presets.apis],
                        layout: "BaseLayout",
                    });
                };
            </script>
        </body>
        </html>
        """)

    @app.get("/docs/redoc", include_in_schema=False)
    async def redoc_ui():
        from fastapi.responses import HTMLResponse
        return HTMLResponse("""
        <!DOCTYPE html>
        <html>
        <head>
            <title>Codeforces Tracker API - ReDoc</title>
            <script src="https://cdn.redoc.ly/redoc/latest/bundles/redoc.standalone.js"></script>
        </head>
        <body>
            <redoc spec-url="/openapi.json"></redoc>
            <script>
                Redoc.init('/openapi.json', {
                    scrollYOffset: 50,
                    hideLoading: true,
                });
            </script>
        </body>
        </html>
        """)
