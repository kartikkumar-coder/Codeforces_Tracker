"""Optional Stripe Checkout transport and signed webhook verification."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import sys
from dataclasses import dataclass
from urllib.parse import urlencode, urlsplit

import httpx

from backend.services.notifications import now_seconds
from backend.services.support_contact import public_support_email
from backend.storage import get_request_environment


def _setting(name: str) -> str:
    env = get_request_environment()
    if env is not None:
        return str(getattr(env, name, "") or "")
    return os.getenv(name, "")


@dataclass(frozen=True, slots=True)
class BillingConfig:
    """A complete configuration. Never serialize this object to a client."""

    secret_key: str
    webhook_secret: str
    origin: str
    amount: int
    live: bool


def billing_config() -> BillingConfig | None:
    """Fail closed until an operator supplies a complete, valid configuration."""
    key = _setting("STRIPE_SECRET_KEY")
    webhook = _setting("STRIPE_WEBHOOK_SECRET")
    origin = _setting("BILLING_PUBLIC_URL").rstrip("/")
    amount = _setting("BILLING_AMOUNT_USD_CENTS")
    try:
        parsed = urlsplit(origin)
        valid_origin = (
            parsed.scheme == "https" and bool(parsed.hostname)
            and parsed.username is None and parsed.password is None
            and not parsed.path and not parsed.query and not parsed.fragment
            and parsed.port in (None, 443)
        )
    except ValueError:
        return None
    if not (re.fullmatch(r"sk_(test|live)_[A-Za-z0-9]+", key)
            and re.fullmatch(r"whsec_[A-Za-z0-9]+", webhook)
            and valid_origin and re.fullmatch(r"[0-9]{1,6}", amount)):
        return None
    cents = int(amount)
    if not 100 <= cents <= 99999:
        return None
    return BillingConfig(key, webhook, origin, cents, key.startswith("sk_live_"))


def checkout_enabled() -> bool:
    """Require a separate owner review before accepting live payments."""
    live = _setting("STRIPE_SECRET_KEY").startswith("sk_live_")
    reviewed = _setting("BILLING_LIVE_LAUNCH_REVIEWED").strip().lower() == "true"
    return (_setting("BILLING_CHECKOUT_ENABLED").strip().lower() == "true"
            and (not live or reviewed)
            and public_support_email() is not None and billing_policy_urls() is not None)


def _policy_url(value: str) -> str | None:
    """Accept an owner-configured public HTTPS page without credentials."""
    if not value or len(value) > 2048 or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        return None
    try:
        parsed = urlsplit(value)
        host = parsed.hostname or ""
        labels = host.split(".")
        if (parsed.scheme != "https" or parsed.username is not None or parsed.password is not None
                or parsed.port not in (None, 443) or len(labels) < 2
                or not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels)
                or not re.fullmatch(r"[a-z]{2,63}|xn--[a-z0-9-]{1,59}", labels[-1])
                or labels[-1] in ("localhost", "local", "internal", "invalid", "test", "example")):
            return None
    except ValueError:
        return None
    return value


def billing_policy_urls() -> tuple[str, str] | None:
    """Return both public policy links or fail closed."""
    terms = _policy_url(_setting("BILLING_TERMS_URL"))
    refunds = _policy_url(_setting("BILLING_REFUND_POLICY_URL"))
    return (terms, refunds) if terms and refunds else None


class ProviderError(Exception):
    """A provider response could not be safely used."""


async def stripe_request(config: BillingConfig, method: str, path: str,
                         fields: dict[str, str] | None = None, idempotency: str | None = None) -> dict:
    """Call a fixed Stripe API host. Provider error bodies are never logged."""
    if not (re.fullmatch(r"/v1/checkout/sessions(?:/cs_[A-Za-z0-9_]+)?", path)
            or (method == "GET" and re.fullmatch(r"/v1/payment_intents/pi_[A-Za-z0-9_]+", path))):
        raise ProviderError
    headers = {"Authorization": "Bearer " + config.secret_key}
    if idempotency:
        headers["Idempotency-Key"] = idempotency
    body = urlencode(fields or {})
    if method == "POST":
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    url = "https://api.stripe.com" + path
    try:
        if sys.platform == "emscripten":
            from js import AbortSignal, Object, fetch  # type: ignore[import-not-found]
            from pyodide.ffi import to_js  # type: ignore[import-not-found]

            options: dict[str, object] = {
                "method": method, "headers": headers, "redirect": "error", "signal": AbortSignal.timeout(20000),
            }
            if method == "POST":
                options["body"] = body
            response = await fetch(url, to_js(options, dict_converter=Object.fromEntries))
            if not response.ok:
                raise ProviderError
            raw = str(await response.text())
            data = json.loads(raw)
        else:
            async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
                response_http = await client.request(method, url, headers=headers,
                                                     content=body if method == "POST" else None)
                if response_http.status_code != 200:
                    raise ProviderError
                data = response_http.json()
    except Exception as exc:
        # JavaScript fetch failures have a runtime-specific exception type.
        raise ProviderError from exc
    if not isinstance(data, dict):
        raise ProviderError
    return data


def checkout_url(value: object) -> str | None:
    """Only redirect to Stripe's hosted checkout, never an arbitrary URL."""
    if not isinstance(value, str):
        return None
    try:
        parsed = urlsplit(value)
        if (parsed.scheme == "https" and parsed.hostname == "checkout.stripe.com"
                and parsed.username is None and parsed.password is None
                and parsed.port in (None, 443) and parsed.path.startswith("/")):
            return value
    except ValueError:
        pass
    return None


def verify_webhook(raw: bytes, signature: str, secret: str, *, now: int | None = None) -> bool:
    """Verify Stripe's v1 signature over the unmodified request bytes."""
    if not signature or len(signature) > 4096:
        return False
    parts = [part.split("=", 1) for part in signature.split(",")]
    timestamps = [value for pair in parts if len(pair) == 2
                  for key, value in [pair] if key == "t"]
    signatures = [value for pair in parts if len(pair) == 2
                  for key, value in [pair] if key == "v1" and re.fullmatch(r"[0-9a-f]{64}", value)]
    if len(timestamps) != 1 or not re.fullmatch(r"[0-9]{1,12}", timestamps[0]) or not signatures:
        return False
    timestamp = int(timestamps[0])
    current = int(now_seconds()) if now is None else now
    if abs(current - timestamp) > 300:
        return False
    expected = hmac.new(secret.encode(), str(timestamp).encode() + b"." + raw, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, candidate) for candidate in signatures)
