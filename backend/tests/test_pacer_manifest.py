"""Contract tests for the global pacer's Worker manifest declarations."""
import tomllib
from pathlib import Path

MANIFEST_PATH = Path(__file__).resolve().parents[2] / "wrangler.toml"


def test_the_manifest_binds_the_global_pacer_object() -> None:
    """The manifest binds exactly one Durable Object class for the pacer."""
    with MANIFEST_PATH.open("rb") as manifest_file:
        manifest = tomllib.load(manifest_file)

    bindings = manifest.get("durable_objects", {}).get("bindings", [])

    assert {binding["name"]: binding["class_name"] for binding in bindings} == {
        "PACER": "GlobalPacer",
    }


def test_the_manifest_migrates_the_global_pacer_as_a_sqlite_class() -> None:
    """Only SQLite-backed Durable Objects exist on the Workers Free plan."""
    with MANIFEST_PATH.open("rb") as manifest_file:
        manifest = tomllib.load(manifest_file)

    migrations = {
        migration["tag"]: migration for migration in manifest.get("migrations", [])
    }

    assert migrations.get("v1", {}).get("new_sqlite_classes") == ["GlobalPacer"]
