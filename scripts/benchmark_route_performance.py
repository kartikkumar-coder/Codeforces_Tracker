"""Measure cold, controlled route journeys in the built client using Playwright.

All HTTP traffic is served locally or mocked. Runtime CDN modules are tiny stubs,
so their sizes and execution times are not representative of real runtimes.
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import mimetypes
import os
import statistics
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from scripts.benchmark_practice_catalog import FIELDS, fixture
from scripts.browser_catalog_fixture import catalog_response


def fixture_data():
    problems = [{key: p[key] for key in FIELDS if key in p} for p in fixture(3000)]
    user = {"handle": "FixtureLearner", "rank": "specialist", "max_rank": "expert",
            "rating": 1450, "max_rating": 1700, "contribution": 0,
            "last_online_time_seconds": 1790000000, "registration_time_seconds": 1500000000,
            "friend_of_count": 0, "avatar": ""}
    ratings = [{"contest_id": 1000 + i, "contest_name": f"Fixture contest {i}",
                "handle": user["handle"], "rank": 100 + i,
                "rating_update_time_seconds": 1700000000 + i * 86400,
                "old_rating": 1200 + i * 2, "new_rating": 1202 + i * 2}
               for i in range(100)]
    submissions = [{"id": 100000 + i, "contest_id": p["contestId"],
                    "creation_time_seconds": 1790000000 - i * 60,
                    "relative_time_seconds": i * 60, "problem": p,
                    "author": {"handle": user["handle"]},
                    "verdict": "OK" if i % 3 == 0 else "WRONG_ANSWER"}
                   for i, p in enumerate(problems[:1000])]
    statement = {"contest_id": 1801, "index": "A", "name": "Fixture problem",
                 "statement_html": "<p>Read two integers.</p>",
                 "samples": [{"input": "1 2\n", "output": "3\n"}],
                 "source_url": "https://codeforces.com/problemset/problem/1801/A"}
    return problems, user, ratings, submissions, statement


class FixtureHandler(SimpleHTTPRequestHandler):
    data = None

    def send_body(self, body, content_type, status=200, compress=True, cache_control="no-store"):
        encoded = gzip.compress(body, mtime=0) if compress else body
        try:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(encoded)))
            if compress:
                self.send_header("Content-Encoding", "gzip")
            self.send_header("Cache-Control", cache_control)
            self.end_headers()
            self.wfile.write(encoded)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            # A navigation may cancel an in-flight fixture asset.
            pass

    def do_GET(self):
        problems, user, ratings, submissions, statement = self.data
        path = urlsplit(self.path).path
        if path == "/__fixture_blank__":
            self.send_body(b"<!doctype html><title>Fixture</title>", "text/html", compress=False)
            return
        if path.startswith("/api/"):
            if path == "/api/auth/me":
                payload, status = {"detail": "Anonymous fixture"}, 401
            elif path == "/api/user/FixtureLearner":
                payload, status = {"success": True, "data": user}, 200
            elif path == "/api/user/FixtureLearner/rating":
                payload, status = {"success": True, "data": ratings}, 200
            elif path == "/api/user/FixtureLearner/submissions":
                payload, status = {"success": True, "data": submissions}, 200
            elif path == "/api/general/practice/catalog":
                payload, status = catalog_response(self.path, problems), 200
            elif path == "/api/general/problems/1801/A/statement":
                payload, status = {"success": True, "data": statement}, 200
            else:
                payload, status = {"success": True, "data": []}, 200
            self.send_body(json.dumps(payload, separators=(",", ":")).encode(), "application/json", status)
            return
        file = Path(self.translate_path(self.path))
        if not file.is_file():
            file = Path(self.directory) / "index.html"
        content_type = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        if file.suffix == ".js":
            content_type = "text/javascript"
        self.send_body(file.read_bytes(), content_type,
                       compress=file.suffix in (".html", ".js", ".css", ".json", ".svg"),
                       cache_control="public, max-age=31536000, immutable" if path.startswith("/assets/") else "no-store")

    def log_message(self, _format, *_args):
        pass


# Event Timing entries are an interaction-latency proxy, not a full INP estimate.
OBSERVERS = """(() => {
  const state = { lcp: null, cls: 0, interactions: {}, shifts: [] };
  let sessionStart = 0, lastShift = 0, sessionValue = 0;
  function observe(type, callback, options = {}) {
    try { new PerformanceObserver(list => list.getEntries().forEach(callback))
      .observe({type, buffered: true, ...options}); } catch {}
  }
  observe('largest-contentful-paint', entry => { state.lcp = entry.startTime; });
  observe('layout-shift', entry => {
    if (entry.hadRecentInput) return;
    if (entry.startTime - lastShift > 1000 || entry.startTime - sessionStart > 5000) {
      sessionStart = entry.startTime; sessionValue = 0;
    }
    lastShift = entry.startTime; sessionValue += entry.value;
    state.cls = Math.max(state.cls, sessionValue);
    if (state.shifts.length < 20) state.shifts.push({ value: entry.value,
      sources: (entry.sources || []).map(source => {
        const node = source.node;
        return node && node.nodeType === 1 ? (node.tagName + '#' + node.id + '.' +
          (typeof node.className === 'string' ? node.className : '')).slice(0, 120) : 'unavailable';
      }) });
  });
  observe('event', entry => {
    if (entry.interactionId) state.interactions[entry.interactionId] =
      Math.max(state.interactions[entry.interactionId] || 0, entry.duration);
  }, {durationThreshold: 16});
  window.routeMetrics = state;
})();"""

SNAPSHOT = """() => {
  const m = window.routeMetrics;
  const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
  return { readyMs: performance.now(), lcpMs: m.lcp, cls: m.cls, shifts: m.shifts,
    longestObservedInteractionMs: Object.values(m.interactions).length ? Math.max(...Object.values(m.interactions)) : null,
    resources: entries.map(e => ({name: e.name, encoded: e.encodedBodySize || 0,
      decoded: e.decodedBodySize || 0, transfer: e.transferSize || 0})) };
}"""

PYTHON_STUB = """export async function loadPyodide() {
  return { globals: {set() {}}, async runPythonAsync() {
    return {toJs: () => ['3\\n', '', 0], destroy() {}};
  }};
}"""


def summarize_resources(snapshot, origin):
    totals = {}
    for resource in snapshot["resources"]:
        name = resource["name"]
        if name.startswith(origin + "/api/"):
            group = "api"
        elif name.startswith(origin + "/assets/"):
            group = "static"
        elif name.startswith(origin):
            group = "document-or-local"
        elif "cdn.jsdelivr.net" in name:
            group = "mock-runtime"
        else:
            group = "other"
        bucket = totals.setdefault(group, {"count": 0, "encoded": 0, "decoded": 0, "transfer": 0})
        bucket["count"] += 1
        for field in ("encoded", "decoded", "transfer"):
            bucket[field] += resource[field]
    return totals


def journey(browser, origin, route, mobile):
    context = browser.new_context(viewport={"width": 390 if mobile else 1280, "height": 900},
                                  service_workers="block", reduced_motion="reduce")
    context.add_init_script(OBSERVERS)
    if route == "profile":
        context.add_init_script("localStorage.setItem('cf-last-handle', 'FixtureLearner')")
    external, unexpected = [], []

    def intercept(request_route):
        request = request_route.request
        url = urlsplit(request.url)
        if request.url.startswith(origin + "/") and request.method == "GET":
            request_route.continue_()
        elif url.hostname == "cdn.jsdelivr.net" and url.path == "/pyodide/v0.29.5/full/pyodide.mjs":
            external.append(url.path)
            request_route.fulfill(body=PYTHON_STUB, content_type="text/javascript",
                                  headers={"Access-Control-Allow-Origin": "*"})
        else:
            unexpected.append(request.method + " " + url.netloc + url.path)
            request_route.abort()

    context.route("**/*", intercept)
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4 if mobile else 1})
    cdp.send("Network.enable")
    cdp.send("Network.emulateNetworkConditions", {
        "offline": False, "latency": 150 if mobile else 20,
        "downloadThroughput": 200000 if mobile else 10000000,
        "uploadThroughput": 1000000,
    })
    paths = {"search": "/", "practice": "/practice?topic=implementation&level=foundation",
             "profile": "/overview", "solve": "/solve/1801/A"}
    stages = []

    def snapshot(stage):
        ready_ms = page.evaluate("performance.now()")
        # Let observers receive the paint and Event Timing entries.
        page.wait_for_timeout(250)
        result = page.evaluate(SNAPSHOT)
        result["readyMs"] = ready_ms
        result["resourcesByType"] = summarize_resources(result, origin)
        result["assets"] = sorted({urlsplit(r["name"]).path.rsplit("/", 1)[-1]
                                   for r in result.pop("resources")
                                   if r["name"].startswith(origin + "/assets/")})
        previous = set(stages[-1]["assets"]) if stages else set()
        result["newAssets"] = sorted(set(result["assets"]) - previous)
        # The opaque runtime frame does not expose its resource timings to the page.
        result["mockRuntimeRequests"] = len(external)
        result["stage"] = stage
        stages.append(result)

    try:
        page.goto(origin + paths[route], wait_until="domcontentloaded", timeout=90000)
        if route == "search":
            expect(page.get_by_label("Codeforces handle")).to_be_visible(timeout=90000)
            snapshot("search-ready")
        elif route == "practice":
            start = page.get_by_role("button", name="Start today’s plan").first
            expect(start).to_be_enabled(timeout=90000)
            snapshot("plan-ready")
            start.click()
            expect(page.get_by_role("button", name="Mark study task done").first).to_be_visible()
            snapshot("plan-started")
        elif route == "profile":
            expect(page.locator(".recharts-surface").first).to_be_visible(timeout=90000)
            snapshot("chart-ready")
        else:
            expect(page.get_by_text("Read two integers.")).to_be_visible(timeout=90000)
            snapshot("statement-ready")
            expect(page.get_by_label("Solution code editor")).to_be_visible(timeout=90000)
            snapshot("editor-ready")
            page.locator("#solve-language").select_option("python3")
            page.get_by_label("Solution code editor").fill("print(3)")
            page.get_by_role("button", name="Run tests").click()
            expect(page.get_by_text("1 passed.", exact=True)).to_be_visible(timeout=90000)
            snapshot("mock-runtime-complete")
            assert external, "Python runtime stub was not requested"
        assert not unexpected, unexpected
        return stages
    finally:
        context.close()


def cache_journey(browser, origin, route, mobile, warm):
    """Measure the same visible task with a new or prepopulated HTTP cache."""
    paths = {"search": "/", "practice": "/practice?topic=implementation&level=foundation",
             "profile": "/overview", "solve": "/solve/1801/A"}
    context = browser.new_context(viewport={"width": 390 if mobile else 1280, "height": 900},
                                  service_workers="block", reduced_motion="reduce")
    context.add_init_script(OBSERVERS)
    if route == "profile":
        context.add_init_script("localStorage.setItem('cf-last-handle', 'FixtureLearner')")
    unexpected = []

    def observe(request):
        if not request.url.startswith(origin + "/") or request.method != "GET":
            unexpected.append(request.method + " " + urlsplit(request.url).path)

    context.on("request", observe)
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4 if mobile else 1})
    cdp.send("Network.enable")
    cdp.send("Network.emulateNetworkConditions", {
        "offline": False, "latency": 150 if mobile else 20,
        "downloadThroughput": 200000 if mobile else 10000000, "uploadThroughput": 1000000,
    })
    # Routing disables Chromium's HTTP cache. Block external HTTPS at the
    # browser boundary instead and reject unexpected requests after each run.
    cdp.send("Network.setBlockedURLs", {"urls": ["https://*"]})

    def open_task():
        page.goto(origin + paths[route], wait_until="domcontentloaded", timeout=90000)
        if route == "search":
            expect(page.get_by_label("Codeforces handle")).to_be_visible(timeout=90000)
        elif route == "practice":
            expect(page.get_by_role("button", name="Start today’s plan").first).to_be_enabled(timeout=90000)
        elif route == "profile":
            expect(page.locator(".recharts-surface").first).to_be_visible(timeout=90000)
        else:
            expect(page.get_by_text("Read two integers.")).to_be_visible(timeout=90000)
            expect(page.get_by_label("Solution code editor")).to_be_visible(timeout=90000)

    try:
        if warm:
            open_task()
            page.wait_for_timeout(250)
            page.goto(origin + "/__fixture_blank__", wait_until="load")
        open_task()
        ready_ms = page.evaluate("performance.now()")
        page.wait_for_timeout(250)
        result = page.evaluate(SNAPSHOT)
        assets = [r for r in result["resources"] if r["name"].startswith(origin + "/assets/")]
        hits = sum(r["transfer"] == 0 and r["encoded"] > 0 for r in assets)
        assert not unexpected, unexpected
        assert assets and (hits > 0 if warm else hits == 0), f"Unexpected cache state, hits={hits}"
        return {"readyMs": ready_ms, "cls": result["cls"], "cacheHits": hits,
                "staticTransferBytes": sum(r["transfer"] for r in assets)}
    finally:
        context.close()


def compare_caches(browser, origin, repetitions):
    for mobile in (False, True):
        for route in ("search", "practice", "profile", "solve"):
            groups = {"cold": [], "warm": []}
            failures = []
            for trial in range(repetitions):
                for mode in (("cold", "warm") if trial % 2 == 0 else ("warm", "cold")):
                    try:
                        groups[mode].append(cache_journey(browser, origin, route, mobile, mode == "warm"))
                    except Exception as error:
                        failures.append({"mode": mode, "trial": trial + 1, "error": str(error)[:300]})
            for mode, samples in groups.items():
                ready = sorted(s["readyMs"] for s in samples)
                print(json.dumps({"device": "slow-mobile" if mobile else "desktop", "route": route,
                    "cache": mode, "trials": repetitions, "successes": len(samples),
                    "medianReadyMs": round(statistics.median(ready), 1) if ready else None,
                    "p95ReadyMs": round(ready[math.ceil(.95 * len(ready)) - 1], 1) if ready else None,
                    "medianCls": round(statistics.median(s["cls"] for s in samples), 4) if samples else None,
                    "medianStaticTransferBytes": round(statistics.median(s["staticTransferBytes"] for s in samples)) if samples else None,
                    "medianCacheHits": statistics.median(s["cacheHits"] for s in samples) if samples else None,
                    "failures": [f for f in failures if f["mode"] == mode]}, separators=(",", ":")), flush=True)
            if failures:
                raise AssertionError("Cache comparison had failed journeys")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--repetitions", type=int, default=3)
    parser.add_argument("--cache-comparison", action="store_true", help="Compare cold and warm HTTP caches without running code")
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if args.repetitions < 1 or not (dist / "index.html").is_file():
        parser.error("Build dist first and choose at least one repetition.")
    FixtureHandler.data = fixture_data()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(FixtureHandler, directory=str(dist)))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as playwright:
            launch_args = ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
                           "--disable-background-networking"] if args.cache_comparison else []
            browser = playwright.chromium.launch(headless=True, executable_path=args.chrome, args=launch_args)
            if args.cache_comparison:
                compare_caches(browser, origin, args.repetitions)
                browser.close()
                return
            for mobile in (False, True):
                for route in ("search", "practice", "profile", "solve"):
                    trials = [journey(browser, origin, route, mobile) for _ in range(args.repetitions)]
                    for index, stage in enumerate(trials[0]):
                        samples = [trial[index] for trial in trials]
                        ready = sorted(sample["readyMs"] for sample in samples)
                        lcp = [sample["lcpMs"] for sample in samples if sample["lcpMs"] is not None]
                        interaction = [sample["longestObservedInteractionMs"] for sample in samples
                                       if sample["longestObservedInteractionMs"] is not None]
                        print(json.dumps({"device": "slow-mobile" if mobile else "desktop",
                            "route": route, "stage": stage["stage"], "trials": len(samples),
                            "medianReadyMs": round(statistics.median(ready), 1),
                            "p95ReadyMs": round(ready[math.ceil(.95 * len(ready)) - 1], 1),
                            "medianCls": round(statistics.median(s["cls"] for s in samples), 4),
                            "medianObservedLcpMs": round(statistics.median(lcp), 1) if lcp else None,
                            "medianLongestInteractionMs": round(statistics.median(interaction), 1) if interaction else None,
                            "interactionSamples": len(interaction),
                            "lastTrial": stage}, separators=(",", ":")), flush=True)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
