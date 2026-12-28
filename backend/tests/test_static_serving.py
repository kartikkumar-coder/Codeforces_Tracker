import os
import shutil
import subprocess
import sys
import tomllib
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main as main_module
from main import app

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def client() -> Iterator[TestClient]:
    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        test_client.close()


def run_isolated_import(isolated_root: Path) -> subprocess.CompletedProcess[str]:
    shutil.copy2(REPOSITORY_ROOT / "main.py", isolated_root / "main.py")
    environment = os.environ.copy()
    python_path = environment.get("PYTHONPATH")
    environment["PYTHONPATH"] = (
        f"{REPOSITORY_ROOT}{os.pathsep}{python_path}" if python_path else str(REPOSITORY_ROOT)
    )
    return subprocess.run(
        [sys.executable, "-c", "import main"],
        cwd=isolated_root,
        env=environment,
        capture_output=True,
        text=True,
        check=False,
    )


def test_import_succeeds_from_directory_without_dist_or_static(tmp_path: Path) -> None:
    isolated_root = tmp_path / "isolated-root"
    isolated_root.mkdir()

    result = run_isolated_import(isolated_root)

    assert result.returncode == 0, result.stderr


def test_import_succeeds_when_dist_exists_without_static(tmp_path: Path) -> None:
    isolated_root = tmp_path / "isolated-root"
    (isolated_root / "dist" / "assets").mkdir(parents=True)

    result = run_isolated_import(isolated_root)

    assert result.returncode == 0, result.stderr


def test_exact_api_path_returns_json_404(client: TestClient) -> None:
    response = client.get("/api")
    unknown_api_response = client.get("/api/does-not-exist")

    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")
    assert response.json() == unknown_api_response.json()
    assert response.json() == {"detail": "API endpoint not found"}


def test_public_favicon_is_served_instead_of_spa(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    public_root = tmp_path / "public"
    public_root.mkdir()
    favicon = public_root / "favicon.svg"
    favicon.write_text("<svg><circle /></svg>", encoding="utf-8")
    monkeypatch.setattr(main_module, "PUBLIC_ROOT", public_root)

    response = client.get("/favicon.svg")

    assert response.status_code == 200
    assert response.content == b"<svg><circle /></svg>"
    assert response.headers["content-type"].startswith("image/svg+xml")
    assert b"<!doctype html" not in response.content.lower()


def test_spa_fallback_serves_index_for_deep_link(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    dist_root = tmp_path / "dist"
    dist_root.mkdir()
    index_file = dist_root / "index.html"
    index_file.write_text("<!doctype html><title>Built SPA</title>", encoding="utf-8")
    monkeypatch.setattr(main_module, "DIST_ROOT", dist_root)

    response = client.get("/overview")

    assert response.status_code == 200
    assert response.text == "<!doctype html><title>Built SPA</title>"


def test_unknown_routes_return_404_and_generated_topics_are_served(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    dist = tmp_path / "dist"
    topic = dist / "topics" / "implementation"
    topic.mkdir(parents=True)
    (topic / "index.html").write_text("<h1>Implementation</h1>", encoding="utf-8")
    monkeypatch.setattr(main_module, "DIST_ROOT", dist)
    assert client.get("/topics/implementation/").text == "<h1>Implementation</h1>"
    assert client.get("/topics/not-a-topic/").status_code == 404
    assert client.get("/not-a-route").status_code == 404
    assert client.get("/solve/not-a-contest/A").status_code == 404


def test_native_spa_routes_match_frontend_navigation() -> None:
    import re

    from backend.site_routes import SPA_PATHS, is_spa_path

    source = (REPOSITORY_ROOT / "src/app/navigation.ts").read_text(encoding="utf-8")
    block = source.split("export const PAGE_PATHS", 1)[1].split("};", 1)[0]
    paths = set(re.findall(r":\s*'(/[^']*)'", block))
    assert paths | {"/reset-password"} == SPA_PATHS
    assert is_spa_path("/solve/1801/A/") and not is_spa_path("/solve/0/A")


def test_missing_dist_serves_frontend_not_built_page(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(main_module, "DIST_ROOT", tmp_path / "missing-dist")

    response = client.get("/overview")

    assert response.status_code == 200
    assert "Frontend not built" in response.text


def test_worker_manifest_runs_exact_api_path_in_worker() -> None:
    manifest_path = REPOSITORY_ROOT / "wrangler.toml"
    if not manifest_path.exists():
        pytest.skip("wrangler.toml has not been created yet; Worker manifest contract is unavailable")

    with manifest_path.open("rb") as manifest_file:
        manifest = tomllib.load(manifest_file)

    assets = manifest.get("assets")
    assert isinstance(assets, dict)
    run_worker_first = assets.get("run_worker_first")
    assert isinstance(run_worker_first, list)
    assert "/api" in run_worker_first
    assert "/api/*" in run_worker_first
