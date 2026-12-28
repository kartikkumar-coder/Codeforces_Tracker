"""Contract tests for the Cloudflare Worker deployment manifest."""

import tomllib
from pathlib import Path


MANIFEST_PATH = Path(__file__).resolve().parents[2] / "wrangler.toml"


def test_worker_assets_route_only_api_and_solver_details_through_worker() -> None:
    """Keep other static pages off the quota-metered Python Worker."""
    with MANIFEST_PATH.open("rb") as manifest_file:
        manifest = tomllib.load(manifest_file)

    run_worker_first = manifest["assets"]["run_worker_first"]

    assert isinstance(run_worker_first, list)
    assert run_worker_first is not True
    assert set(run_worker_first) == {"/api", "/api/*", "/solve/*"}
    assert manifest["assets"]["binding"] == "ASSETS"


def test_worker_manifest_includes_the_javascript_helper_module() -> None:
    """A Python entrypoint excludes JavaScript unless a rule declares it."""
    with MANIFEST_PATH.open("rb") as manifest_file:
        manifest = tomllib.load(manifest_file)

    rules = manifest.get("rules", [])

    assert any(
        rule.get("type") == "ESModule" and "**/*.js" in rule.get("globs", [])
        for rule in rules
    ), "the JavaScript module rule is required for the password hashing helper"
