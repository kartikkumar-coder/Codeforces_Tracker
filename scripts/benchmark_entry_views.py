"""Compare cold public and Practice entry journeys in two local production builds.

Run with python -m scripts.benchmark_entry_views from the repository root.
"""
import argparse
import os
import statistics
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from scripts.benchmark_route_performance import FixtureHandler, fixture_data


def measure(browser, origin, route, mobile):
    """Measure a visible task in a fresh context with external requests blocked."""
    context = browser.new_context(viewport={"width": 390 if mobile else 1280, "height": 900},
                                  service_workers="block", reduced_motion="reduce")
    unexpected = []
    context.on("request", lambda request: unexpected.append(urlsplit(request.url).path)
               if not request.url.startswith(origin + "/") or request.method != "GET" else None)
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4 if mobile else 1})
    cdp.send("Network.enable")
    cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 150 if mobile else 20,
             "downloadThroughput": 200000 if mobile else 10000000, "uploadThroughput": 1000000})
    cdp.send("Network.setBlockedURLs", {"urls": ["https://*"]})
    try:
        page.goto(origin + route, wait_until="domcontentloaded", timeout=90000)
        if route == "/practice?topic=implementation&level=foundation":
            expect(page.get_by_role("button", name="Start today’s plan").first).to_be_enabled(timeout=90000)
        else:
            heading = {"/": "Build a better practice routine.", "/pricing": "Simple pricing", "/privacy": "Data and privacy"}[route]
            expect(page.get_by_role("heading", name=heading)).to_be_visible(timeout=90000)
        ready = page.evaluate("performance.now()")
        sizes = page.evaluate("""() => performance.getEntriesByType('resource')
          .filter(entry => new URL(entry.name).pathname.startsWith('/assets/'))
          .reduce((total, entry) => total + entry.transferSize, 0)""")
        assert not unexpected, unexpected
        return ready, sizes
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", required=True)
    parser.add_argument("--updated", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--repetitions", type=int, default=3)
    args = parser.parse_args()
    roots = [Path(args.baseline).resolve(), Path(args.updated).resolve()]
    if args.repetitions < 1 or not all((root / "index.html").is_file() for root in roots):
        parser.error("Provide two built directories and a positive repetition count.")
    FixtureHandler.data = fixture_data()
    servers = [ThreadingHTTPServer(("127.0.0.1", 0), partial(FixtureHandler, directory=str(root))) for root in roots]
    for server in servers:
        Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=args.chrome,
                args=["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--disable-background-networking"])
            try:
                for mobile in (False, True):
                    for route in ("/", "/practice?topic=implementation&level=foundation", "/pricing", "/privacy"):
                        samples = [[], []]
                        for trial in range(args.repetitions):
                            for index in ((0, 1) if trial % 2 == 0 else (1, 0)):
                                origin = f"http://127.0.0.1:{servers[index].server_port}"
                                samples[index].append(measure(browser, origin, route, mobile))
                        for label, group in zip(("baseline", "updated"), samples):
                            print(f"{'mobile' if mobile else 'desktop'} {route} {label} n={len(group)} "
                                  f"medianReadyMs={statistics.median(x[0] for x in group):.1f} "
                                  f"medianAssetTransferAtReadyBytes={statistics.median(x[1] for x in group):.0f}", flush=True)
            finally:
                browser.close()
    finally:
        for server in servers:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    main()
