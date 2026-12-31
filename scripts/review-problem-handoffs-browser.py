"""Exercise Problems, Practice and Solve handoffs using only local fixtures."""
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    args = parser.parse_args()
    if not (Path(args.dist) / "index.html").is_file():
        parser.error("Build the frontend first.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(Path(args.dist).resolve())))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    problems = [{"contestId": 1801, "index": "A", "name": "Search fixture", "type": "PROGRAMMING",
                 "rating": 1200, "tags": ["implementation", "binary search"]},
                {"contestId": 1802, "index": "B", "name": "Other fixture", "type": "PROGRAMMING",
                 "rating": 1300, "tags": ["sorting"]}]
    submissions = [{"id": sid, "contest_id": problem["contestId"], "creation_time_seconds": 1700000000 + sid,
                    "relative_time_seconds": 0, "problem": problem, "author": {"handle": "FixtureLearner"},
                    "verdict": verdict, "programming_language": "GNU C++17", "testset": "TESTS",
                    "passed_test_count": 1, "time_consumed_millis": 10, "memory_consumed_bytes": 1024}
                   for sid, problem, verdict in [(3, problems[0], "WRONG_ANSWER"), (2, problems[0], "OK"),
                                                 (1, problems[1], "WRONG_ANSWER")]]
    writes = []

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + "/") or request.method != "GET":
            writes.append((request.method, path))
            route.abort()
        elif path == "/api/auth/me":
            route.fulfill(status=401, json={"detail": "Anonymous fixture"})
        elif path == "/api/user/FixtureLearner":
            route.fulfill(json={"success": True, "data": {"handle": "FixtureLearner", "rating": 1200,
                "max_rating": 1200, "contribution": 0, "last_online_time_seconds": 1700000000,
                "registration_time_seconds": 1500000000, "friend_of_count": 0, "avatar": ""}})
        elif path == "/api/user/FixtureLearner/submissions":
            route.fulfill(json={"success": True, "data": submissions})
        elif path == "/api/general/practice/catalog":
            route.fulfill(json=catalog_response(request.url, problems))
        elif path.startswith("/api/general/problems/") and path.endswith("/statement"):
            contest, index = path.split("/")[-3:-1]
            route.fulfill(json={"success": True, "data": {"contest_id": int(contest), "index": index, "name": "Search fixture",
                "statement_html": "<p>Read two integers.</p>", "samples": [],
                "source_url": f"https://codeforces.com/problemset/problem/{contest}/{index}"}})
        elif path.startswith("/api/"):
            route.fulfill(json={"success": True, "data": []})
        else:
            route.continue_()

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=args.chrome)
            for width in (1280, 390):
                context = browser.new_context(viewport={"width": width, "height": 900}, reduced_motion="reduce", service_workers="block")
                context.add_init_script("localStorage.setItem('cf-last-handle', 'FixtureLearner')")
                context.route("**/*", route_request)
                page = context.new_page()
                page.goto(origin + "/problems", wait_until="networkidle")
                page.get_by_label("Filter by solved status").select_option("solved")
                page.get_by_label("Filter by latest verdict").select_option("WRONG_ANSWER")
                page.get_by_role("button", name="Card view").click()
                expect(page.get_by_text("Latest WRONG ANSWER")).to_be_visible()
                expect(page.get_by_text("Solved", exact=True)).to_be_visible()
                page.get_by_label("Related technique").select_option("binary-search")
                page.get_by_label("Study level").select_option("advanced")
                page.get_by_role("link", name="Open Binary search study guide").click()
                expect(page).to_have_url(origin + "/practice?topic=binary-search&level=advanced")
                page.go_back(wait_until="networkidle")
                expect(page.get_by_label("Filter by solved status")).to_have_value("solved")
                expect(page.get_by_label("Filter by latest verdict")).to_have_value("WRONG_ANSWER")
                expect(page.get_by_label("Related technique")).to_have_value("binary-search")
                expect(page.get_by_label("Study level")).to_have_value("advanced")
                page.get_by_role("button", name="Open statement and editor").click()
                expect(page.get_by_role("button", name="Back to Problems")).to_be_visible()
                page.get_by_role("button", name="Back to Problems").focus()
                page.keyboard.press("Enter")
                expect(page.get_by_label("Filter by solved status")).to_have_value("solved")
                expect(page.get_by_label("Study level")).to_have_value("advanced")
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                context.close()
                print(f"PASS {width}px: solved status, latest verdict, lesson and solver returns, keyboard, reduced motion")
            submissions = [{**submissions[0], "id": i + 1, "contest_id": 3000 + i,
                            "problem": {**problems[0], "contestId": 3000 + i, "name": f"Dense {i + 1}"}}
                           for i in range(105)]
            context = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce", service_workers="block")
            context.add_init_script("localStorage.setItem('cf-last-handle', 'FixtureLearner')")
            context.route("**/*", route_request)
            page = context.new_page()
            page.goto(origin + "/problems", wait_until="networkidle")
            page.get_by_role("button", name="Table view").click()
            page.get_by_role("button", name="Next page").click()
            page.get_by_role("link", name="Dense 101").click()
            page.get_by_role("button", name="Back to Problems").click()
            expect(page.get_by_role("status").filter(has_text="Showing 101–105 of 105")).to_be_visible()
            expect(page.get_by_role("combobox", name="Problem", exact=True)).to_have_value("3100-A")
            page.get_by_role("button", name="Card view").click()
            for _ in range(3):
                page.get_by_role("button", name="Show more problems").click()
            page.get_by_role("link", name="Dense 101").click()
            page.get_by_role("button", name="Back to Problems").click()
            expect(page.get_by_role("link", name="Dense 101")).to_be_visible()
            expect(page.get_by_role("combobox", name="Problem", exact=True)).to_have_value("3100-A")
            context.close()
            print("PASS dense table and expanded cards restored after Solve")
            context = browser.new_context(viewport={"width": 390, "height": 900}, reduced_motion="reduce", service_workers="block")
            context.add_init_script("localStorage.setItem('cf-last-handle', 'FixtureLearner'); "
                "localStorage.setItem('cf-tracker-practice-targets-v1', JSON.stringify([['scope:guest:fixturelearner', 1800]]))")
            context.route("**/*", route_request)
            page = context.new_page()
            all_submissions = submissions
            submissions = all_submissions[:4]
            page.goto(origin + "/solving", wait_until="networkidle")
            expect(page.get_by_text("No lesson suggestion has enough matching evidence yet.")).to_be_visible()
            submissions = all_submissions[:5]
            page.reload(wait_until="networkidle")
            expect(page.get_by_text("0 of 5 distinct problems solved (0.0%).")).to_be_visible()
            page.get_by_role("combobox", name="Lesson topic").select_option("sorting")
            page.get_by_role("link", name="Open Sorting lesson").click()
            expect(page).to_have_url(origin + "/practice?topic=sorting")
            assert page.evaluate("JSON.parse(localStorage.getItem('cf-tracker-practice-targets-v1'))[0][1]") == 1800
            context.close()
            print("PASS small samples withheld, alternate lesson opened and saved target preserved")
            browser.close()
        assert not writes, writes
        print("PASS no external requests or API writes")
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
