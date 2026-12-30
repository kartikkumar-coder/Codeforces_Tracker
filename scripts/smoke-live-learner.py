"""Opt-in anonymous learner smoke check against a deployed CF Tracker origin."""
import argparse
import os
from collections import Counter
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def validated_origin(value: str) -> str:
    """Require an HTTPS origin without credentials, paths or query parameters."""
    parsed = urlsplit(value)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None or parsed.password is not None
            or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
        raise ValueError("Provide an HTTPS origin without credentials, path or query.")
    return value.rstrip("/")


def smoke(origin: str, chrome: str | None, mobile: bool) -> None:
    """Exercise the real free path without sending any writes or external requests."""
    origin = validated_origin(origin)
    requests: Counter[str] = Counter()
    failures: list[tuple[str, int]] = []
    writes: list[str] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=chrome,
                                             args=["--disable-background-networking"])
        context = browser.new_context(viewport={"width": 390 if mobile else 1280, "height": 900},
                                      reduced_motion="reduce", service_workers="block")

        def guard(route):
            request = route.request
            path = urlsplit(request.url).path
            if request.method != "GET":
                writes.append(request.method + " " + path)
                route.abort()
            elif not request.url.startswith(origin + "/"):
                route.abort()
            else:
                if path.startswith("/api/"):
                    requests[path] += 1
                route.continue_()

        def response_check(response):
            path = urlsplit(response.url).path
            if response.status >= 400 and path != "/api/auth/me":
                failures.append((path, response.status))

        context.route("**/*", guard)
        page = context.new_page()
        page.on("response", response_check)
        try:
            page.goto(origin + "/", wait_until="domcontentloaded", timeout=60000)
            expect(page.get_by_role("heading", name="Build a better practice routine.")).to_be_visible(timeout=60000)
            page.get_by_role("link", name="Open free Practice").click(timeout=60000)
            topic = page.get_by_label("Choose a topic")
            expect(topic).to_be_visible(timeout=60000)
            topic.select_option("graphs")
            levels = page.get_by_role("group", name="Study and problem levels")
            advanced = levels.get_by_role("button", name="Advanced")
            advanced.click()
            expect(topic).to_have_value("graphs")
            expect(advanced).to_have_attribute("aria-pressed", "true")
            expect(page.get_by_role("region", name="Study guide")).to_be_visible()

            link = page.get_by_role("region", name="Practice this topic").locator('a[href^="/solve/"]').first
            expect(link).to_be_visible(timeout=90000)
            link.click()
            page.wait_for_function("location.pathname.startsWith('/solve/')", timeout=60000)
            params = parse_qs(urlsplit(page.url).query)
            assert params.get("topic") == ["graphs"] and params.get("level") == ["advanced"]
            statement = page.locator(".cf-problem-statement")
            expect(statement).to_be_visible(timeout=90000)
            assert len(statement.inner_text().strip()) > 30, "Statement was empty"
            page.get_by_role("button", name="Back to Practice").click()
            expect(topic).to_have_value("graphs", timeout=60000)
            expect(advanced).to_have_attribute("aria-pressed", "true")
            assert not writes, "A write was attempted"
            assert not failures, f"HTTP failures: {failures}"
            print("PASS anonymous landing, Practice recommendation, Solve statement and target-preserving return")
            print("Read-only API requests:", dict(requests))
        finally:
            context.close()
            browser.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True, help="HTTPS origin to check")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--mobile", action="store_true")
    args = parser.parse_args()
    try:
        smoke(args.origin, args.chrome, args.mobile)
    except ValueError as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
