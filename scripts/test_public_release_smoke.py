"""Exercise release smoke checks against a controlled loopback server."""

import contextlib
import importlib.util
import io
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

spec = importlib.util.spec_from_file_location("release_smoke", Path(__file__).with_name("smoke-public-release.py"))
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)

SHELL = '<html><script type="module"></script><div id="root"></div></html>'
SITEMAP = ('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
           '<url><loc>https://example.com/topics/implementation/</loc></url></urlset>')


class FixtureHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.requests.append((self.command, self.path))
        status, body = {
            "/api/general/health": (200, '{"status":"healthy"}'),
            "/api/auth/me": (401, '{"detail":"Not authenticated"}'),
            "/api/billing/offer": (200, '{"available":false,"amountUsdCents":null,"testMode":false}'),
            "/api/support": (200, '{"email":null}'),
            "/topics/implementation/": (200, '<h1>Implementation</h1>Worked example'),
            "/sitemap.xml": (200, SITEMAP),
            "/robots.txt": (200, 'Sitemap: https://example.com/sitemap.xml'),
            "/__release-check-not-found__": (404, '<h1>Page not found</h1>'),
            "/solve/not-a-contest/A": (404, '<h1>Page not found</h1>'),
        }.get(self.path, (200, SHELL))
        self.send_response(status)
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, _format, *_args):
        pass


class ReleaseSmokeTests(unittest.TestCase):
    def test_only_anonymous_gets_are_used(self):
        with ThreadingHTTPServer(("127.0.0.1", 0), FixtureHandler) as server:
            server.requests = []
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    smoke.smoke(f"http://127.0.0.1:{server.server_port}", attempts=1)
            finally:
                server.shutdown()
                thread.join()
        self.assertEqual(len(server.requests), 16)
        self.assertTrue(all(method == "GET" for method, _ in server.requests))

    def test_rejects_invalid_origins(self):
        for origin in ("http://example.com", "https://user@example.com", "https://example.com/path",
                       "https://example.com/?token=x", "file:///tmp/file"):
            with self.subTest(origin=origin), self.assertRaises(ValueError):
                smoke.validate_origin(origin)

    def test_rejects_fallback_shell_for_lesson_and_bad_health(self):
        for path, body in (("/topics/implementation/", SHELL), ("/api/general/health", '{"status":"failed"}'),
                           ("/api/auth/me", '{}'), ("/sitemap.xml", '<html/>')):
            with self.subTest(path=path), self.assertRaises(ValueError):
                smoke.check_response(path, 200, body)
        with self.assertRaises(ValueError):
            smoke.check_response("/__release-check-not-found__", 200, SHELL)
        with self.assertRaises(ValueError):
            smoke.check_response("/solve/not-a-contest/A", 200, SHELL)

    def test_billing_and_support_expectations(self):
        import json

        offer = {"available": True, "amountUsdCents": 499, "testMode": True,
                 "termsUrl": "https://tracker.example.com/terms",
                 "refundPolicyUrl": "https://tracker.example.com/refunds"}
        body = json.dumps(offer)
        smoke.check_response("/api/billing/offer", 200, body, "test", 499)
        for mode, amount in (("disabled", None), ("live", 499), ("test", 699)):
            with self.subTest(mode=mode, amount=amount), self.assertRaises(ValueError):
                smoke.check_response("/api/billing/offer", 200, body, mode, amount)
        for changes in ({"termsUrl": "http://example.com/terms"}, {"refundPolicyUrl": "https://user@example.com"},
                        {"amountUsdCents": True}, {"extra": "private"}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                smoke.check_response("/api/billing/offer", 200, json.dumps({**offer, **changes}), "test", 499)
        smoke.check_response("/api/support", 200, '{"email":"help@example.com"}', "test", 499)
        for body in ('{"email":null}', '{"email":"bad"}', '{"email":"help@example.com","secret":"x"}'):
            with self.subTest(body=body), self.assertRaises(ValueError):
                smoke.check_response("/api/support", 200, body, "test", 499)
        with self.assertRaises(ValueError):
            smoke.check_response("/api/support", 200, '{"email":null}', support="configured")
        with self.assertRaises(ValueError):
            smoke.smoke("http://127.0.0.1", billing="live")
        with self.assertRaises(ValueError):
            smoke.smoke("http://127.0.0.1", billing="live", amount=499, support="unconfigured")


if __name__ == "__main__":
    unittest.main()
