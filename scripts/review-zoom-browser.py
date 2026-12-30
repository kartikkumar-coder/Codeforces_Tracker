"""Check key workspace journeys at real Chromium 200% page zoom."""
import argparse
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


class StaticHandler(SimpleHTTPRequestHandler):
    """Serve the built site and its client-side routes locally."""

    def do_GET(self):
        target = Path(self.translate_path(self.path))
        if not target.is_file() and not (target.is_dir() and (target / "index.html").is_file()):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def make_extension(root: Path) -> Path:
    """Create a local extension that can set the browser's actual tab zoom."""
    extension = root / "extension"
    extension.mkdir()
    (extension / "manifest.json").write_text(json.dumps({
        "manifest_version": 3, "name": "Local zoom fixture", "version": "1.0",
        "permissions": ["tabs"], "background": {"service_worker": "background.js"},
    }), encoding="utf-8")
    (extension / "background.js").write_text("chrome.runtime.onInstalled.addListener(() => {});", encoding="utf-8")
    return extension


def review_window(playwright, root: Path, extension: Path, origin: str, width: int, chrome: str | None) -> None:
    context = playwright.chromium.launch_persistent_context(
        str(root / ("profile-" + str(width))), executable_path=chrome, headless=True, no_viewport=True,
        reduced_motion="reduce", ignore_default_args=["--disable-extensions"],
        args=["--disable-extensions-except=" + str(extension), "--load-extension=" + str(extension),
              f"--window-size={width},900", "--disable-background-networking",
              "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    )
    writes = []
    errors = []

    def route_request(route):
        request = route.request
        path = urlsplit(request.url).path
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif request.method != "GET":
            writes.append(request.method + " " + path)
            route.abort()
        elif path == "/api/auth/me":
            route.fulfill(status=401, json={"detail": "Anonymous fixture"})
        elif path == "/api/billing/offer":
            route.fulfill(json={"available": False, "amountUsdCents": None, "testMode": False})
        elif path == "/api/support":
            route.fulfill(json={"email": None})
        elif path == "/api/general/problems/1801/A/statement":
            route.fulfill(json={"success": True, "data": {
                "contest_id": 1801, "index": "A", "name": "Fixture problem",
                "statement_html": "<p>Read two integers.</p>",
                "samples": [{"input": "1 2\n", "output": "3\n"}],
                "source_url": "https://codeforces.com/problemset/problem/1801/A",
            }})
        elif path.startswith("/api/"):
            route.fulfill(json={"success": True, "data": []})
        else:
            route.continue_()

    context.route("**/*", route_request)
    try:
        worker = context.service_workers[0] if context.service_workers else context.wait_for_event("serviceworker")
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(origin, wait_until="networkidle")
        before = page.evaluate("({width: innerWidth, dpr: devicePixelRatio})")
        zoom = worker.evaluate("""async (origin) => {
          const tabs = await chrome.tabs.query({url: origin + '/*'});
          if (tabs.length !== 1) throw new Error('Expected one fixture tab');
          await chrome.tabs.setZoom(tabs[0].id, 2);
          return await chrome.tabs.getZoom(tabs[0].id);
        }""", origin)
        page.wait_for_function("devicePixelRatio >= 1.9")
        after = page.evaluate("({width: innerWidth, dpr: devicePixelRatio})")
        assert abs(zoom - 2) < .01 and .45 <= after["width"] / before["width"] <= .55, (before, after, zoom)
        for theme in ("light", "dark"):
            page.emulate_media(color_scheme=theme, reduced_motion="reduce")
            for path, heading in [
                ("/", "Build a better practice routine."), ("/pricing", "Simple pricing"),
                ("/support", "Help and support"), ("/practice", "Practice"),
                ("/solve/1801/A", "Fixture problem"),
            ]:
                page.goto(origin + path, wait_until="networkidle")
                expect(page.get_by_role("heading", name=heading, exact=True)).to_be_visible()
                dimensions = page.evaluate("""() => ({
                  scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth,
                  zoom: devicePixelRatio
                })""")
                assert dimensions["scroll"] <= dimensions["width"] + 1, (width, theme, path, dimensions)
                assert abs(dimensions["zoom"] - after["dpr"]) < .1, (path, dimensions)
                page.keyboard.press("Tab")
                focused = page.evaluate("""() => {
                  const el = document.activeElement;
                  return !!el && el !== document.body && el.getClientRects().length > 0;
                }""")
                assert focused, (width, theme, path, "keyboard focus")
                if path == "/pricing":
                    opener = page.get_by_role("region", name="When you need an account").get_by_role(
                        "button", name="Sign in to your account")
                    opener.focus()
                    page.keyboard.press("Enter")
                    expect(page.get_by_role("dialog").get_by_label("Email")).to_be_focused()
                    page.keyboard.press("Escape")
                    expect(opener).to_be_focused()
                elif path == "/practice":
                    topic = page.get_by_label("Choose a topic")
                    topic.focus()
                    options = topic.locator("option").evaluate_all("(items) => items.map(item => item.value)")
                    page.keyboard.press("Home")
                    for _ in range(options.index("graphs")):
                        page.keyboard.press("ArrowDown")
                    expect(page.get_by_role("region", name="Study guide")).to_be_visible()
                    expect(topic).to_have_value("graphs")
                print(f"PASS {width}px ({dimensions['width']} CSS px) {theme} {path} at 200%")
        assert not writes, writes
        assert not errors, errors
    finally:
        context.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"),
                        help="Chromium executable supporting unpacked extensions")
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with TemporaryDirectory(ignore_cleanup_errors=True) as temporary, sync_playwright() as playwright:
            root = Path(temporary)
            extension = make_extension(root)
            for width in (1280, 660):
                review_window(playwright, root, extension, f"http://127.0.0.1:{server.server_port}", width, args.chrome)
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
