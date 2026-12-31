"""Compare native and local Python Worker behavior against isolated D1.

Requires Node, the repository's Wrangler installation, and Python test dependencies.
The Worker, database, upstream and test accounts are created only for this run.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
from pathlib import Path
import re
import site
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import tomllib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]


class UpstreamFixture(BaseHTTPRequestHandler):
    """Serve the same deterministic profile data as the native parity adapter."""

    def do_GET(self) -> None:
        url = urlsplit(self.path)
        handles = parse_qs(url.query).get("handles", [""])[0].split(";")
        names = {"petr": "Petr", "tourist": "Tourist"}
        users = [
            {"handle": names.get(handle.lower(), handle), "rating": 3800, "maxRating": 3800,
             "rank": "legendary grandmaster", "maxRank": "legendary grandmaster"}
            for handle in handles if handle
        ] if url.path == "/api/user.info" else []
        result = users
        if url.path == "/api/problemset.problems":
            result = {"problems": [
                {"contestId": 1801, "index": "A", "name": "First", "type": "PROGRAMMING",
                 "rating": 800, "tags": ["graphs"]},
                {"contestId": 1802, "index": "B", "name": "Second", "type": "PROGRAMMING",
                 "rating": 1000, "tags": ["graphs"]},
            ] + [
                {"contestId": 2000 + i, "index": "A", "name": f"Dense {i}",
                 "type": "PROGRAMMING", "rating": 800, "tags": ["dense-fixture"]}
                for i in range(3201)
            ], "problemStatistics": []}
        body = json.dumps({"status": "OK", "result": result}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        """Avoid recording request paths or test data."""


def local_config(source: str, upstream_port: int, database_id: str, experiment_now: int | None = None) -> str:
    """Replace deployment-specific settings and reject unexpected configuration."""
    parsed = tomllib.loads(source)
    allowed = {"name", "main", "compatibility_date", "compatibility_flags", "base_dir",
               "build", "assets", "triggers", "vars", "rules", "d1_databases",
               "durable_objects", "migrations", "observability"}
    if set(parsed) - allowed or len(parsed.get("d1_databases", [])) != 1:
        raise ValueError("Worker configuration changed. Review local isolation first.")
    if parsed.get("observability") != {"redact_query_string": True, "logs": {
        "enabled": True, "head_sampling_rate": 1, "invocation_logs": False, "persist": True,
    }}:
        raise ValueError("Unexpected Worker observability configuration.")
    if set(parsed["d1_databases"][0]) != {
        "binding", "database_name", "database_id", "migrations_dir", "migrations_table",
    }:
        raise ValueError("Unexpected D1 configuration. Review local isolation first.")
    if parsed.get("durable_objects") != {"bindings": [{"name": "PACER", "class_name": "GlobalPacer"}]}:
        raise ValueError("Unexpected Durable Object configuration.")
    if parsed.get("build") != {"command": "node scripts/build-worker.mjs --stage"}:
        raise ValueError("Unexpected Worker build command.")
    if parsed.get("main") != "worker.py" or parsed.get("base_dir") != ".worker-source":
        raise ValueError("Unexpected Worker entrypoint.")
    source, names = re.subn(r'^name = "[^"]+"', 'name = "cf-tracker-local-review"', source, count=1, flags=re.M)
    source, ids = re.subn(r'^database_id = "[^"]+"', f'database_id = "{database_id}"', source, count=1, flags=re.M)
    experiment_vars = (f'PRACTICE_EXPERIMENT_ENABLED = "true"\n'
                       f'PRACTICE_EXPERIMENT_START = "{experiment_now - 60}"\n'
                       f'PRACTICE_EXPERIMENT_END = "{experiment_now + 7200}"\n'
                       if experiment_now is not None else "")
    source, vars_blocks = re.subn(
        r"\[triggers\][\s\S]*?(?=\[\[rules\]\])",
        f'[vars]\nCF_API_BASE = "http://127.0.0.1:{upstream_port}/api"\n'
        'CF_API_MIN_REQUEST_INTERVAL = "0.01"\n' + experiment_vars + '\n', source, count=1,
    )
    if (names, ids, vars_blocks) != (1, 1, 1):
        raise ValueError("Could not isolate the Worker configuration.")
    checked = tomllib.loads(source)
    if "triggers" in checked or checked["d1_databases"][0]["database_id"] != database_id:
        raise ValueError("Local configuration still contains deployment settings.")
    return source


def stage_sources(stage: Path, upstream_port: int, marker: str) -> None:
    """Copy source files only. Never copy local environment files or databases."""
    (stage / ".local-review-stage").write_text("local-review-v1", encoding="utf-8")
    listing = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "backend", "migrations"],
        cwd=ROOT,
    ).decode("utf-8").split("\0")
    files = [Path(name) for name in listing if name and (
        (name.startswith("backend/") and name.endswith(".py") and not name.startswith("backend/tests/"))
        or (name.startswith("migrations/") and name.endswith(".sql"))
    )]
    files += [Path(name) for name in (
        "main.py", "worker.py", "worker-crypto.js", "pylock.toml",
        "scripts/build-worker.mjs", "scripts/review-worker-local.py", "backend/tests/parity_harness.py",
    )]
    for relative in files:
        source = ROOT / relative
        if not source.exists() and relative.parts[0] in {"backend", "migrations"}:
            continue
        if source.is_symlink() or not source.resolve().is_relative_to(ROOT):
            raise ValueError(f"Refusing source outside the repository: {relative}")
        destination = stage / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
    config = local_config((ROOT / "wrangler.toml").read_text(encoding="utf-8"), upstream_port, str(uuid4()),
                          experiment_now=int(time.time()))
    (stage / "wrangler.toml").write_text(config, encoding="utf-8")
    config_path = stage / "backend/config.py"
    settings = config_path.read_text(encoding="utf-8")
    settings, count = re.subn(
        r'cf_api_base: str = "[^"]+"',
        f'cf_api_base: str = "http://127.0.0.1:{upstream_port}/api"', settings, count=1,
    )
    if count != 1:
        raise ValueError("Could not pin the upstream to the local fixture.")
    config_path.write_text(settings, encoding="utf-8")
    worker_path = stage / "worker.py"
    worker = worker_path.read_text(encoding="utf-8")
    anchor = "register_worker_environment(app)"
    if worker.count(anchor) != 1:
        raise ValueError("Could not add the local readiness marker.")
    worker = worker.replace(anchor, f'{anchor}\n\n@app.get("/api/__local_review/{marker}")\n'
                            f'async def local_review_marker():\n    return {{"marker": "{marker}"}}\n'
                            'app.router.routes.insert(0, app.router.routes.pop())\n'
                            f'@app.post("/api/__local_review_reset/{marker}")\n'
                            'async def local_review_reset():\n'
                            '    from backend.middleware import RateLimitMiddleware\n'
                            '    node = app.middleware_stack\n'
                            '    while node is not None:\n'
                            '        if isinstance(node, RateLimitMiddleware):\n'
                            '            node.requests.clear()\n'
                            '            return {"reset": True}\n'
                            '        node = getattr(node, "app", None)\n'
                            '    return {"reset": False}\n'
                            'app.router.routes.insert(0, app.router.routes.pop())\n'
                            f'@app.post("/api/__local_review_admin/{marker}/{{account_id}}")\n'
                            'async def local_review_admin(account_id: str):\n'
                            '    from backend.storage import D1Database\n'
                            '    result = await D1Database().execute(\n'
                            '        "UPDATE users SET is_admin=1 WHERE id=?", (account_id,))\n'
                            '    return {"updated": result.rowcount}\n'
                            'app.router.routes.insert(0, app.router.routes.pop())\n'
                            f'@app.get("/api/__local_review_stream/{marker}")\n'
                            'async def local_review_stream():\n'
                            '    from js import Response as JsResponse\n'
                            '    from backend.services.statement_stream import read_worker_statement, StatementResponseTooLarge\n'
                            '    text = await read_worker_statement(JsResponse.new("é"))\n'
                            '    try:\n'
                            '        await read_worker_statement(JsResponse.new("x" * 4000001))\n'
                            '    except StatementResponseTooLarge:\n'
                            '        return {"unicode": text == "é", "oversized": True}\n'
                            '    return {"unicode": text == "é", "oversized": False}\n'
                            'app.router.routes.insert(0, app.router.routes.pop())\n')
    worker_path.write_text(worker, encoding="utf-8")
    (stage / "dist").mkdir()
    (stage / "dist/index.html").write_text("<!doctype html><title>Local review</title>", encoding="utf-8")
    (stage / "dist/_redirects").write_text(
        "/solve/ / 200\n/solve/:contest/:index / 200\n/solve/:contest/:index/ / 200\n", encoding="utf-8",
    )
    (stage / "dist/404.html").write_text("<!doctype html><title>Not found</title>", encoding="utf-8")


def isolated_env(stage: Path) -> dict[str, str]:
    """Pass only system and download settings to local tooling."""
    allowed = {"PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP",
               "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "NODE_EXTRA_CA_CERTS",
               "SSL_CERT_FILE", "SSL_CERT_DIR", "LANG", "LC_ALL"}
    env = {key: value for key, value in os.environ.items() if key.upper() in allowed}
    home = stage / "home"
    home.mkdir()
    for key in ("HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"):
        env[key] = str(home)
    env.update({"CI": "true", "WRANGLER_SEND_METRICS": "false", "NO_COLOR": "1",
                "DB_PATH": str(stage / "native.db"), "CF_API_BASE": _fixture_url(stage)})
    return env


def _fixture_url(stage: Path) -> str:
    """Read the isolated upstream address from the generated configuration."""
    return str(tomllib.loads((stage / "wrangler.toml").read_text(encoding="utf-8"))["vars"]["CF_API_BASE"])


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def stop_process(process: subprocess.Popen[bytes]) -> None:
    """Stop only the process tree started by this script."""
    if process.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        os.killpg(process.pid, signal.SIGTERM)
    try:
        process.wait(timeout=15)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


def compare(port: int, marker: str) -> None:
    """Run the existing parity scenarios against a fixed loopback origin."""
    import httpx

    with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False, follow_redirects=False) as probe:
        response = probe.get(f"/api/__local_review/{marker}", timeout=30)
        if response.status_code != 200 or response.json().get("marker") != marker:
            raise RuntimeError("The endpoint is not the isolated review Worker.")
        stream = probe.get(f"/api/__local_review_stream/{marker}", timeout=30)
        assert stream.status_code == 200 and stream.json() == {"unicode": True, "oversized": True}, stream.status_code
        print("PASS local Worker JavaScript statement stream and size limit", flush=True)
        for path in ("/solve/1801/A", "/solve/1801/A1/?topic=sorting", "/solve/"):
            page = probe.get(path, timeout=30)
            assert page.status_code == 200 and "Local review" in page.text, (path, page.status_code)
        for path in ("/solve/nope/A", "/solve/0/A", "/solve/1801/a", "/solve/1801/A/extra",
                     "/solve/9007199254740992/A", "/solve/1801/A1234"):
            page = probe.get(path, timeout=30)
            assert page.status_code == 404, (path, page.status_code)
        print("PASS local Worker solver route status and asset forwarding", flush=True)
    sys.path.insert(0, str(Path.cwd()))
    sys.path.insert(0, str(Path.cwd() / "backend/tests"))
    logging.disable(logging.CRITICAL)
    from parity_harness import (NativeAdapter, WorkerAdapter, SCENARIOS, NON_DRIVABLE_ON_WORKER,
                                _to_parity_response, normalise)
    # A single local runtime can also exercise the isolate-local rate limiter.
    excluded = NON_DRIVABLE_ON_WORKER - {"rate_limiter_answers_429"}

    class LocalWorker(WorkerAdapter):
        def __init__(self) -> None:
            self._cookie = None
            self.index = 0
            self.client = httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=90,
                                       trust_env=False, follow_redirects=False)

        def reset_budget(self) -> None:
            self.index += 1
            self.client.headers["cf-connecting-ip"] = f"203.0.113.{self.index}"

        def call(self, method, path, *, payload=None, headers=None):
            if not path.startswith("/api/") or path.startswith("//"):
                raise ValueError("Only local API paths are permitted.")
            response = self.client.request(method, path, json=payload, headers=headers)
            return _to_parity_response(response.status_code, response.headers, response.content)

        def sign_out(self) -> None:
            response = self.call("POST", "/api/auth/logout", headers={"X-Requested-With": "XMLHttpRequest"})
            assert response.status == 200, response.status
            self.client.cookies.clear()

    with NativeAdapter() as native:
        expected = {}
        for scenario in SCENARIOS:
            native.reset_budget()
            if scenario.id not in excluded:
                expected[scenario.id] = normalise(scenario.run(native))
    worker = LocalWorker()
    try:
        # Local workerd can overwrite the test address. Exhaust its shared budget last.
        ordered = sorted(SCENARIOS, key=lambda scenario: scenario.id == "rate_limiter_answers_429")
        for scenario in ordered:
            if scenario.id == "rate_limiter_answers_429":
                check_public_controls(worker)
                reset = worker.client.post(f"/api/__local_review_reset/{marker}")
                assert reset.status_code == 200 and reset.json()["reset"] is True
                check_support_controls(worker, marker)
            if scenario.id not in expected:
                continue
            actual = normalise(scenario.run(worker))
            assert actual == expected[scenario.id], f"Parity mismatch: {scenario.id}"
            print(f"PASS {scenario.id}", flush=True)
    finally:
        worker.client.close()
    print(f"{len(expected)} local Worker parity scenarios passed.")


def check_public_controls(worker) -> None:
    """Exercise consent, withdrawal, feedback and disabled billing on local D1."""
    def expect(path: str, payload: dict, status: int) -> None:
        response = worker.call("POST", path, payload=payload)
        assert response.status == status, f"{path}: expected {status}, got {response.status}"

    catalog = "/api/general/practice/catalog"
    first = worker.client.get(catalog, params={"tags": "graphs", "limit": 1})
    assert first.status_code == 200, first.status_code
    data = first.json()["data"]
    assert data["total"] == 2 and data["problems"][0]["contestId"] == 1801
    second = worker.client.get(catalog, params={"tags": "graphs", "limit": 1, "cursor": data["nextCursor"]})
    assert second.status_code == 200 and second.headers.get("X-CF-Cache") == "HIT"
    assert second.json()["data"]["problems"][0]["contestId"] == 1802
    assert second.json()["data"]["nextCursor"] is None
    invalid = worker.client.get(catalog, params={"tags": "trees", "cursor": data["nextCursor"]})
    assert invalid.status_code == 422
    print("PASS local Worker D1 catalog index and cursor", flush=True)

    dense = worker.client.get(catalog, params={"tags": "dense-fixture", "limit": 3000})
    assert dense.status_code == 200, dense.status_code
    dense_data = dense.json()["data"]
    assert dense_data["total"] == 3201 and len(dense_data["problems"]) == 3000
    small = worker.client.get(catalog, params={
        "tags": "dense-fixture", "limit": 25, "cursor": dense_data["nextCursor"],
    })
    assert small.status_code == 200 and small.headers.get("X-CF-Cache") == "HIT"
    assert len(small.json()["data"]["problems"]) == 25
    assert small.json()["data"]["problems"][0]["contestId"] == 5000
    remainder = worker.client.get(catalog, params={
        "tags": "dense-fixture", "limit": 5000, "cursor": dense_data["nextCursor"],
    })
    assert remainder.status_code == 200 and remainder.headers.get("X-CF-Cache") == "HIT"
    rest = remainder.json()["data"]
    assert len(rest["problems"]) == 201 and rest["nextCursor"] is None
    assert rest["problems"][0]["contestId"] == 5000 and rest["problems"][-1]["contestId"] == 5200
    print("PASS local Worker D1 dense catalog pages", flush=True)

    token = f"v2{int(time.time()):08x}" + "a" * 56
    measurement = {"session": token, "event": "started", "consent": True}
    path = "/api/general/first-session"
    expect(path, measurement, 204)
    expect(path, {**measurement, "event": "completed"}, 204)
    expect(path, {**measurement, "event": "revoked"}, 204)
    expect(path, measurement, 409)
    expect(path, {**measurement, "consent": False}, 422)
    experiment_path = "/api/general/practice-experiment"
    availability = worker.call("GET", experiment_path)
    assert availability.status == 200 and availability.body == {"available": True, "processing": True}
    assignment = {"token": token, "action": "assign", "consent": True}
    first = worker.call("POST", experiment_path, payload=assignment)
    second = worker.call("POST", experiment_path, payload=assignment)
    assert first.status == second.status == 200 and first.body == second.body
    assert first.body.get("arm") in ("control", "variant")
    expect(experiment_path, {**assignment, "action": "completed"}, 204)
    expect(experiment_path, {**assignment, "action": "confusing"}, 204)
    expect(experiment_path, {**assignment, "action": "revoke"}, 204)
    expect(experiment_path, assignment, 409)
    v2 = {"token": f"v2{int(time.time()):08x}" + "b" * 56, "action": "assign", "consent": True, "protocol": 2}
    response = worker.call("POST", experiment_path, payload=v2)
    assert response.status == 200 and response.body.get("arm") in ("control", "variant")
    expect(experiment_path, {**v2, "action": "completed"}, 409)
    for action in ("exposed", "started", "completed", "confusing", "revoke"):
        expect(experiment_path, {**v2, "action": action}, 204)
    expect(experiment_path, {**v2, "action": "started"}, 409)
    feedback = {"area": "practice", "category": "confusing", "message": "Local fixture", "consent": True}
    feedback_headers = {"X-Feedback-Submission": "ab" * 32}
    for _ in range(2):
        response = worker.call("POST", "/api/general/feedback", payload=feedback, headers=feedback_headers)
        assert response.status == 201
    conflict = worker.call("POST", "/api/general/feedback", payload={**feedback, "message": "Changed fixture"},
                           headers=feedback_headers)
    assert conflict.status == 409
    expect("/api/general/feedback", {**feedback, "consent": False}, 422)
    offer = worker.call("GET", "/api/billing/offer")
    assert offer.status == 200 and offer.body.get("available") is False
    print("PASS local consent, experiment assignment and withdrawal, feedback and disabled billing", flush=True)


def check_support_controls(worker, marker: str) -> None:
    """Exercise support on the isolated Worker and its local D1 database only."""
    import httpx

    origin = str(worker.client.base_url).rstrip("/")
    assert urlsplit(origin).hostname == "127.0.0.1"
    with httpx.Client(base_url=origin, trust_env=False, timeout=90) as member, \
            httpx.Client(base_url=origin, trust_env=False, timeout=90) as admin:
        def register(client: httpx.Client) -> str:
            response = client.post("/api/auth/register", json={
                "email": f"support-{uuid4().hex}@example.com", "password": "correct-horse-battery",
            })
            assert response.status_code == 200, response.status_code
            return str(response.json()["user"]["id"])

        owner_id, admin_id = register(member), register(admin)
        # The promotion endpoint exists only in the temporary loopback Worker.
        promoted = admin.post(f"/api/__local_review_admin/{marker}/{admin_id}")
        assert promoted.status_code == 200 and promoted.json()["updated"] == 1
        owner_headers = {"Origin": origin, "X-Support-Account": owner_id}
        admin_headers = {"Origin": origin, "X-Support-Account": admin_id}
        path = "/api/support/conversations"
        admin_path = "/api/support/admin/conversations"
        body = {"requestId": str(uuid4()), "category": "practice", "subject": "Local fixture", "message": "Help"}
        assert member.post(path, json=body, headers={**owner_headers, "Origin": "https://invalid.example"}).status_code == 403
        created = member.post(path, json=body, headers=owner_headers)
        assert created.status_code == 200, created.status_code
        conversation = created.json()["id"]
        assert member.post(path, json=body, headers=owner_headers).json()["id"] == conversation
        assert member.get(admin_path, headers=owner_headers).status_code in (403, 404)
        assert admin.get(path + "/" + conversation, headers=admin_headers).status_code == 404
        queued = admin.get(admin_path, headers=admin_headers)
        assert queued.status_code == 200 and queued.json()["conversations"][0]["needsReply"] is True
        waiting = admin.get(admin_path, params={"needs_reply": "true"}, headers=admin_headers)
        assert waiting.status_code == 200 and len(waiting.json()["conversations"]) == 1
        reply = {"requestId": str(uuid4()), "message": "Local reply", "revision": 1}
        answered = admin.post(admin_path + "/" + conversation + "/messages", json=reply, headers=admin_headers)
        assert answered.status_code == 200, answered.status_code
        assert admin.post(admin_path + "/" + conversation + "/messages", json=reply, headers=admin_headers).status_code == 200
        assert admin.get(admin_path, headers=admin_headers).json()["conversations"][0]["needsReply"] is False
        assert admin.get(admin_path, params={"needs_reply": "true"}, headers=admin_headers).json()["conversations"] == []
        inbox = member.get("/api/notifications/inbox", headers={"X-Notification-Account": owner_id})
        assert inbox.status_code == 200, inbox.status_code
        assert len([item for item in inbox.json()["items"] if item["kind"] == "support_reply"]) == 1
        closed = member.post(path + "/" + conversation + "/close", json={"revision": 2}, headers=owner_headers)
        assert closed.status_code == 200 and closed.json()["status"] == "closed"
        print("PASS local support isolation, origin, replay, admin reply and triage", flush=True)

        # Reauthenticate against actual local D1, keeping the two sessions separate.
        export_path = "/api/auth/export-account"
        password = {"password": "correct-horse-battery"}
        owner_auth = {"X-Account-Id": owner_id, "X-Requested-With": "XMLHttpRequest"}
        admin_auth = {"X-Account-Id": admin_id, "X-Requested-With": "XMLHttpRequest"}
        wrong = member.post(export_path, json={"password": "wrong"}, headers=owner_auth)
        assert wrong.status_code == 403, wrong.status_code
        assert admin.post(export_path, json=password, headers=owner_auth).status_code == 412
        exported = member.post(export_path, json=password, headers=owner_auth)
        assert exported.status_code == 200, exported.status_code
        assert exported.headers.get("cache-control") == "no-store"
        data = exported.json()["data"]
        assert [item["message"] for item in data["support_messages"]] == ["Help", "Local reply"]
        assert data["support_conversations"][0]["id"] == conversation
        assert "password_hash" not in json.dumps(data) and "token_hash" not in json.dumps(data)
        admin_export = admin.post(export_path, json=password, headers=admin_auth)
        assert admin_export.status_code == 200, admin_export.status_code
        assert admin_export.json()["data"]["support_messages"] == []
        deleted = member.post("/api/auth/delete-account", json={**password, "confirmation": "DELETE"}, headers=owner_auth)
        assert deleted.status_code == 204, deleted.status_code
        assert member.get("/api/auth/me").status_code == 401
        assert admin.get("/api/auth/me").status_code == 200
        print("PASS local D1 account export, reauthentication, isolation and deletion", flush=True)


def review() -> None:
    node = shutil.which("node")
    wrangler = ROOT / "node_modules/wrangler/bin/wrangler.js"
    if not node or not wrangler.is_file():
        raise RuntimeError("Install Node and the repository's npm dependencies first.")
    with tempfile.TemporaryDirectory(prefix="cf-tracker-local-review-", ignore_cleanup_errors=True) as directory:
        stage = Path(directory)
        server = ThreadingHTTPServer(("127.0.0.1", 0), UpstreamFixture)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        process = None
        try:
            marker = uuid4().hex
            stage_sources(stage, server.server_port, marker)
            env = isolated_env(stage)
            subprocess.run([node, "scripts/build-worker.mjs", "--prepare-only"], cwd=stage, env=env, check=True)
            cli = [node, str(wrangler)]
            subprocess.run([*cli, "d1", "migrations", "apply", "cf-tracker", "--local",
                            "--persist-to", ".local-state"], cwd=stage, env=env, check=True,
                           stdout=subprocess.DEVNULL)
            port = free_port()
            with (stage / "worker.log").open("wb") as log:
                process = subprocess.Popen(
                    [*cli, "dev", "--local", "--ip", "127.0.0.1", "--port", str(port),
                     "--persist-to", ".local-state", "--infer-origin-from-routes=false",
                     "--show-interactive-dev-session=false"], cwd=stage, env=env, stdout=log,
                    stderr=subprocess.STDOUT, start_new_session=os.name != "nt",
                )
                import urllib.request
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                deadline = time.monotonic() + 180
                while time.monotonic() < deadline and process.poll() is None:
                    try:
                        with opener.open(f"http://127.0.0.1:{port}/api/__local_review/{marker}", timeout=10) as response:
                            if json.load(response).get("marker") == marker:
                                break
                    except (OSError, ValueError):
                        pass
                    time.sleep(1)
                else:
                    log.flush()
                    detail = (stage / "worker.log").read_text(encoding="utf-8", errors="replace")[-4000:]
                    raise RuntimeError(f"Local Worker did not become ready. Wrangler output:\n{detail}")
                compare_env = {**env, "PYTHONPATH": site.getusersitepackages()}
                subprocess.run([sys.executable, "scripts/review-worker-local.py", "--compare", str(port),
                                "--marker", marker], cwd=stage, env=compare_env, check=True)
        finally:
            if process is not None:
                stop_process(process)
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compare", type=int, help=argparse.SUPPRESS)
    parser.add_argument("--marker", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.compare is not None:
        if not 1024 <= args.compare <= 65535 or not args.marker or not re.fullmatch(r"[a-f0-9]{32}", args.marker):
            parser.error("Invalid local port or marker.")
        compare(args.compare, args.marker)
    else:
        review()
