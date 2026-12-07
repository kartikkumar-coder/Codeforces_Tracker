"""Backend routes package."""
from backend.routes.users import router as users_router
from backend.routes.general import router as general_router
from backend.routes.auth import router as auth_router

__all__ = ["users_router", "general_router", "auth_router"]