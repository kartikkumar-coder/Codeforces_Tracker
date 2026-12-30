"""Exercise a voluntary study challenge with two isolated browser sessions and a fake API."""
from __future__ import annotations

import argparse
import os
from copy import deepcopy
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        target = Path(self.translate_path(self.path))
        if not target.is_file() and not (target.is_dir() and (target / "index.html").is_file()):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


class PeerFixture:
    def __init__(self, origin: str):
        self.origin = origin
        self.challenge: dict | None = None
        self.mutations: list[tuple[str, str]] = []

    def route(self, actor: str, route) -> None:
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(self.origin + "/"):
            route.abort()
            return
        if not path.startswith("/api/"):
            route.continue_()
            return
        other = "Bob" if actor == "Alice" else "Alice"
        account = actor.lower()
        if path == "/api/auth/me":
            route.fulfill(json={"user": {"id": account, "email": account + "@example.test", "is_admin": False,
                "created_at": "2026-01-01T00:00:00Z", "last_login_at": None}})
        elif path == "/api/auth/friends":
            route.fulfill(json={"success": True, "data": {"owner_handle": actor, "count": 1, "limit": 50,
                "friends": [{"handle": other, "status": "active"}]}})
        elif path.startswith("/api/user/") and path.count("/") == 3:
            route.fulfill(json={"success": True, "data": {"handle": actor, "rating": 1200, "max_rating": 1200,
                "contribution": 0, "last_online_time_seconds": 1790000000, "registration_time_seconds": 1500000000,
                "friend_of_count": 0, "avatar": ""}})
        elif path.startswith("/api/peer-study/"):
            assert request.headers.get("x-peer-account") == account
            method = request.method
            data = request.post_data_json if method in ("POST", "PUT") else None
            if method != "GET" and path != "/api/peer-study/preview":
                self.mutations.append((actor, method))
            if path == "/api/peer-study/challenges" and method == "GET":
                rows = []
                if self.challenge and (actor == "Alice" or self.challenge["active"]):
                    c = self.challenge
                    rows = [{"id": "challenge", "topicId": c["topic"], "role": "owner" if actor == "Alice" else "peer",
                        "status": "active" if c["active"] else "pending", "otherHandle": other,
                        "ownGoal": c[actor], "otherGoal": c.get(other) if c["active"] else None,
                        "expiresAt": None}]
                route.fulfill(json={"challenges": deepcopy(rows)})
            elif path == "/api/peer-study/challenges" and method == "POST":
                assert actor == "Alice" and data["friendHandle"] == "Bob"
                self.challenge = {"topic": data["topicId"], "Alice": data["goal"], "active": False}
                route.fulfill(json={"id": "challenge", "token": "fixture-code"})
            elif path == "/api/peer-study/preview":
                assert actor == "Bob" and data["token"] == "fixture-code" and self.challenge
                route.fulfill(json={"topicId": self.challenge["topic"], "goal": self.challenge["Alice"]})
            elif path == "/api/peer-study/accept":
                assert actor == "Bob" and data["friendHandle"] == "Alice" and self.challenge
                self.challenge.update({"Bob": data["goal"], "active": True})
                route.fulfill(json={})
            elif path.endswith("/goal") and method == "PUT":
                assert self.challenge
                self.challenge[actor] = data
                route.fulfill(json={})
            elif path.endswith("/challenge") and method == "DELETE":
                self.challenge = None
                route.fulfill(json={})
            else:
                raise AssertionError((method, path))
        elif request.method == "GET":
            route.fulfill(json={"success": True, "data": []})
        else:
            route.abort()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=args.chrome)
            for width in (1280, 390):
                fixture = PeerFixture(origin)
                contexts, pages, errors = [], [], []
                for actor, target in (("Alice", 1700), ("Bob", 1300)):
                    context = browser.new_context(viewport={"width": width, "height": 900},
                        reduced_motion="reduce", service_workers="block")
                    context.add_init_script("localStorage.setItem('cf-last-handle', " + repr(actor) + ");" +
                        "localStorage.setItem('cf-tracker-practice-targets-v1', JSON.stringify([[" +
                        repr(f"scope:{actor.lower()}:{actor.lower()}") + f", {target}]]));")
                    def handler_for(name):
                        return lambda route: fixture.route(name, route)
                    context.route("**/*", handler_for(actor))
                    page = context.new_page()
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.goto(origin + "/friends", wait_until="networkidle")
                    expect(page.get_by_role("heading", name="Peer study")).to_be_visible()
                    contexts.append(context)
                    pages.append(page)
                alice, bob = pages
                alice.get_by_label("Saved friend").select_option("Bob")
                alice.get_by_label("Study topic").select_option("graphs")
                alice.get_by_role("button", name="Share goal and create invitation").click()
                expect(alice.get_by_label("Single-use invitation code")).to_have_value("fixture-code")
                bob.get_by_label("Invitation code").fill("fixture-code")
                bob.get_by_role("button", name="Preview invitation").click()
                expect(bob.get_by_text("Graph traversal · Inviter shared", exact=False)).to_be_visible()
                bob.get_by_label("Saved friend").last.select_option("Alice")
                bob.get_by_role("button", name="Share goal and join").click()
                expect(bob.get_by_role("link", name="Open Graph traversal in Practice")).to_be_visible()
                bob.get_by_label("Completed").last.fill("2")
                bob.get_by_role("button", name="Save shared goal").click()
                expect(bob.get_by_text("Shared goal updated.")).to_be_visible()
                alice.get_by_role("button", name="Refresh challenges").click()
                expect(alice.get_by_text("Friend shared 2 of 3 problems completed.")).to_be_visible()
                for page, target in ((alice, 1700), (bob, 1300)):
                    link = page.get_by_role("link", name="Open Graph traversal in Practice")
                    link.focus()
                    page.keyboard.press("Enter")
                    expect(page.get_by_label("Choose a topic")).to_have_value("graphs")
                    expect(page.get_by_text(f"Selected difficulty {target:,}", exact=False).first).to_be_visible()
                    assert page.evaluate("JSON.parse(localStorage.getItem('cf-tracker-practice-targets-v1'))[0][1]") == target
                    page.go_back()
                    expect(page.get_by_role("heading", name="Peer study")).to_be_visible()
                bob.get_by_role("button", name="Revoke challenge").click()
                bob.get_by_role("button", name="Confirm revoke").click()
                expect(bob.get_by_text("No study challenges yet.")).to_be_visible()
                alice.get_by_role("button", name="Refresh challenges").click()
                expect(alice.get_by_text("No study challenges yet.")).to_be_visible()
                assert fixture.mutations == [("Alice", "POST"), ("Bob", "POST"), ("Bob", "PUT"), ("Bob", "DELETE")]
                assert not errors, errors
                for context in contexts:
                    context.close()
                print(f"PASS {width}px: two consenting fixtures, shared goals, Practice targets, return and revoke")
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
