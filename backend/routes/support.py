"""Read-only public support contact information."""
from __future__ import annotations

from fastapi import APIRouter, Response

from backend.services.support_contact import public_support_email

router = APIRouter(prefix="/support", tags=["support"])

@router.get("")
async def support(response: Response) -> dict[str, str | None]:
    """Expose no account, provider or other environment settings."""
    response.headers["Cache-Control"] = "no-store"
    return {"email": public_support_email()}
