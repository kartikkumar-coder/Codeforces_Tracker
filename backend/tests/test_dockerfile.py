"""The Docker image builds the frontend itself, so it never needs a `dist/` artifact."""
from __future__ import annotations

from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DOCKERFILE = PROJECT_ROOT / "Dockerfile"


def _dockerfile() -> str:
    return DOCKERFILE.read_text(encoding="utf-8")


def test_the_image_builds_the_frontend_in_its_own_stage() -> None:
    """A frontend stage compiles the bundle instead of expecting one."""
    text = _dockerfile()

    assert "AS frontend" in text
    assert "npm run build" in text
    assert "npm --prefix shared-types" in text


def test_the_frontend_stage_uses_the_npm_major_that_wrote_the_lock_file() -> None:
    """npm 10 cannot read this lock file back; npm 11 can.

    The lock file was written by npm 11, and npm 10 (the version in node 22)
    resolves vitest 5 against a manifest that pins vitest 2, so `npm ci` fails
    with it. The image therefore uses the same npm major as the lock file.
    """
    text = _dockerfile()

    assert "FROM node:24-alpine AS frontend" in text
    assert "node:22-alpine" not in text


def test_the_image_creates_the_directory_the_native_database_lives_in() -> None:
    """The build context excludes `data/`, so the image has to create it.

    Without it the application dies at startup with
    `sqlite3.OperationalError: unable to open database file`.
    """
    text = _dockerfile()

    assert "mkdir -p /app/data" in text


def test_the_image_copies_the_built_bundle_into_the_runtime_stage() -> None:
    """The runtime stage receives the bundle the frontend stage produced."""
    text = _dockerfile()

    assert "COPY --from=frontend /app/dist ./dist" in text


def test_the_runtime_stage_installs_the_backend_requirements() -> None:
    """The runtime stage installs the backend's pinned dependencies."""
    text = _dockerfile()

    assert "COPY backend/requirements.txt ./requirements.txt" in text
    assert "pip install --no-cache-dir -r requirements.txt" in text


def test_the_image_serves_the_application_on_port_8000() -> None:
    """The container still starts the application."""
    text = _dockerfile()

    assert "EXPOSE 8000" in text
    assert "uvicorn" in text


def test_the_docker_context_carries_no_prebuilt_bundle() -> None:
    """The build cannot depend on a `dist/` directory, so the context excludes it."""
    dockerignore = (PROJECT_ROOT / ".dockerignore").read_text(encoding="utf-8").splitlines()

    excluded = {line.strip() for line in dockerignore if line.strip() and not line.startswith("#")}

    assert "dist" in excluded
