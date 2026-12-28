"""Transactional email delivery for account recovery and notifications."""
from __future__ import annotations

import json
import os
import re
import sys
import uuid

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
    provider = _provider()
    key_name = {"resend": "RESEND_API_KEY", "brevo": "BREVO_API_KEY"}.get(provider)
    sender = _setting("NOTIFICATION_FROM_EMAIL")
    return bool(key_name and _setting(key_name) and sender
                and (provider != "brevo" or _sender_parts(sender))
                and _setting("NOTIFICATION_PUBLIC_URL").startswith("https://"))


def _provider() -> str:
    return (_setting("EMAIL_PROVIDER") or "resend").strip().lower()


def _sender_parts(sender: str) -> tuple[str, str] | None:
    match = re.fullmatch(r"(?:(?P<name>[^<>\r\n]+?)\s*<(?P<address>[^<>\s]+)>|(?P<bare>[^<>\s]+))", sender.strip())
    if not match:
        return None
    address = match.group("address") or match.group("bare")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", address):
        return None
    return (match.group("name") or "CF Tracker").strip(), address


def _brevo_duplicate(status: int, body: str) -> bool:
    if status != 400:
        return False
    try:
        data = json.loads(body)
    except (ValueError, TypeError):
        return False
    return isinstance(data, dict) and data.get("code") == "duplicate_parameter"


def public_url() -> str:
    return _setting("NOTIFICATION_PUBLIC_URL").rstrip("/")


async def send_email(recipient: str, subject: str, text: str, key: str) -> None:
    """Send with a stable idempotency key. Raise on any delivery failure."""
    if not email_configured():
        raise RuntimeError("Email delivery is not configured.")
    provider = _provider()
    if provider == "brevo":
        sender = _sender_parts(_setting("NOTIFICATION_FROM_EMAIL"))
        if sender is None:
            raise RuntimeError("Email delivery is not configured.")
        url = "https://api.brevo.com/v3/smtp/email"
        headers = {"api-key": _setting("BREVO_API_KEY"), "Content-Type": "application/json"}
        payload: dict[str, object] = {
            "sender": {"name": sender[0], "email": sender[1]},
            "to": [{"email": recipient}],
            "subject": subject,
            "textContent": text,
            "headers": {"idempotencyKey": str(uuid.uuid5(uuid.NAMESPACE_URL, key))},
        }
    else:
        url = "https://api.resend.com/emails"
        headers = {
            "Authorization": "Bearer " + _setting("RESEND_API_KEY"),
            "Content-Type": "application/json",
            "Idempotency-Key": key,
        }
        payload = {"from": _setting("NOTIFICATION_FROM_EMAIL"), "to": [recipient],
                   "subject": subject, "text": text}
    if sys.platform == "emscripten":
        from js import AbortSignal, Object, fetch  # type: ignore[import-not-found]
        from pyodide.ffi import to_js  # type: ignore[import-not-found]

        options = to_js(
            {"method": "POST", "headers": headers, "body": json.dumps(payload),
             "signal": AbortSignal.timeout(20000)},
            dict_converter=Object.fromEntries,
        )
        response = await fetch(url, options)
        if not response.ok:
            if provider == "brevo" and int(response.status) == 400 and _brevo_duplicate(
                int(response.status), str(await response.text())
            ):
                return
            raise EmailDeliveryError(int(response.status))
    else:
        async with httpx.AsyncClient(timeout=20) as client:
            response_http = await client.post(
                url, headers=headers, json=payload
            )
            if not response_http.is_success:
                if provider == "brevo" and _brevo_duplicate(response_http.status_code, response_http.text):
                    return
                raise EmailDeliveryError(response_http.status_code)
