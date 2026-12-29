"""Check optional Practice readiness measurements against an isolated browser fixture."""

import argparse
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

from browser_catalog_fixture import catalog_response


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def review(browser, origin, axe, width, theme):
    samples = []
    unexpected = []
    unavailable = False
    problems = [{"contestId": 2100, "index": "A", "name": "Fixture exercise",
                 "type": "PROGRAMMING", "rating": 800, "tags": ["implementation"]}]

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif path == "/api/general/performance" and request.method == "POST":
            samples.append((request.post_data_json, request.all_headers()))
            route.fulfill(status=204)
        elif path.startswith("/api/"):
            if request.method != "GET":
                unexpected.append(request.method + " " + path)
                route.abort()
            elif path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Anonymous fixture"})
            elif path == "/api/general/practice/catalog":
                if unavailable:
                    route.fulfill(status=503, json={"detail": "Fixture unavailable"})
                else:
                    route.fulfill(json=catalog_response(request.url, problems), headers={"X-CF-Cache": "HIT"})
            elif path == "/api/general/problems":
                if unavailable:
                    route.fulfill(status=503, json={"detail": "Fixture unavailable"})
                else:
                    route.fulfill(json={"success": True, "data": {"problems": problems, "problemStatistics": []}})
            else:
                route.fulfill(json={"success": True, "data": []})
        else:
            route.continue_()

    context = browser.new_context(viewport={"width": width, "height": 900},
                                  reduced_motion="reduce", service_workers="block")
    context.add_init_script(f"localStorage.setItem('theme', '{theme}');")
    context.route("**/*", route_request)
    page = context.new_page()
    try:
        page.goto(origin + "/settings#privacy")
        task = page.get_by_role("checkbox", name="Share anonymous Practice readiness measurements")
        vitals = page.get_by_role("checkbox", name="Share anonymous performance measurements")
        expect(task).not_to_be_checked()
        expect(vitals).not_to_be_checked()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(500)
        page.add_script_tag(path=str(axe))
        violations = page.evaluate("""async () => {
          const section = document.querySelector('[aria-labelledby="performance-diagnostics-title"]');
          return (await axe.run(section, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']}})).violations;
        }""")
        assert not violations, [(item["id"], [(node["target"], node.get("failureSummary")) for node in item["nodes"]]) for item in violations]
        page.goto(origin + "/practice")
        expect(page.get_by_role("button", name="Start today’s plan").first).to_be_enabled(timeout=15000)
        assert not samples, samples
        page.goto(origin + "/settings#privacy")
        task.focus()
        page.keyboard.press("Space")
        expect(task).to_be_checked()
        expect(vitals).not_to_be_checked()
        page.goto(origin + "/practice")
        expect(page.get_by_role("button", name="Start today’s plan").first).to_be_enabled(timeout=15000)
        assert len(samples) == 1, samples
        payload, headers = samples[0]
        assert set(payload) == {"route", "device", "consent", "task_consent", "metrics"}, payload
        assert payload["route"] == "practice" and payload["consent"] is True and payload["task_consent"] is True
        assert set(payload["metrics"]) == {"PRACTICE_READY"}, payload
        assert 0 <= payload["metrics"]["PRACTICE_READY"] <= 60000
        assert "cookie" not in headers and "referer" not in headers, headers
        unavailable = True
        page.goto(origin + "/practice")
        expect(page.get_by_text("Problem recommendations are unavailable", exact=False).first).to_be_visible(timeout=15000)
        page.wait_for_timeout(300)
        assert len(samples) == 2, samples
        assert set(samples[1][0]["metrics"]) == {"PRACTICE_UNAVAILABLE"}, samples[1][0]
        page.goto(origin + "/settings#privacy")
        task.focus()
        page.keyboard.press("Space")
        expect(task).not_to_be_checked()
        unavailable = False
        page.goto(origin + "/practice")
        expect(page.get_by_role("button", name="Start today’s plan").first).to_be_enabled(timeout=15000)
        assert len(samples) == 2, samples
        page.goto(origin + "/settings#privacy")
        catalog = page.get_by_role("checkbox", name="Share anonymous Practice catalog diagnostics")
        expect(catalog).not_to_be_checked()
        catalog.focus()
        page.keyboard.press("Space")
        expect(catalog).to_be_checked()
        expect(task).not_to_be_checked()
        page.goto(origin + "/practice")
        expect(page.get_by_role("button", name="Start today’s plan").first).to_be_enabled(timeout=15000)
        assert len(samples) == 3, samples
        payload, headers = samples[2]
        assert payload["catalog_consent"] is True and "task_consent" not in payload
        assert set(payload["metrics"]) == {"CATALOG_BYTES", "CATALOG_PARSE_MS", "CATALOG_REQUEST_MS", "CATALOG_CACHE_HIT"}, payload
        assert "cookie" not in headers and "referer" not in headers
        unavailable = True
        page.goto(origin + "/practice")
        expect(page.get_by_text("Problem recommendations are unavailable", exact=False).first).to_be_visible(timeout=15000)
        page.wait_for_timeout(300)
        assert len(samples) == 4 and samples[3][0]["metrics"] == {"CATALOG_FAILURE": 1}, samples
        page.goto(origin + "/settings#privacy")
        catalog.focus()
        page.keyboard.press("Space")
        expect(catalog).not_to_be_checked()
        unavailable = False
        page.goto(origin + "/practice")
        expect(page.get_by_role("button", name="Start today’s plan").first).to_be_enabled(timeout=15000)
        assert len(samples) == 4, samples
        assert not unexpected, unexpected
    finally:
        context.close()
    print(f"PASS {width} {theme}: independent consent, keyboard, readiness, catalog outcomes and withdrawal")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--axe", default="node_modules/axe-core/axe.min.js")
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    axe = Path(args.axe).resolve()
    if not axe.is_file():
        parser.error("Install project dependencies or supply --axe.")
    chrome = args.chrome
    if not chrome and os.name == "nt":
        candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
        chrome = str(candidate) if candidate.exists() else None
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=chrome)
            try:
                for width in (1280, 390):
                    for theme in ("light", "dark"):
                        review(browser, f"http://127.0.0.1:{server.server_port}", axe, width, theme)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
