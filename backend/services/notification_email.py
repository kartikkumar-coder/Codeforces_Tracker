"""Resend delivery for opted-in, verified account email addresses."""
from __future__ import annotations

import os
import sys

import httpx

from backend.storage import get_request_environment


class EmailDeliveryError(Exception):
    """A provider rejection, safe to log without message contents."""

    def __init__(self, status: int) -> None:
        super().__init__(f"Email provider returned HTTP {status}.")
        self.status = status


def _setting(name: str) -> str:
    env = get_request_environment()
    if env is not None:
        value = getattr(env, name, "")
        return str(value) if value else ""
    return os.getenv(name, "")


def email_configured() -> bool:
    return bool(_setting("RESEND_API_KEY") and _setting("NOTIFICATION_FROM_EMAIL")
                and _setting("NOTIFICATION_PUBLIC_URL").startswith("https://"))


def public_url() -> str:
    return _setting("NOTIFICATION_PUBLIC_URL").rstrip("/")


async def send_email(recipient: str, subject: str, text: str, key: str) -> None:
    """Send with a stable idempotency key. Raise on any delivery failure."""
    if not email_configured():
        raise RuntimeError("Email delivery is not configured.")
    headers = {
        "Authorization": "Bearer " + _setting("RESEND_API_KEY"),
        "Content-Type": "application/json",
        "Idempotency-Key": key,
    }
    payload = {
        "from": _setting("NOTIFICATION_FROM_EMAIL"),
        "to": [recipient],
        "subject": subject,
        "text": text,
    }
    if sys.platform == "emscripten":
        import json
        from js import Object, fetch  # type: ignore[import-not-found]
        from pyodide.ffi import to_js  # type: ignore[import-not-found]

        options = to_js(
            {"method": "POST", "headers": headers, "body": json.dumps(payload)},
            dict_converter=Object.fromEntries,
        )
        response = await fetch("https://api.resend.com/emails", options)
        if not response.ok:
            raise EmailDeliveryError(int(response.status))
    else:
        async with httpx.AsyncClient(timeout=20) as client:
            response_http = await client.post(
                "https://api.resend.com/emails", headers=headers, json=payload
            )
            if not response_http.is_success:
                raise EmailDeliveryError(response_http.status_code)
