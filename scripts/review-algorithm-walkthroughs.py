"""Review algorithm walkthroughs against a local build with no external requests."""

import argparse
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    writes = []

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif path.startswith("/api/"):
            if request.method != "GET":
                writes.append(request.method + " " + path)
                route.abort()
            elif path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Anonymous fixture"})
            elif path == "/api/general/health":
                route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
            elif path == "/api/general/problems":
                route.fulfill(json={"success": True, "data": {"problems": [], "problemStatistics": []}})
            else:
                route.fulfill(json={"success": True, "data": []})
        else:
            route.continue_()

    try:
        with sync_playwright() as playwright:
            chrome = args.chrome
            if not chrome and os.name == "nt":
                candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
                chrome = str(candidate) if candidate.exists() else None
            browser = playwright.chromium.launch(headless=True, executable_path=chrome)
            for width, height in [(1280, 900), (390, 844)]:
                context = browser.new_context(viewport={"width": width, "height": height},
                                              reduced_motion="reduce", service_workers="block")
                context.route("**/*", route_request)
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"{origin}/practice", wait_until="networkidle")
                for topic in ["binary-search", "prefix-sums", "two-pointers", "graphs", "shortest-paths", "dp", "dsu", "segment-tree",
                              "sorting", "strings", "number-theory", "greedy", "implementation", "brute-force",
                              "data-structures", "backtracking", "trees", "bitmasks", "combinatorics", "divide-conquer"]:
                    page.get_by_label("Choose a topic").select_option(topic)
                    region = page.get_by_role("region", name="Algorithm walkthrough")
                    expect(region).to_be_visible()
                    expect(region.get_by_text("Step 1 of", exact=False)).to_be_visible()
                    predict = region.get_by_role("button", name="Predict the next step")
                    for _ in range(100):
                        if predict.is_visible():
                            break
                        next_step = region.get_by_role("button", name="Next step", exact=True)
                        if next_step.get_attribute("aria-disabled") == "true":
                            break
                        next_step.click()
                    if predict.is_visible():
                        predict.focus()
                        page.keyboard.press("Enter")
                        expect(region.get_by_role("group", name="What happens next?")).to_be_visible()
                        expect(region.get_by_role("button", name="Close prediction")).to_be_focused()
                        page.keyboard.press("Enter")
                    region.get_by_role("button", name="Reset steps").click()
                    region.get_by_role("button", name="Next step", exact=True).focus()
                    page.keyboard.press("Enter")
                    expect(region.get_by_text("Step 2 of", exact=False)).to_be_visible()
                    region.get_by_role("button", name="Previous step").focus()
                    page.keyboard.press("Space")
                    expect(region.get_by_text("Step 1 of", exact=False)).to_be_visible()
                    region.get_by_label("Example").select_option("1")
                    region.get_by_role("button", name="Next step", exact=True).click()
                    region.get_by_role("button", name="Reset steps").click()
                    expect(region.get_by_text("Step 1 of", exact=False)).to_be_visible()
                    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                    assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == "auto"
                    if topic == "binary-search":
                        region.get_by_text("Try your own input").click()
                        region.get_by_label("Array values").fill("3, 1")
                        region.get_by_role("button", name="Run walkthrough").click()
                        expect(region.get_by_role("alert")).to_be_visible()
                        region.get_by_label("Array values").fill("1, 3, 4")
                        region.get_by_label("Target").fill("3")
                        region.get_by_role("button", name="Run walkthrough").click()
                        expect(region.get_by_role("alert")).to_have_count(0)
                        expect(region.get_by_label("Example")).to_have_value("custom")
                    if topic not in ("binary-search", "prefix-sums", "two-pointers", "graphs"):
                        region.get_by_text("Try your own input").click()
                        if topic == "shortest-paths":
                            region.get_by_label("Undirected edges").fill("1-2:21")
                            region.get_by_role("button", name="Run walkthrough").click()
                            expect(region.get_by_role("alert")).to_be_visible()
                            region.get_by_label("Undirected edges").fill("1-2:0, 2-3:4")
                        elif topic == "dp":
                            region.get_by_label("Coin values").fill("1, 3, 4")
                            region.get_by_label("Target amount").fill("6")
                        elif topic == "dsu":
                            region.get_by_label("Union operations").fill("1-2, 2-3, 1-3")
                        elif topic == "segment-tree":
                            region.get_by_label("Index to update").fill("1")
                            region.get_by_label("New value").fill("-2")
                        elif topic == "sorting":
                            region.get_by_label("Array values").fill("3, -1, 2")
                        elif topic == "strings":
                            region.get_by_role("textbox", name="Text", exact=True).fill("aaaa")
                            region.get_by_role("textbox", name="Pattern", exact=True).fill("aa")
                        elif topic == "number-theory":
                            region.get_by_label("First integer").fill("24")
                            region.get_by_label("Second integer").fill("18")
                        elif topic == "greedy":
                            region.get_by_label("Meeting intervals").fill("0-2, 2-4")
                        elif topic in ("implementation", "brute-force", "backtracking"):
                            region.get_by_label("Array values").fill("1, 2, 3")
                            region.get_by_label("Target").fill("3")
                        elif topic == "data-structures":
                            region.get_by_label("Operations").fill("1, 2, pop")
                        elif topic == "trees":
                            region.get_by_label("Number of vertices").fill("5")
                            region.get_by_label("Start vertex").fill("1")
                            region.get_by_label("Undirected edges").fill("1-2, 2-3, 3-4, 4-5")
                        elif topic == "bitmasks":
                            region.get_by_label("Set size").fill("2")
                        elif topic == "combinatorics":
                            region.get_by_label("Set size").fill("4")
                            region.get_by_label("Number to choose").fill("2")
                        else:
                            region.get_by_label("Array values").fill("3, 1, 2")
                        region.get_by_role("button", name="Run walkthrough").click()
                        expect(region.get_by_role("alert")).to_have_count(0)
                        expect(region.get_by_label("Example")).to_have_value("custom")
                assert not errors, errors
                print(f"PASS {width}x{height}: twenty topic selections, keyboard, examples, reset, custom input, reduced motion")
                context.close()
            browser.close()
        assert not writes, writes
        print("PASS no API writes; external requests blocked")
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
