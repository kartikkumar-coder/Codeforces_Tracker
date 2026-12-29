"""Measure a controlled Practice journey after building dist. Requires Playwright.

Run with python -m scripts.benchmark_practice_browser from the repository root.

Compare a synthetic unpaged catalog with the current paged catalog in the same
client. Network delays are simulated from gzip bytes and an RTT. No external
requests or account writes are allowed. This is a lab estimate, not field data.
"""
import argparse
import gzip
import json
import math
import os
import statistics
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from playwright.sync_api import expect, sync_playwright

from scripts.browser_catalog_fixture import catalog_response
from scripts.benchmark_practice_catalog import FIELDS, fixture


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def payload_bytes(payload):
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=True).encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--size", type=int, default=11643)
    parser.add_argument("--history-size", type=int, default=0, help="Synthetic public submissions to load")
    parser.add_argument("--repetitions", type=int, default=3)
    parser.add_argument("--modes", nargs="+", choices=("unpaged", "topic", "paged"), default=("unpaged", "topic", "paged"))
    args = parser.parse_args()
    if args.size < 10 or not 0 <= args.history_size <= 10000 or args.repetitions < 1 or not (Path(args.dist) / "index.html").is_file():
        parser.error("Build dist first and use a size of at least 10 and positive repetitions.")
    problems = [{k: p[k] for k in FIELDS if k in p} for p in fixture(args.size)]
    history = []
    for i in range(args.history_size):
        problem = problems[i % len(problems)]
        history.append({"id": 100000 + i, "contest_id": problem["contestId"],
                        "creation_time_seconds": 1_790_000_000 - i * 60,
                        "relative_time_seconds": i * 60, "problem": problem,
                        "author": {"handle": "FixtureLearner"},
                        "verdict": "OK" if i % 3 == 0 else "WRONG_ANSWER"})
    history_body = payload_bytes({"success": True, "data": history})
    history_gzip = len(gzip.compress(history_body, mtime=0))
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(Path(args.dist).resolve())))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    rows = []
    payload_cache = {}
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=args.chrome)
            for network, rtt, bytes_per_second, cpu in (("desktop", .02, 10_000_000, 1), ("slow-mobile", .15, 200_000, 4)):
                for repetition in range(-1, args.repetitions):
                    # Alternate order to reduce systematic warm-up bias.
                    modes = args.modes if repetition % 2 == 0 else reversed(args.modes)
                    for mode in modes:
                        for cache in ("cold", "warm"):
                            requests = []
                            history_requests = []
                            context = browser.new_context(viewport={"width": 390 if cpu > 1 else 1280, "height": 900}, service_workers="block")
                            page = context.new_page()
                            cdp = context.new_cdp_session(page)
                            cdp.send("Emulation.setCPUThrottlingRate", {"rate": cpu})
                            context.add_init_script("""(() => {
                              window.catalogParseMs = 0;
                              const parse = JSON.parse;
                              JSON.parse = function(text, ...args) {
                                if (typeof text !== 'string' || !text.includes('\\\"problems\\\"') || !text.includes('contestId')) return parse.call(this, text, ...args);
                                const start = performance.now();
                                try { return parse.call(this, text, ...args); }
                                finally { window.catalogParseMs += performance.now() - start; }
                              };
                            })();""")
                            if args.history_size:
                                context.add_init_script("localStorage.setItem('cf-last-handle', 'FixtureLearner');")

                            def route_request(route):
                                request = route.request
                                path = urlsplit(request.url).path
                                if not request.url.startswith(origin + "/") or request.method != "GET":
                                    route.abort()
                                elif path == "/api/general/practice/catalog":
                                    key = (mode, request.url)
                                    if key not in payload_cache:
                                        if mode == "unpaged":
                                            data = {"success": True, "data": {"problems": problems, "total": len(problems), "version": "a" * 64, "nextOffset": None}}
                                        else:
                                            catalog_url = request.url
                                            if mode == "topic":
                                                # The previous client requested the entire topic.
                                                parts = urlsplit(catalog_url)
                                                query = dict(parse_qsl(parts.query))
                                                query.pop("max_rating", None)
                                                query["min_rating"] = "800"  # Implementation minimum
                                                catalog_url = urlunsplit(parts._replace(query=urlencode(query)))
                                            data = catalog_response(catalog_url, problems)
                                        body = payload_bytes(data)
                                        payload_cache[key] = (body, len(gzip.compress(body, mtime=0)))
                                    body, compressed = payload_cache[key]
                                    requests.append((len(body), compressed))
                                    time.sleep(rtt + compressed / bytes_per_second + (.35 if cache == "cold" and len(requests) == 1 else .01))
                                    route.fulfill(content_type="application/json", body=body)
                                elif args.history_size and path == "/api/user/FixtureLearner/submissions":
                                    history_requests.append(path)
                                    time.sleep(rtt + history_gzip / bytes_per_second + (.35 if cache == "cold" else .01))
                                    route.fulfill(content_type="application/json", body=history_body)
                                elif args.history_size and path == "/api/user/FixtureLearner":
                                    route.fulfill(json={"success": True, "data": {"handle": "FixtureLearner", "rating": 1000,
                                        "max_rating": 1000, "contribution": 0, "last_online_time_seconds": 1790000000,
                                        "registration_time_seconds": 1500000000, "friend_of_count": 0, "avatar": ""}})
                                elif path.startswith("/api/"):
                                    route.fulfill(status=401, json={"detail": "Anonymous fixture"}) if path == "/api/auth/me" else route.fulfill(json={"success": True, "data": []})
                                else:
                                    route.continue_()

                            context.route("**/*", route_request)
                            page.goto(origin + "/practice?topic=implementation&level=foundation", wait_until="domcontentloaded")
                            start_plan = page.get_by_role("button", name="Start today’s plan").first
                            expect(start_plan).to_be_enabled(timeout=90000)
                            plan_ms = page.evaluate("performance.now()")
                            start_plan.click()
                            page.get_by_role("button", name="Mark study task done").first.click()
                            link = page.get_by_role("link", name="Continue solving").first
                            expect(link).to_be_visible()
                            ready_ms = page.evaluate("performance.now()")
                            href = link.get_attribute("href")
                            assert href and requests, "No usable recommendation or catalog response"
                            assert not args.history_size or history_requests, "Synthetic submission history was not loaded"
                            if repetition >= 0:
                                rows.append({"network": network, "cache": cache, "mode": mode, "trial": repetition + 1,
                                         "planEnabledMs": round(plan_ms, 1), "readyMs": round(ready_ms, 1), "parseMs": round(page.evaluate("window.catalogParseMs"), 1),
                                         "requests": len(requests), "decodedBytes": sum(x[0] for x in requests),
                                         "gzipBytes": sum(x[1] for x in requests), "firstGzipBytes": requests[0][1], "recommendation": href})
                            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    assert len({row["recommendation"] for row in rows}) == 1, "Recommendation changed between fixtures"
    for network in ("desktop", "slow-mobile"):
        for cache in ("cold", "warm"):
            groups = {mode: [row for row in rows if (row["network"], row["cache"], row["mode"]) == (network, cache, mode)] for mode in args.modes}
            medians = {mode: {key: round(statistics.median(row[key] for row in group), 1)
                              for key in ("planEnabledMs", "readyMs", "parseMs", "requests", "decodedBytes", "gzipBytes", "firstGzipBytes")}
                       for mode, group in groups.items()}
            p95 = {mode: sorted(row["readyMs"] for row in group)[math.ceil(len(group) * .95) - 1]
                   for mode, group in groups.items()}
            print(json.dumps({"network": network, "cache": cache, "trials": args.repetitions, "historySize": args.history_size,
                              "medians": medians, "p95ReadyMs": p95, "failures": 0}))
    print("PASS identical recommendation across controlled trials; timing is simulated and excludes field conditions.")


if __name__ == "__main__":
    main()
