"""Read-only public support contact information."""
from __future__ import annotations

import re

from fastapi import APIRouter, Response

from backend.config import get_settings
from backend.storage import get_request_environment

router = APIRouter(prefix="/support", tags=["support"])

# A deliberately small ASCII mailbox syntax. Excludes URI delimiters, headers,
# whitespace and control characters so the value is safe in a mailto link.
_LOCAL = re.compile(r"[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*")
_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
_TLD = re.compile(r"(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})", re.IGNORECASE)


def public_support_email() -> str | None:
    """Return only an explicitly configured, safe public mailbox."""
    env = get_request_environment()
    value = getattr(env, "SUPPORT_PUBLIC_EMAIL", "") if env is not None else get_settings().support_public_email
    if not isinstance(value, str) or len(value) > 254 or value.count("@") != 1:
        return None
    local, domain = value.split("@")
    labels = domain.split(".")
    if (not 1 <= len(local) <= 64 or not _LOCAL.fullmatch(local) or len(labels) < 2
            or not all(_LABEL.fullmatch(label) for label in labels) or not _TLD.fullmatch(labels[-1])):
        return None
    return value


@router.get("")
async def support(response: Response) -> dict[str, str | None]:
    """Expose no account, provider or other environment settings."""
    response.headers["Cache-Control"] = "no-store"
    return {"email": public_support_email()}
