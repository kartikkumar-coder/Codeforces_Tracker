"""Check a deployed CF Tracker origin using anonymous, read-only requests."""

import argparse
import json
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


def check_response(path, status, body):
    if path == "/api/auth/me":
        if status != 401:
            raise ValueError(f"expected 401, got {status}")
        return
    if status != 200:
        raise ValueError(f"expected 200, got {status}")
    if path == "/api/general/health":
        if json.loads(body).get("status") != "healthy":
            raise ValueError("health response is not healthy")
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


def smoke(origin, attempts=3):
    origin = validate_origin(origin)
    opener = build_opener(NoRedirect())
    paths = ("/api/general/health", "/api/auth/me", "/", "/practice", "/pricing",
             "/privacy", "/support", "/reset-password", "/topics/implementation/",
             "/sitemap.xml", "/robots.txt")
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
                check_response(path, status, body)
                print(f"PASS GET {path} ({status})")
                break
            except (OSError, URLError, ValueError, ElementTree.ParseError) as error:
                if attempt + 1 == attempts:
                    raise RuntimeError(f"GET {path} failed: {error}") from error
                time.sleep(2 ** attempt)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    args = parser.parse_args()
    try:
        smoke(args.origin)
    except (ValueError, RuntimeError) as error:
        parser.exit(1, f"Smoke check failed: {error}\n")


if __name__ == "__main__":
    main()
