"""Exercise the built Practice training workflow with isolated browser fixtures.

Requires Python Playwright and a Chromium executable. Run after npm run build.
"""

import argparse
import json
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright
from browser_catalog_fixture import catalog_response


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def open_tools(page):
    summary = page.get_by_text("Goals, insights and tools")
    if not summary.locator("..").evaluate("(details) => details.open"):
        summary.click()


def review_secondary_sections(browser, origin, route_request):
    context = browser.new_context(viewport={"width": 390, "height": 844},
                                  reduced_motion="reduce", service_workers="block")
    chunks = []
    fail_weekly = True

    def route_secondary(route):
        nonlocal fail_weekly
        path = urlparse(route.request.url).path
        match = re.search(r"/assets/(WeeklyDashboard|TrainingJournal)-[^/]+\.js$", path)
        if match:
            chunks.append(match.group(1))
            if match.group(1) == "WeeklyDashboard" and fail_weekly:
                fail_weekly = False
                route.abort()
                return
        route_request(route)

    context.route("**/*", route_secondary)
    page = context.new_page()
    page.goto(origin + "/practice", wait_until="networkidle")
    assert not chunks, chunks
    page.locator("#weekly-dashboard").scroll_into_view_if_needed()
    retry = page.get_by_role("button", name="Retry weekly dashboard")
    expect(retry).to_be_visible()
    retry.focus()
    page.keyboard.press("Enter")
    expect(page.get_by_role("region", name="Weekly dashboard")).to_be_visible()
    page.locator("#training-journal-title").scroll_into_view_if_needed()
    journal = page.get_by_role("region", name="Mistake journal")
    journal.get_by_role("button", name="Add journal entry").focus()
    page.keyboard.press("Enter")
    note = journal.get_by_label("What will you change next time?")
    expect(note).to_be_focused()
    note.fill("Preserve this draft.")
    page.reload(wait_until="networkidle")
    expect(note).to_have_value("Preserve this draft.")
    expect(note).to_be_focused()
    page.goto(origin + "/practice#weekly-dashboard", wait_until="networkidle")
    expect(page.get_by_role("heading", name="Weekly dashboard")).to_be_focused()
    assert "WeeklyDashboard" in chunks and "TrainingJournal" in chunks, chunks
    context.close()
    print("PASS secondary sections defer, retry, restore drafts and focus direct links")


def review_lazy_sections(browser, origin, route_request):
    context = browser.new_context(viewport={"width": 390, "height": 844},
                                  reduced_motion="reduce", service_workers="block")
    blocked = set()
    allow_chunks = False
    def lazy_failure_route(route):
        path = urlparse(route.request.url).path
        match = re.search(r"/assets/(TopicStudyReader|TopicRecallCheckpoint)-[^/]+\.js$", path)
        if match and not allow_chunks:
            blocked.add(match.group(1))
            route.abort()
        else:
            route_request(route)
    context.route("**/*", lazy_failure_route)
    page = context.new_page()
    page.goto(origin + "/practice?topic=implementation&level=foundation", wait_until="networkidle")
    guide = page.get_by_role("group", name="Study guide")
    recall = page.get_by_role("group", name="Recall checkpoint")
    expect(guide.get_by_role("alert")).to_be_visible()
    expect(recall.get_by_role("alert")).to_be_visible()
    assert blocked == {"TopicStudyReader", "TopicRecallCheckpoint"}, blocked
    allow_chunks = True
    expect(page.get_by_role("button", name="Jump to practice problems")).to_be_visible()
    guide.get_by_role("button", name="Retry study guide").focus()
    page.keyboard.press("Enter")
    expect(guide).to_be_focused()
    expect(guide.get_by_role("heading", name="Worked example")).to_be_visible()
    recall.get_by_role("button", name="Retry recall checkpoint").click()
    expect(recall.get_by_role("button", name="Start checkpoint")).to_be_visible()
    expect(page.get_by_label("Choose a topic")).to_have_value("implementation")
    context.close()
    print("PASS failed lazy sections retry in place with keyboard focus and selected topic preserved")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--lazy-only", action="store_true", help="Run only the failed module recovery fixture")
    parser.add_argument("--secondary-only", action="store_true", help="Run only the deferred dashboard and journal fixture")
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    writes = []
    problems_unavailable = False
    study_arm = None
    study_calls = []
    problems = [
        {"contestId": 2100 + i, "index": "A", "name": f"Exercise {rating}",
         "type": "PROGRAMMING", "rating": rating, "tags": ["implementation"]}
        for i, rating in enumerate([800, 900, 1000, 1100, 1200, 1400])
    ]
    problems.append({"contestId": 2199, "index": "A", "name": "Additional foundation fixture",
                     "type": "PROGRAMMING", "rating": 900, "tags": ["implementation"]})
    problems.append({"contestId": 2200, "index": "A", "name": "Continuation foundation fixture",
                     "type": "PROGRAMMING", "rating": 900, "tags": ["implementation"]})

    def route_request(route):
        request = route.request
        url = urlparse(request.url)
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif url.path.startswith("/api/"):
            if study_arm and url.path == "/api/general/practice-experiment":
                if request.method == "GET":
                    route.fulfill(json={"available": True, "processing": True})
                elif request.method == "POST":
                    payload = request.post_data_json
                    assert set(payload) == {"token", "action", "consent", "protocol"} and payload["consent"] is True
                    assert payload["protocol"] == 2
                    study_calls.append(payload["action"])
                    route.fulfill(status=200, json={"arm": study_arm}) if payload["action"] == "assign" else route.fulfill(status=204)
                else:
                    route.abort()
                return
            if request.method != "GET":
                writes.append(request.method + " " + url.path)
                route.abort()
                return
            if url.path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Anonymous fixture"})
            elif url.path == "/api/general/practice/catalog":
                if problems_unavailable:
                    route.fulfill(status=503, json={"detail": "Fixture unavailable"})
                else:
                    route.fulfill(json=catalog_response(request.url, problems))
            elif url.path == "/api/general/problems":
                if problems_unavailable:
                    route.fulfill(status=503, json={"detail": "Fixture unavailable"})
                else:
                    route.fulfill(json={"success": True, "data": {"problems": problems, "problemStatistics": []}})
            elif url.path == "/api/general/contests":
                route.fulfill(json={"success": True, "data": [{"id": 2100, "name": "Fixture Round", "type": "CF",
                    "phase": "FINISHED", "frozen": False, "duration_seconds": 7200, "start_time_seconds": 1000,
                    "relative_time_seconds": 0}]})
            elif url.path.startswith("/api/general/problems/") and url.path.endswith("/statement"):
                _, _, _, _, contest, index, _ = url.path.split("/")
                route.fulfill(json={"success": True, "data": {
                    "contest_id": int(contest), "index": index, "name": "Continuation fixture",
                    "statement_html": "<p>Read two integers.</p>",
                    "samples": [{"input": "1 2\n", "output": "3\n"}],
                    "source_url": f"https://codeforces.com/problemset/problem/{contest}/{index}",
                }})
            elif url.path == "/api/general/health":
                route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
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
            browser = playwright.chromium.launch(headless=True, executable_path=chrome, timeout=30000)
            if args.secondary_only:
                review_secondary_sections(browser, origin, route_request)
                browser.close()
                assert not writes, writes
                print("PASS no API writes")
                return
            if args.lazy_only:
                review_lazy_sections(browser, origin, route_request)
                browser.close()
                assert not writes, writes
                print("PASS no API writes")
                return
            for width, height in [(1280, 900), (390, 844)]:
                context = browser.new_context(viewport={"width": width, "height": height},
                                              reduced_motion="reduce", service_workers="block")
                context.route("**/*", route_request)
                context.add_init_script("""(() => {
                  const key = 'cf-tracker-training-v1:guest:';
                  if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
                    version: 1, minutes: 60, dismissed: [], journal: [], plan: null,
                    cards: [{problem: {contestId: 2000, index: 'A', name: 'Review fixture', rating: 1200},
                      topicId: 'implementation', source: 'manual', stage: 0,
                      dueAt: Date.now() - 2 * 86400000, lastReviewedAt: Date.now() - 10 * 86400000, revision: 1}]
                  }));
                })();""")
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(origin + "/practice", wait_until="networkidle")
                if width < 640:
                    search = page.get_by_role("button", name="Open handle search")
                    expect(search).to_be_visible()
                    search.focus()
                    page.keyboard.press("Enter")
                    expect(page.get_by_role("textbox", name="Search user")).to_be_focused()
                    page.keyboard.press("Escape")
                    expect(search).to_be_focused()
                    expect(page.get_by_role("textbox", name="Search user")).to_be_hidden()
                else:
                    page.keyboard.press("Control+k")
                    expect(page.get_by_role("textbox", name="Search user")).to_be_focused()
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                short = page.get_by_role("region", name="Return to practice")
                launch = short.get_by_role("button", name="Start a short session")
                launch.focus()
                page.keyboard.press("Enter")
                expect(short.get_by_role("heading", name="Return to practice")).to_be_focused()
                short.get_by_label("Review priority for this session").select_option("topic")
                expect(short.get_by_role("link", name="2000A. Review fixture")).to_be_visible()
                short.get_by_role("button", name="Finish short session").focus()
                page.keyboard.press("Enter")
                expect(launch).to_be_focused()
                page.locator("#weekly-dashboard").scroll_into_view_if_needed()
                weekly = page.get_by_role("region", name="Weekly dashboard")
                expect(weekly.get_by_text("No weekly goal set.")).to_be_visible()
                weekly.get_by_role("link", name="Manage learning goal").focus()
                page.keyboard.press("Enter")
                expect(page.locator("#goal-path-title")).to_be_focused()
                page.get_by_text("Goals, insights and tools").click()
                reviews = page.get_by_role("region", name="Spaced review")
                reviews.get_by_role("button", name="Pause review").focus()
                page.keyboard.press("Enter")
                reviews.get_by_role("button", name="Paused").click()
                reviews.get_by_role("button", name="Resume review").focus()
                page.keyboard.press("Enter")
                reviews.get_by_role("button", name="Due now").click()
                plan = page.get_by_role("region", name="Today’s training plan")
                expect(plan.get_by_role("button", name="Start today’s plan")).to_be_enabled()
                plan.get_by_label("Session length").select_option("30")
                home = page.get_by_role("region", name="Start today’s session")
                home.get_by_role("button", name="Start today’s plan").focus()
                page.keyboard.press("Enter")
                expect(page.get_by_role("button", name="Continue lesson")).to_be_visible()
                plan.get_by_role("button", name="Good", exact=True).focus()
                page.keyboard.press("Enter")
                expect(plan.get_by_text("1 of", exact=False)).to_be_visible()
                open_tools(page)
                insights = page.get_by_role("region", name="Progress insights")
                date_range = insights.get_by_label("Insight date range")
                date_range.focus()
                date_range.select_option("7")
                expect(insights.get_by_text("1 review grades in this window", exact=False)).to_be_visible()
                expect(insights.get_by_text("1 of 1 known due cycles")).to_be_visible()
                insights.get_by_text("Topic breakdown").focus()
                page.keyboard.press("Enter")
                expect(insights.get_by_text("Problems can cover multiple topics.", exact=False)).to_be_visible()
                page.locator("#training-journal-title").scroll_into_view_if_needed()
                journal = page.get_by_role("region", name="Mistake journal")
                journal.get_by_role("button", name="Add journal entry").focus()
                page.keyboard.press("Enter")
                note = journal.get_by_label("What will you change next time?")
                expect(note).to_be_focused()
                note.fill("Check the boundary case first.")
                page.reload(wait_until="networkidle")
                open_tools(page)
                expect(date_range).to_have_value("7")
                expect(insights.get_by_text("1 of 1 known due cycles")).to_be_visible()
                expect(journal.get_by_label("What will you change next time?")).to_have_value("Check the boundary case first.")
                journal.get_by_role("button", name="Save entry").focus()
                page.keyboard.press("Enter")
                page.reload(wait_until="networkidle")
                page.locator("#training-journal-title").scroll_into_view_if_needed()
                expect(journal.get_by_text("Check the boundary case first.")).to_be_visible()
                page.locator("#weekly-dashboard").scroll_into_view_if_needed()
                reflection = page.get_by_role("region", name="Weekly reflection")
                expect(reflection.get_by_text("journal entry points to", exact=False)).to_be_visible()
                reflection.get_by_role("button", name="Write in the mistake journal").focus()
                page.keyboard.press("Enter")
                expect(journal.get_by_label("What will you change next time?")).to_be_focused()
                journal.get_by_role("button", name="Cancel").click()
                expect(plan.get_by_label("Session length")).to_have_value("30")
                plan.get_by_role("button", name="Go to lesson").click()
                expect(page.get_by_role("heading", name="Implementation", exact=True)).to_be_focused()
                page.get_by_text("Adjust problem difficulty").click()
                difficulty = page.get_by_label("Preferred problem rating")
                difficulty.focus()
                difficulty.select_option("adaptive")
                expect(page.get_by_text("low confidence", exact=False)).to_be_visible()
                page.reload(wait_until="networkidle")
                page.get_by_text("Adjust problem difficulty").click()
                expect(difficulty).to_have_value("adaptive")
                difficulty.select_option("auto")
                open_tools(page)
                expect(page.get_by_text("Sign in and open a profile to sync", exact=False)).to_be_visible()
                page.get_by_role("button", name="Set learning goal").focus()
                page.keyboard.press("Enter")
                page.get_by_label("Goal type").select_option("topic")
                page.get_by_label("Target topic").select_option("binary-search")
                page.get_by_role("button", name="Save goal").focus()
                page.keyboard.press("Enter")
                expect(page.get_by_text("Topic goal Binary search", exact=False)).to_be_visible()
                page.get_by_role("button", name="Start optional diagnostic").click()
                page.get_by_role("radio").first.check()
                page.get_by_role("region", name="Your learning goal").get_by_role("button", name="Check answer").click()
                page.get_by_role("button", name="Stop and save answers").click()
                expect(page.get_by_text("Last diagnostic", exact=False)).to_be_visible()
                page.reload(wait_until="networkidle")
                open_tools(page)
                expect(page.get_by_text("Topic goal Binary search", exact=False)).to_be_visible()
                contest = page.get_by_role("region", name="Contest preparation")
                contest.get_by_role("button", name="Set up timed practice").focus()
                page.keyboard.press("Enter")
                contest.get_by_label("Past contest").select_option("2100")
                contest.get_by_label("Time limit").select_option("30")
                contest.get_by_role("button", name="Start timed session").focus()
                page.keyboard.press("Enter")
                expect(contest.get_by_role("heading", name="Fixture Round · running")).to_be_focused()
                contest.get_by_role("button", name="Pause timer").focus()
                page.keyboard.press("Enter")
                page.reload(wait_until="networkidle")
                open_tools(page)
                expect(contest.get_by_role("heading", name="Fixture Round · paused")).to_be_visible()
                contest.get_by_role("button", name="Resume timer").click()
                contest.get_by_role("button", name="Finish session").click()
                expect(contest.get_by_role("heading", name="Upsolving review")).to_be_visible()
                contest.get_by_role("button", name="Add to review schedule").click()
                expect(contest.get_by_role("button", name="In review schedule")).to_be_disabled()
                contest.get_by_role("button", name="Log in mistake journal").click()
                expect(journal.get_by_label("What will you change next time?")).to_be_focused()
                journal.get_by_label("What will you change next time?").fill("Review the sample boundaries.")
                journal.get_by_role("button", name="Save entry").click()
                expect(journal.get_by_text("Review the sample boundaries.")).to_be_visible()
                page.get_by_label("Choose a topic", exact=True).select_option("implementation")
                page.get_by_role("button", name="Jump to recall checkpoint").focus()
                page.keyboard.press("Enter")
                checkpoint = page.get_by_role("region", name="Topic recall checkpoint")
                checkpoint.get_by_role("button", name="Start checkpoint").focus()
                page.keyboard.press("Enter")
                for index, answer in enumerate(["n − 1", "2", "n − 1"]):
                    expect(checkpoint.get_by_role("heading", name=f"Question {index + 1} of 3")).to_be_focused()
                    checkpoint.get_by_role("radio", name=answer, exact=True).check()
                    checkpoint.get_by_role("button", name="Check answer").focus()
                    page.keyboard.press("Enter")
                    expect(checkpoint.get_by_text("Correct.", exact=False)).to_be_visible()
                    checkpoint.get_by_role("button", name="Finish checkpoint" if index == 2 else "Next question").click()
                expect(checkpoint.get_by_role("heading", name="Checkpoint result · 3 of 3 correct")).to_be_focused()
                checkpoint.get_by_role("button", name="Try again").click()
                for index, answer in enumerate(["n", "2", "n − 1"]):
                    checkpoint.get_by_role("radio", name=answer, exact=True).check()
                    checkpoint.get_by_role("button", name="Check answer").click()
                    checkpoint.get_by_role("button", name="Finish checkpoint" if index == 2 else "Next question").click()
                expect(checkpoint.get_by_role("heading", name="Checkpoint result · 2 of 3 correct")).to_be_visible()
                revisit = page.get_by_role("region", name="Recall to revisit")
                expect(revisit.get_by_text("Implementation · Review missed ideas")).to_be_visible()
                page.reload(wait_until="networkidle")
                expect(revisit.get_by_text("Implementation · Review missed ideas")).to_be_visible()
                # Simulate an existing v1 browser record and verify a due repeat uses the alternate form.
                page.evaluate("""() => {
                  const key = Object.keys(localStorage).find(k => k.endsWith(':checkpoint-v2:implementation'));
                  if (!key) throw new Error('Missing checkpoint fixture');
                  const oldKey = key.replace(':checkpoint-v2:', ':checkpoint-v1:');
                  const at = Date.now() - 86400001;
                  localStorage.removeItem(key);
                  localStorage.setItem(oldKey, JSON.stringify({version: 1, lastAttemptAt: at,
                    lastCorrect: 3, firstPassAt: at, lastRecallAt: null}));
                }""")
                page.reload(wait_until="networkidle")
                expect(revisit.get_by_text("Implementation · Repeat check due")).to_be_visible()
                revisit.get_by_role("button", name="Open Implementation").click()
                page.get_by_role("button", name="Jump to recall checkpoint").click()
                checkpoint.get_by_role("button", name="Take checkpoint again").click()
                expect(checkpoint.get_by_text("Spaced retrieval · alternate question set")).to_be_visible()
                for index, answer in enumerate(["7", "0", "Remove, then insert"]):
                    checkpoint.get_by_role("radio", name=answer, exact=True).check()
                    checkpoint.get_by_role("button", name="Check answer").click()
                    checkpoint.get_by_role("button", name="Finish checkpoint" if index == 2 else "Next question").click()
                expect(checkpoint.get_by_role("heading", name="Checkpoint result · 3 of 3 correct")).to_be_visible()
                assert page.evaluate("""() => {
                  const key = Object.keys(localStorage).find(k => k.endsWith(':checkpoint-v2:implementation'));
                  const data = JSON.parse(localStorage.getItem(key));
                  return data.anchorVariant === 'B' && data.lastRecallAt !== null && data.legacy &&
                    !!localStorage.getItem(key.replace(':checkpoint-v2:', ':checkpoint-v1:'));
                }""")
                open_tools(page)
                backup = page.get_by_role("region", name="Local training backup")
                fixture = {
                    "format": "cf-tracker-practice-training", "version": 1, "exportedAt": 1700000000000,
                    "profile": {"accountId": None, "handle": ""},
                    "training": {"cards": [], "plan": None, "journal": [{
                        "id": "backup-fixture", "topicId": "implementation", "category": "Edge case",
                        "note": "Verify backup fixture", "resolved": False,
                        "createdAt": 1700000000000, "updatedAt": 1700000000000,
                    }]},
                }
                file_input = backup.get_by_label("Choose a training backup to preview")
                file_input.focus()
                file_input.set_input_files({"name": "backup.json", "mimeType": "application/json",
                                            "buffer": json.dumps(fixture).encode()})
                expect(backup.get_by_role("heading", name="Backup preview")).to_be_focused()
                expect(backup.get_by_text("Journal entries to add · 1")).to_be_visible()
                expect(journal.get_by_text("Verify backup fixture")).not_to_be_visible()
                backup.get_by_role("button", name="Confirm local merge").focus()
                page.keyboard.press("Enter")
                expect(backup.get_by_role("status")).to_contain_text("merged locally")
                page.reload(wait_until="networkidle")
                open_tools(page)
                expect(journal.get_by_text("Verify backup fixture")).to_be_visible()
                opportunities = page.get_by_role("region", name="Competition opportunities")
                opportunities.get_by_text("Back up or restore opportunity plans").click()
                opportunity_fixture = {
                    "format": "cf-tracker-opportunities", "version": 1, "exportedAt": 1700000000000,
                    "profile": {"accountId": None, "handle": ""}, "store": {"version": 1, "opportunities": [{
                        "id": "fixture-event", "revision": 0, "title": "Fixture hackathon",
                        "url": "https://devpost.com/hackathons/fixture", "deadline": "2028-02-29",
                        "topicId": "implementation", "steps": ["submission"],
                        "receipt": {"currency": "USD", "minorUnits": 1234},
                    }]},
                }
                opportunities.get_by_label("Choose an opportunity backup to preview").set_input_files({
                    "name": "opportunities.json", "mimeType": "application/json",
                    "buffer": json.dumps(opportunity_fixture).encode(),
                })
                expect(opportunities.get_by_role("heading", name="Opportunity backup preview")).to_be_focused()
                expect(opportunities.get_by_text("Plans to add · 1")).to_be_visible()
                opportunities.get_by_role("button", name="Confirm local merge").focus()
                page.keyboard.press("Enter")
                expect(opportunities.get_by_text("USD 12.34", exact=False)).to_be_visible()
                page.reload(wait_until="networkidle")
                open_tools(page)
                expect(opportunities.get_by_role("heading", name="Fixture hackathon")).to_be_visible()
                page.get_by_label("Choose a topic", exact=True).select_option("implementation")
                mark = page.get_by_role("button", name="Mark practiced in this browser").first
                mark.focus()
                page.keyboard.press("Enter")
                expect(page.get_by_role("heading", name="Practice this topic")).to_be_focused()
                expect(page.get_by_text("marked practiced in this browser.", exact=False)).to_be_visible()
                assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == "auto"
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                for label, fragment in [("Manage training sync", "training-sync-heading"),
                                        ("training backup", "training-backup-title"),
                                        ("competition plan backup", "opportunity-backup-title")]:
                    page.goto(origin + "/settings#data", wait_until="networkidle")
                    link = page.get_by_role("link", name=label, exact=True)
                    link.focus()
                    page.keyboard.press("Enter")
                    expect(page).to_have_url(origin + "/practice#" + fragment)
                    expect(page.locator("#" + fragment)).to_be_focused()
                    page.reload(wait_until="networkidle")
                    expect(page.locator("#" + fragment)).to_be_focused()
                    page.go_back(wait_until="networkidle")
                    expect(page.get_by_role("button", name="Data", exact=True)).to_have_attribute("aria-pressed", "true")
                page.evaluate("""() => localStorage.setItem('cf-tracker-learning-v1:guest:', JSON.stringify({
                  selectedTopic: 'binary-search', read: [], skipped: [], practiced: []
                }))""")
                catalog_queries = []
                page.on("request", lambda request: catalog_queries.append(parse_qs(urlparse(request.url).query))
                        if urlparse(request.url).path == "/api/general/practice/catalog" else None)
                page.goto(origin + "/practice?topic=implementation&level=foundation", wait_until="networkidle")
                expect(page.get_by_role("heading", name="Implementation problem bank")).to_be_visible()
                assert catalog_queries and "max_rating" in catalog_queries[0], catalog_queries
                assert all("implementation" in query.get("tags", [""])[0].split(",") for query in catalog_queries), catalog_queries
                completion = page.get_by_role("region", name="Complete the solution")
                expect(completion.get_by_text("Complete a running total", exact=False)).to_be_visible()
                completion.get_by_role("radio", name="total ← x", exact=True).focus()
                page.keyboard.press("Space")
                completion.get_by_role("button", name="Check update").focus()
                page.keyboard.press("Enter")
                expect(completion.get_by_role("status")).to_contain_text("Try again")
                completion.get_by_role("button", name="Show a completion hint").click()
                expect(completion.get_by_text("The task asks for a sum", exact=False)).to_be_visible()
                completion.get_by_role("radio", name="total ← total + x", exact=True).check()
                completion.get_by_role("button", name="Check update").click()
                expect(completion.get_by_role("status")).to_contain_text("Correct")
                page.goto(origin + "/practice?topic=binary-search&level=foundation", wait_until="networkidle")
                expect(completion.get_by_text("Complete a lower-bound search", exact=False)).to_be_visible()
                completion.get_by_role("radio", name="hi ← mid", exact=True).check()
                completion.get_by_role("button", name="Check update").click()
                expect(completion.get_by_role("status")).to_contain_text("Correct")
                assert not errors, errors
                print(f"PASS {width}x{height}: keyboard, review, insights, journal, contest recovery, upsolving, recall checkpoints, training and opportunity backups, data links and history, linked catalog requests, practiced focus, reload, reduced motion, width")
                context.close()
            problems_unavailable = True
            context = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce", service_workers="block")
            context.route("**/*", route_request)
            page = context.new_page()
            page.goto(origin + "/practice", wait_until="domcontentloaded")
            retry = page.get_by_role("button", name="Retry problems")
            expect(retry).to_be_visible(timeout=30000)
            page.get_by_role("button", name="Start lesson-only session").focus()
            page.keyboard.press("Enter")
            page.get_by_role("button", name="Mark study task done").click()
            problems_unavailable = False
            retry.click()
            review = page.get_by_role("button", name="Review plan options")
            expect(review).to_be_visible(timeout=30000)
            review.focus()
            page.keyboard.press("Enter")
            expect(page.get_by_role("heading", name="Today’s training plan")).to_be_focused()
            plan = page.get_by_role("region", name="Today’s training plan")
            plan.get_by_role("button", name="Rebuild today’s plan").click()
            plan.get_by_role("button", name="Cancel").click()
            expect(page.get_by_role("heading", name="Today’s session is complete")).to_be_visible()
            plan.get_by_role("button", name="Rebuild today’s plan").click()
            plan.get_by_role("button", name="Confirm rebuild").click()
            expect(plan.get_by_role("link", name="2101A. Exercise 900")).to_be_visible()
            page.get_by_role("button", name="Mark study task done").click()
            expect(page.get_by_role("link", name="Continue solving")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            context.close()
            print("PASS offline lesson, retry, explicit rebuild and keyboard focus")
            for study_arm in ("control", "variant"):
                study_calls.clear()
                context = browser.new_context(viewport={"width": 390, "height": 844},
                                              reduced_motion="reduce", service_workers="block")
                context.route("**/*", route_request)
                page = context.new_page()
                page.goto(origin + "/practice", wait_until="networkidle")
                join = page.get_by_role("button", name="Agree and join the study")
                expect(join).to_be_visible(timeout=30000)
                assert not study_calls
                join.focus()
                page.keyboard.press("Enter")
                expect(page.get_by_text("Study joined.")).to_be_visible()
                steps = page.get_by_role("list", name="Session steps")
                if study_arm == "variant":
                    expect(steps).to_be_visible()
                else:
                    expect(steps).to_have_count(0)
                home = page.get_by_role("region", name="Start today’s session")
                home.get_by_role("button", name="Start today’s plan").focus()
                page.wait_for_function("JSON.parse(sessionStorage.getItem('cf-tracker-practice-experiment-session-v1'))?.exposed === true")
                page.get_by_role("button", name="Report confusing guidance").click()
                expect(page.get_by_role("button", name="Confusing guidance reported")).to_be_disabled()
                home.get_by_role("button", name="Start today’s plan").click()
                page.get_by_role("button", name="Mark study task done").click()
                for _ in range(5):
                    if page.get_by_role("heading", name="Today’s session is complete").is_visible():
                        break
                    page.get_by_role("button", name="Mark practice task done").click()
                expect(page.get_by_role("heading", name="Today’s session is complete")).to_be_visible()
                page.get_by_role("button", name="Withdraw from study").click()
                expect(page.get_by_role("region", name="Optional Practice study")).to_have_count(0)
                assert study_calls == ["assign", "exposed", "confusing", "started", "completed", "revoke"], study_calls
                page.get_by_label("Choose a topic").select_option("binary-search")
                levels = page.get_by_role("group", name="Study and problem levels")
                advanced = levels.get_by_role("button", name=re.compile("^Advanced"))
                advanced.click()
                expect(advanced).to_have_attribute("aria-pressed", "true")
                continuation = page.get_by_role("link", name="Continue with another problem")
                expect(continuation).to_be_visible()
                assert "from=home" in (continuation.get_attribute("href") or "")
                continuation.focus()
                page.keyboard.press("Enter")
                page.wait_for_url("**/solve/**")
                page.get_by_role("button", name="Back to Practice").click()
                expect(page.get_by_role("heading", name="Today’s session is complete")).to_be_focused()
                expect(page.get_by_label("Choose a topic")).to_have_value("binary-search")
                expect(page.get_by_role("group", name="Study and problem levels")
                       .get_by_role("button", name=re.compile("^Advanced"))).to_have_attribute("aria-pressed", "true")
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                context.close()
                print(f"PASS {study_arm} study consent, keyboard, completion, withdrawal and reduced motion")
            study_arm = None
            context = browser.new_context(viewport={"width": 390, "height": 844},
                                          reduced_motion="reduce", service_workers="block")
            def transfer_route(route):
                if urlparse(route.request.url).path == "/solution-runner.worker.js":
                    # Exercise the real sandbox transport with a deterministic runtime fixture.
                    route.fulfill(content_type="text/javascript", body="""self.onmessage = event => {
                      postMessage({type: 'ready'});
                      for (const test of event.data.cases) postMessage({type: 'case', result: {
                        ...test, actual: test.expected, stderr: '', exitCode: 0, durationMs: 1
                      }});
                      postMessage({type: 'complete'});
                    };""")
                else:
                    route_request(route)
            context.route("**/*", transfer_route)
            page = context.new_page()
            page.goto(origin + "/practice?topic=implementation&level=foundation", wait_until="networkidle")
            schedule = page.get_by_role("button", name="Schedule transfer in 24 hours")
            expect(schedule).to_be_visible(timeout=30000)
            schedule.focus()
            page.keyboard.press("Enter")
            expect(page.get_by_text("Transfer task due", exact=False)).to_be_visible()
            expect(page.get_by_role("heading", name="Delayed transfer practice")).to_be_focused()
            page.get_by_label("Choose a topic").select_option("binary-search")
            levels = page.get_by_role("group", name="Study and problem levels")
            advanced = levels.get_by_role("button", name=re.compile("^Advanced"))
            advanced.click()
            page.evaluate("""() => {
              const key = 'cf-tracker-transfer-v1:' + encodeURIComponent('cf-tracker-learning-v1:guest:') + ':implementation';
              const value = JSON.parse(localStorage.getItem(key));
              value.scheduledAt = Date.now() - 86400000 - 1000;
              value.dueAt = value.scheduledAt + 86400000;
              localStorage.setItem(key, JSON.stringify(value));
              dispatchEvent(new StorageEvent('storage', { key }));
            }""")
            queue = page.get_by_role("region", name="Transfer practice")
            entry = queue.get_by_text("Implementation transfer · Ready")
            expect(entry).to_be_visible()
            entry.focus()
            page.keyboard.press("Enter")
            queue.get_by_role("button", name="Start transfer task").focus()
            page.keyboard.press("Enter")
            expect(queue.get_by_text("Inventory ledger")).to_be_visible()
            expect(queue.get_by_role("heading", name="Delayed transfer practice")).to_be_focused()
            queue.get_by_role("button", name="Show hint 1").click()
            expect(queue.get_by_text("Identify the two pieces of state", exact=False)).to_be_visible()
            expect(page.get_by_label("Choose a topic")).to_have_value("binary-search")
            expect(advanced).to_have_attribute("aria-pressed", "true")
            page.reload(wait_until="networkidle")
            queue.get_by_text("Implementation transfer · Ready").click()
            expect(queue.get_by_text("Identify the two pieces of state", exact=False)).to_be_visible()
            queue.get_by_role("textbox", name="Transfer code").fill("fixture code")
            queue.get_by_role("button", name="Check transfer").click()
            expect(queue.get_by_text("All local checks passed", exact=False)).to_be_visible(timeout=30000)
            queue.get_by_role("textbox", name="Explain your approach").fill("Track inventory and rejected withdrawals.")
            queue.get_by_role("button", name="Record transfer result").click()
            expect(queue.get_by_text("Implementation transfer · Completed")).to_be_visible()
            queue.get_by_role("button", name="Delete transfer record").click()
            queue.get_by_role("button", name="Confirm delete record").click()
            expect(queue).to_have_count(0)
            for topic, label, title in [
                ("prefix-sums", "Prefix sums", "Daily balance queries"),
                ("binary-search", "Binary search", "Factory completion time"),
                ("graphs", "Graphs", "Relay reachability"),
                ("two-pointers", "Two pointers", "Longest affordable stretch"),
                ("shortest-paths", "Shortest paths", "Cheapest delivery"),
                ("dp", "Dynamic programming", "Fewest tokens"),
            ]:
                page.get_by_label("Choose a topic").select_option(topic)
                levels.get_by_role("button", name=re.compile("^Foundation")).click()
                page.get_by_role("button", name="Schedule transfer in 24 hours").click()
                page.get_by_label("Choose a topic").select_option("sorting")
                advanced.click()
                page.evaluate("""topic => {
                  const key = 'cf-tracker-transfer-v1:' + encodeURIComponent('cf-tracker-learning-v1:guest:') + ':' + topic;
                  const value = JSON.parse(localStorage.getItem(key));
                  value.scheduledAt = Date.now() - 86400000 - 1000;
                  value.dueAt = value.scheduledAt + 86400000;
                  localStorage.setItem(key, JSON.stringify(value));
                  dispatchEvent(new StorageEvent('storage', { key }));
                }""", topic)
                queue.get_by_text(label + " transfer · Ready").click()
                queue.get_by_role("button", name="Start transfer task").click()
                expect(queue.get_by_text(title)).to_be_visible()
                expect(page.get_by_label("Choose a topic")).to_have_value("sorting")
                expect(advanced).to_have_attribute("aria-pressed", "true")
                queue.get_by_role("button", name="Delete transfer record").click()
                queue.get_by_role("button", name="Confirm delete record").click()
                expect(queue).to_have_count(0)
            print("PASS core and extended transfer topics preserve the selected target")
            context.close()
            print("PASS delayed transfer scheduling, keyboard return, target preservation and deletion")
            context = browser.new_context(viewport={"width": 390, "height": 844},
                                          reduced_motion="reduce", service_workers="block")
            context.route("**/*", route_request)
            context.add_init_script("""(() => {
              const key = 'cf-tracker-learning-v1:guest:';
              if (!localStorage.getItem(key)) {
                const ratings = [800,800,800,800,800,800,800,800,1000,1000,1200,1200,1200,1500,1500];
                localStorage.setItem(key, JSON.stringify({ selectedTopic: 'implementation', read: [], skipped: [],
                  practiced: ratings.map((rating, i) => ({topicId: 'implementation', contestId: 3000+i,
                    index: 'A', name: 'Fixture '+i, rating, ...(i === 0 ? {recordedAt: 1700000000000} : {})})) }));
              }
              const goalKey = 'cf-tracker-training-v1:guest::goals-v1';
              if (!localStorage.getItem(goalKey)) localStorage.setItem(goalKey, JSON.stringify({
                goal: {kind: 'topic', rating: null, topicId: 'implementation', weeklyMinutes: 60, updatedAt: 1700000000000},
                diagnostic: null
              }));
            })();""")
            page = context.new_page()
            page.goto(origin + "/practice", wait_until="networkidle")
            expect(page.get_by_text("15 distinct problems recorded · 0 accepted on Codeforces · 15 self reported only")).to_be_visible()
            expect(page.get_by_text("Some older self-reports have no date.", exact=False)).to_be_visible()
            page.get_by_role("group", name="Study and problem levels").get_by_role("button", name=re.compile("^Foundation")).click()
            page.get_by_text("Adjust problem difficulty").click()
            target = page.get_by_label("Preferred problem rating")
            target.select_option("900")
            open_tools(page)
            review = page.get_by_role("button", name="Review Implementation practice")
            expect(review).to_be_visible()
            review.focus()
            page.keyboard.press("Enter")
            expect(page.get_by_role("heading", name="Implementation", exact=True)).to_be_focused()
            expect(target).to_have_value("1500")
            expect(page.get_by_text("Your saved preference is 900.", exact=False)).to_be_visible()
            page.reload(wait_until="networkidle")
            page.get_by_text("Adjust problem difficulty").click()
            expect(page.get_by_text("Your saved preference is 900.", exact=False)).to_be_visible()
            page.get_by_role("group", name="Study and problem levels").get_by_role("button", name=re.compile("^Foundation")).click()
            expect(target).to_have_value("900")
            context.close()
            print("PASS self-report evidence, optional goal review and saved target preservation")
            review_lazy_sections(browser, origin, route_request)
            review_secondary_sections(browser, origin, route_request)
            browser.close()
        assert not writes, writes
        print("PASS no API writes")
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
