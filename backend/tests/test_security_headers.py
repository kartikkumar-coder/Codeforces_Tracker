from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient

from backend.middleware.security_headers import SECURITY_HEADERS, SecurityHeadersMiddleware
from main import app as application


def test_headers_cover_streams_and_errors_without_buffering() -> None:
    app = FastAPI()
    app.add_middleware(SecurityHeadersMiddleware)

    @app.get("/stream")
    def stream() -> StreamingResponse:
        return StreamingResponse(iter([b"one", b"two"]))

    with TestClient(app) as client:
        for response in (client.get("/stream"), client.get("/missing")):
            for name, value in SECURITY_HEADERS.items():
                assert response.headers[name] == value
        assert client.get("/stream").content == b"onetwo"


def test_cloudflare_static_headers_match_api_policy() -> None:
    path = Path(__file__).resolve().parents[2] / "public" / "_headers"
    lines = path.read_text(encoding="utf-8").splitlines()
    assert lines[0] == "/*"
    headers = dict(line.strip().split(": ", 1) for line in lines[1:] if line.strip())
    assert headers == SECURITY_HEADERS


def test_application_preflight_includes_security_headers() -> None:
    # Without a lifespan context this does not initialize or write any database.
    client = TestClient(application)
    try:
        response = client.options("/api/version", headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        })
        for name, value in SECURITY_HEADERS.items():
            assert response.headers[name] == value
    finally:
        client.close()
