"""Exercise support conversations and accessibility against a local build and mock API."""
from __future__ import annotations

import argparse
import os
import re
from copy import deepcopy
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import Error as PlaywrightError, expect, sync_playwright

CONVERSATION = "11111111-1111-4111-8111-111111111111"


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        target = Path(self.translate_path(self.path))
        if not target.is_file() and not (target.is_dir() and (target / "index.html").is_file()):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


class Fixture:
    def __init__(self, origin: str) -> None:
        self.origin = origin
        self.thread: dict | None = None
        self.create_requests: list[dict] = []
        self.user_replies: list[dict] = []
        self.fail_first_list = True
        self.fail_first_workflow = True
        self.lose_create_response = True
        self.sessions: dict[str, str | None] = {"member": "member", "admin": "admin"}
        self.hold_next_detail = False
        self.held_detail = None

    def route(self, browser_session: str, route) -> None:
        request = route.request
        path = urlparse(request.url).path
        account = self.sessions[browser_session]
        if not request.url.startswith(self.origin + "/"):
            route.abort()
            return
        if not path.startswith("/api/"):
            route.continue_()
            return
        if path == "/api/auth/logout" and request.method == "POST":
            self.sessions[browser_session] = None
            route.fulfill(json={"success": True})
            return
        if path == "/api/auth/login" and request.method == "POST":
            assert request.post_data_json["email"] == "admin@example.test"
            account = "admin"
            self.sessions[browser_session] = account
            route.fulfill(json={"user": {"id": account, "email": f"{account}@example.test",
                                         "is_admin": True, "created_at": "2026-01-01T00:00:00Z",
                                         "last_login_at": None}})
            return
        if path == "/api/auth/me":
            if account is None:
                route.fulfill(status=401, json={"detail": "Authentication required"})
                return
            route.fulfill(json={"user": {"id": account, "email": f"{account}@example.test",
                                         "is_admin": account == "admin", "created_at": "2026-01-01T00:00:00Z",
                                         "last_login_at": None}})
            return
        if path == "/api/support":
            route.fulfill(json={"email": None})
            return
        if path == "/api/support/admin/workflow-status":
            assert request.method == "GET" and account == "admin"
            assert request.headers.get("x-support-account") == account
            if self.fail_first_workflow:
                self.fail_first_workflow = False
                route.fulfill(status=503, json={"detail": "Fixture unavailable"})
            else:
                route.fulfill(json={"workflows": [{"workflow": "operational", "outcome": "overdue",
                    "scheduledAt": 1800000000, "maxAgeSeconds": 10800}], "incidents": [
                    {"workflow": "operational", "initialOutcome": "overdue", "startedAt": 1800010000, "recoveredAt": None},
                    {"workflow": "availability", "initialOutcome": "overdue", "startedAt": 1799900000, "recoveredAt": 1799901000}]})
            return
        if not path.startswith(("/api/support/conversations", "/api/support/admin/conversations")):
            if request.method == "GET":
                route.fulfill(json={"success": True, "data": []})
            else:
                route.abort()
            return
        assert request.headers.get("x-support-account") == account
        admin = path.startswith("/api/support/admin/")
        assert not admin or account == "admin"
        base = "/api/support/admin/conversations" if admin else "/api/support/conversations"
        if request.method == "GET" and path == base:
            if account == "member" and self.fail_first_list:
                self.fail_first_list = False
                route.fulfill(status=503, json={"detail": "Fixture unavailable"})
                return
            items = [] if self.thread is None or (account == "admin" and not admin) else [self.summary(admin)]
            if admin and parse_qs(urlparse(request.url).query).get("needs_reply") == ["true"]:
                items = [item for item in items if item["needsReply"]]
            route.fulfill(json={"conversations": items})
            return
        if request.method == "POST" and path == base and not admin:
            payload = request.post_data_json
            self.create_requests.append(payload)
            if self.thread is None:
                self.thread = {"id": CONVERSATION, "category": payload["category"], "subject": payload["subject"],
                               "status": "open", "revision": 1, "updatedAt": 1_800_000_000,
                               "messages": [{"id": "message-1", "author": "user", "message": payload["message"],
                                             "createdAt": 1_800_000_000}]}
            else:
                assert payload == self.create_requests[0]
            if self.lose_create_response:
                self.lose_create_response = False
                route.abort("failed")  # Commit succeeded but the response was lost.
            else:
                route.fulfill(json=deepcopy(self.thread))
            return
        assert self.thread is not None and path.startswith(base + "/" + CONVERSATION)
        if request.method == "GET" and path == base + "/" + CONVERSATION:
            if self.hold_next_detail and browser_session == "member":
                self.hold_next_detail = False
                self.held_detail = route
                return
            route.fulfill(json=self.detail(admin))
            return
        assert request.method == "POST"
        payload = request.post_data_json
        if path.endswith("/messages") and not admin:
            self.user_replies.append(payload)
        if payload["revision"] != self.thread["revision"]:
            route.fulfill(status=409, json={"detail": "Conversation changed."})
            return
        if path.endswith("/messages"):
            self.thread["messages"].append({"id": f"message-{len(self.thread['messages']) + 1}",
                "author": "support" if admin else "user", "message": payload["message"],
                "createdAt": 1_800_000_000})
        else:
            assert path.endswith("/close")
            self.thread["status"] = "closed"
        self.thread["revision"] += 1
        route.fulfill(json=self.detail(admin))

    def summary(self, admin: bool) -> dict:
        assert self.thread is not None
        result = {key: value for key, value in self.thread.items() if key != "messages"}
        if admin:
            result["accountId"] = "member"
            result["needsReply"] = self.thread["status"] == "open" and self.thread["messages"][-1]["author"] == "user"
        return result

    def detail(self, admin: bool) -> dict:
        assert self.thread is not None
        return {**self.summary(admin), "messages": deepcopy(self.thread["messages"])}


def scan_accessibility(page, label: str, axe: Path, failures: list[str]) -> None:
    """Report all WCAG violations and fail the run for serious or critical ones."""
    if not page.evaluate("typeof window.axe !== 'undefined'"):
        page.add_script_tag(path=str(axe))
    result = page.evaluate("""async () => await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
    })""")
    for violation in result["violations"]:
        targets = [str(node["target"]) for node in violation["nodes"]]
        print(f"{label}: {violation['impact']} {violation['id']} {targets}")
        if violation["impact"] in ("critical", "serious"):
            failures.append(f"{label}: {violation['id']}")
    print(f"CHECK {label}: {len(result['violations'])} rules with violations")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), label


def main() -> None:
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
        parser.error("Install the project dependencies or supply --axe.")
    failures: list[str] = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as playwright:
            chrome = args.chrome
            if not chrome and os.name == "nt":
                candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
                chrome = str(candidate) if candidate.exists() else None
            browser = playwright.chromium.launch(headless=True, executable_path=chrome)
            for width, height in ((1280, 900), (390, 844)):
                fixture = Fixture(origin)
                contexts = []
                pages = []
                errors: list[str] = []
                for account in ("member", "admin"):
                    context = browser.new_context(viewport={"width": width, "height": height},
                        reduced_motion="reduce", service_workers="block")
                    def handler_for(actor):
                        def handle(route):
                            fixture.route(actor, route)
                        return handle

                    context.route("**/*", handler_for(account))
                    page = context.new_page()
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.goto(origin + "/support", wait_until="networkidle")
                    expect(page.get_by_role("heading", name="Support conversations")).to_be_visible()
                    contexts.append(context)
                    pages.append(page)
                member, admin = pages
                expect(member.get_by_role("button", name="Retry conversations")).to_be_visible()
                retry_list = member.get_by_role("button", name="Retry conversations")
                retry_list.focus()
                member.keyboard.press("Enter")
                new = member.get_by_role("button", name="New conversation")
                expect(new).to_be_visible()
                new.focus()
                member.keyboard.press("Enter")
                expect(member.get_by_role("heading", name="New support conversation")).to_be_focused()
                scan_accessibility(member, f"{width} new form", axe, failures)
                member.get_by_label("Category").select_option("practice")
                member.get_by_label("Subject").fill("Practice sync fixture")
                member.get_by_label("Message", exact=True).fill("My profile did not sync.")
                member.get_by_role("button", name="Send message").click()
                expect(member.get_by_role("button", name="Retry request")).to_be_visible()
                member.get_by_role("button", name="Retry request").click()
                expect(member.get_by_role("heading", name="Practice sync fixture")).to_be_focused()
                assert len(fixture.create_requests) == 2 and fixture.create_requests[0] == fixture.create_requests[1]
                member.get_by_label("Reply").fill("I retried sync.")
                member.get_by_role("button", name="Send reply").click()
                expect(member.get_by_label("Reply")).to_have_value("")
                expect(member.get_by_text("I retried sync.")).to_be_visible()
                scan_accessibility(member, f"{width} conversation thread", axe, failures)

                admin.get_by_role("button", name="Admin queue").click()
                expect(admin.get_by_role("alert").filter(has_text="Workflow status is unavailable")).to_be_visible()
                refresh_workflows = admin.get_by_role("button", name="Refresh workflow status")
                refresh_workflows.focus()
                admin.keyboard.press("Enter")
                expect(admin.get_by_role("heading", name="Detected schedule incidents")).to_be_visible()
                expect(admin.get_by_role("listitem").filter(has_text="Operational monitoring · overdue · detected")).to_contain_text("ongoing")
                expect(admin.get_by_role("listitem").filter(has_text="Public availability · overdue · detected")).to_contain_text("recovered")
                expect(admin.get_by_role("button", name="Needs reply", exact=True)).to_have_attribute("aria-pressed", "true")
                expect(admin.get_by_role("button", name=re.compile("Practice sync fixture"))).to_be_visible()
                scan_accessibility(admin, f"{width} admin queue", axe, failures)
                admin.get_by_role("button", name=re.compile("Practice sync fixture")).click()
                expect(admin.get_by_text("My profile did not sync.")).to_be_visible()
                scan_accessibility(admin, f"{width} admin thread", axe, failures)
                admin.get_by_label("Reply").fill("Please check sync settings.")
                admin.get_by_role("button", name="Send reply").click()
                expect(admin.get_by_label("Reply")).to_have_value("")
                expect(admin.get_by_text("Please check sync settings.")).to_be_visible()
                expect(admin.get_by_text("No conversations need a reply.")).to_be_visible()
                admin.get_by_role("button", name="All conversations").click()
                expect(admin.get_by_role("button", name=re.compile("Practice sync fixture"))).to_be_visible()

                # The member still has the earlier revision. Conflict refresh preserves the draft.
                member.get_by_label("Reply").fill("Settings look correct.")
                member.get_by_role("button", name="Send reply").click()
                expect(member.get_by_text("This conversation changed.", exact=False)).to_be_visible()
                expect(member.get_by_text("Please check sync settings.")).to_be_visible()
                expect(member.get_by_label("Reply")).to_have_value("Settings look correct.")
                member.get_by_role("button", name="Send reply").click()
                expect(member.get_by_label("Reply")).to_have_value("")
                expect(member.get_by_text("Settings look correct.")).to_be_visible()
                revisions = [payload["revision"] for payload in fixture.user_replies]
                assert revisions == [1, 2, 3], f"Unexpected user reply revisions: {revisions}"
                member.get_by_role("button", name="Close conversation").click()
                member.get_by_role("button", name="Confirm close").click()
                expect(member.get_by_text("Conversation closed.")).to_be_visible()
                expect(member.get_by_label("Reply")).to_have_count(0)

                # Hold a private read while signing out and into a different account.
                fixture.hold_next_detail = True
                member.get_by_role("button", name=re.compile("Practice sync fixture")).click()
                expect(member.get_by_text("Loading conversation…")).to_be_visible()
                member.wait_for_timeout(100)  # Let the request reach the route handler.
                assert fixture.held_detail is not None
                old_detail = deepcopy(fixture.thread)
                member.get_by_role("button", name="Account menu for member@example.test").click()
                member.get_by_role("menuitem", name="Sign out").click()
                sign_in = member.get_by_role("button", name="Sign in to your account")
                expect(sign_in).to_be_visible()
                sign_in.click()
                member.locator("#account-email").fill("admin@example.test")
                member.locator("#account-password").fill("fixture-password")
                member.get_by_role("button", name="Sign in", exact=True).click()
                expect(member.get_by_role("button", name="Account menu for admin@example.test")).to_be_visible()
                member.get_by_role("link", name="Help and support").click()
                expect(member.get_by_role("heading", name="Support conversations")).to_be_visible()
                try:
                    fixture.held_detail.fulfill(json=old_detail)
                except PlaywrightError:
                    # The old request may already have been cancelled on unmount.
                    pass
                member.wait_for_load_state("networkidle")
                expect(member.get_by_text("My profile did not sync.")).to_have_count(0)
                expect(member.get_by_role("heading", name="Practice sync fixture")).to_have_count(0)
                for page in pages:
                    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                    assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == "auto"
                assert not errors, errors
                print(f"PASS {width}x{height}: keyboard, list retry, uncertain create replay, admin reply, "
                      "revision conflict, close, account switch, delayed read, reduced motion")
                for context in contexts:
                    context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
    if failures:
        raise SystemExit("Serious or critical violations: " + ", ".join(failures))


if __name__ == "__main__":
    main()
