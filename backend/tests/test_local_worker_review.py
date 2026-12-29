"""Check the isolation controls used by the local Worker review."""
from pathlib import Path
import runpy
import tomllib

import pytest

ROOT = Path(__file__).resolve().parents[2]
LOCAL_CONFIG = runpy.run_path(str(ROOT / "scripts/review-worker-local.py"))["local_config"]


def test_local_config_replaces_deployment_settings() -> None:
    """The local copy has a unique database, loopback upstream and no cron."""
    source = (ROOT / "wrangler.toml").read_text(encoding="utf-8")
    result = tomllib.loads(LOCAL_CONFIG(source, 12345, "local-database"))
    assert result["name"] == "cf-tracker-local-review"
    assert result["d1_databases"][0]["database_id"] == "local-database"
    assert result["vars"]["CF_API_BASE"] == "http://127.0.0.1:12345/api"
    assert "triggers" not in result
    assert "observability" not in result
    assert "NOTIFICATION_PUBLIC_URL" not in result["vars"]
    assert "PRACTICE_EXPERIMENT_ENABLED" not in result["vars"]
    fixture = tomllib.loads(LOCAL_CONFIG(source, 12345, "local-database", experiment_now=1_800_000_000))
    assert fixture["vars"]["PRACTICE_EXPERIMENT_ENABLED"] == "true"
    assert fixture["vars"]["PRACTICE_EXPERIMENT_START"] == "1799999940"
    assert fixture["vars"]["PRACTICE_EXPERIMENT_END"] == "1800007200"


@pytest.mark.parametrize("change", [
    lambda source: 'routes = ["example.com/*"]\n' + source,
    lambda source: source.replace("invocation_logs = false", "invocation_logs = true"),
    lambda source: source.replace("node scripts/build-worker.mjs --stage", "unexpected-command"),
    lambda source: source.replace('main = "worker.py"', 'main = "other.py"'),
    lambda source: source + '\n[[d1_databases]]\nbinding = "OTHER"\ndatabase_id = "other"\n',
    lambda source: source.replace('binding = "DB"', 'binding = "DB"\nremote = true'),
    lambda source: source.replace('class_name = "GlobalPacer"', 'class_name = "GlobalPacer"\nscript_name = "other"'),
])
def test_local_config_rejects_unreviewed_changes(change) -> None:
    """New deployment configuration must be reviewed for local isolation."""
    source = (ROOT / "wrangler.toml").read_text(encoding="utf-8")
    with pytest.raises(ValueError):
        LOCAL_CONFIG(change(source), 12345, "local-database")
