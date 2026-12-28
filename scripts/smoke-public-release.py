"""Check a deployed CF Tracker origin using anonymous, read-only requests."""

import argparse
import json
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def validate_origin(origin):
    parsed = urlsplit(origin)
    local = parsed.hostname in ("127.0.0.1", "localhost", "::1")
    if (parsed.scheme not in (("http", "https") if local else ("https",))
            or not parsed.hostname or parsed.username or parsed.password
            or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
        raise ValueError("Expected an HTTPS origin without credentials, path or query")
    return origin.rstrip("/")


def valid_mailbox(value):
    if not isinstance(value, str) or len(value) > 254 or value.count("@") != 1:
        return False
    local, domain = value.split("@")
    labels = domain.split(".")
    return (1 <= len(local) <= 64 and bool(re.fullmatch(r"[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*", local))
            and len(labels) >= 2
            and all(re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", label) for label in labels)
            and bool(re.fullmatch(r"(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})", labels[-1], re.IGNORECASE)))


def check_response(path, status, body, billing="disabled", amount=None, support="any"):
    if path in ("/__release-check-not-found__", "/solve/not-a-contest/A"):
        if status != 404 or "Page not found" not in body:
            raise ValueError(f"expected a not-found page with status 404, got {status}")
        return
    if path == "/api/auth/me":
        if status != 401:
            raise ValueError(f"expected 401, got {status}")
        return
    if status != 200:
        raise ValueError(f"expected 200, got {status}")
    if path == "/api/general/health":
        if json.loads(body).get("status") != "healthy":
            raise ValueError("health response is not healthy")
    elif path == "/api/billing/offer":
        offer = json.loads(body)
        if not isinstance(offer, dict) or type(offer.get("available")) is not bool or type(offer.get("testMode")) is not bool:
            raise ValueError("invalid billing offer schema")
        if billing == "disabled":
            if offer != {"available": False, "amountUsdCents": None, "testMode": False}:
                raise ValueError("billing offer is unexpectedly exposed or malformed")
        else:
            if (not offer["available"] or offer["testMode"] != (billing == "test")
                    or type(offer.get("amountUsdCents")) is not int or offer["amountUsdCents"] != amount):
                raise ValueError("billing offer does not match expected mode and price")
            if set(offer) != {"available", "amountUsdCents", "testMode", "termsUrl", "refundPolicyUrl"}:
                raise ValueError("billing offer policy schema is invalid")
            for key in ("termsUrl", "refundPolicyUrl"):
                value = offer[key]
                if not isinstance(value, str) or not valid_policy_link(value):
                    raise ValueError("billing offer policy link is invalid")
    elif path == "/api/support":
        contact = json.loads(body)
        if not isinstance(contact, dict) or set(contact) != {"email"}:
            raise ValueError("invalid public support schema")
        email = contact["email"]
        if email is not None and not valid_mailbox(email):
            raise ValueError("invalid public support contact")
        if (support == "configured" or billing != "disabled") and email is None:
            raise ValueError("public support contact is missing")
        if support == "unconfigured" and email is not None:
            raise ValueError("public support contact is unexpectedly configured")
    elif path == "/topics/implementation/":
        if "Implementation" not in body or "Worked example" not in body or "<h1" not in body:
            raise ValueError("standalone lesson content is missing")
    elif path == "/sitemap.xml":
        root = ElementTree.fromstring(body)
        if root.tag != "{http://www.sitemaps.org/schemas/sitemap/0.9}urlset" or "/topics/implementation/" not in body:
            raise ValueError("sitemap is missing the lesson")
    elif path == "/robots.txt":
        if "Sitemap:" not in body:
            raise ValueError("robots sitemap declaration is missing")
    elif 'id="root"' not in body or 'type="module"' not in body:
        raise ValueError("application shell is missing")


def valid_policy_link(value):
    if not value or len(value) > 2048 or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        return False
    try:
        parsed = urlsplit(value)
        labels = (parsed.hostname or "").split(".")
        return (parsed.scheme == "https" and parsed.username is None and parsed.password is None
                and parsed.port in (None, 443) and len(labels) >= 2
                and all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels)
                and bool(re.fullmatch(r"[a-z]{2,63}|xn--[a-z0-9-]{1,59}", labels[-1]))
                and labels[-1] not in ("localhost", "local", "internal", "invalid", "test", "example"))
    except ValueError:
        return False


def smoke(origin, attempts=3, billing="disabled", amount=None, support="any"):
    origin = validate_origin(origin)
    if billing not in ("disabled", "test", "live") or support not in ("any", "configured", "unconfigured"):
        raise ValueError("invalid smoke expectations")
    if (billing == "disabled" and amount is not None) or (billing != "disabled" and
            (type(amount) is not int or not 100 <= amount <= 99999 or support == "unconfigured")):
        raise ValueError("enabled billing requires an expected price and configured support")
    opener = build_opener(NoRedirect())
    paths = ("/api/general/health", "/api/auth/me", "/api/billing/offer", "/api/support", "/", "/practice", "/pricing",
             "/privacy", "/support", "/reset-password", "/topics/implementation/",
             "/sitemap.xml", "/robots.txt", "/__release-check-not-found__", "/solve/1801/A", "/solve/not-a-contest/A")
    for path in paths:
        for attempt in range(attempts):
            try:
                request = Request(origin + path, headers={"User-Agent": "CF-Tracker-Release-Smoke/1"}, method="GET")
                try:
                    response = opener.open(request, timeout=15)
                except HTTPError as error:
                    response = error
                with response:
                    status = response.status
                    body = response.read(2_000_000).decode("utf-8")
                check_response(path, status, body, billing, amount, support)
                print(f"PASS GET {path} ({status})")
                break
            except (OSError, URLError, ValueError, ElementTree.ParseError) as error:
                if attempt + 1 == attempts:
                    raise RuntimeError(f"GET {path} failed: {error}") from error
                time.sleep(2 ** attempt)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--billing", choices=("disabled", "test", "live"), default="disabled",
                        help="Expected public billing mode (default: disabled)")
    parser.add_argument("--amount-usd-cents", type=int, help="Required expected price for test/live offers")
    parser.add_argument("--support", choices=("any", "configured", "unconfigured"), default="any",
                        help="Expected public support availability")
    args = parser.parse_args()
    try:
        smoke(args.origin, billing=args.billing, amount=args.amount_usd_cents, support=args.support)
    except (ValueError, RuntimeError) as error:
        parser.exit(1, f"Smoke check failed: {error}\n")


if __name__ == "__main__":
    main()
