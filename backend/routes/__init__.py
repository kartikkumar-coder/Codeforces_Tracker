"""Backend routes package."""
from backend.routes.users import router as users_router
from backend.routes.general import router as general_router

__all__ = ["users_router", "general_router"]