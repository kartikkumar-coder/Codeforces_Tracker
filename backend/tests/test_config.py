"""Regression tests for backend settings loading."""
import subprocess
import sys
from pathlib import Path

import pytest

from backend.config import Settings


PROJECT_ROOT = Path(__file__).resolve().parents[2]


def test_settings_construction_emits_no_pydantic_deprecation_warning() -> None:
    """Importing and constructing Settings emits no Pydantic v2 deprecation."""
    script = """
import warnings
from pydantic.warnings import PydanticDeprecatedSince20

warnings.simplefilter("error", PydanticDeprecatedSince20)
from backend.config import Settings
Settings()
"""
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=PROJECT_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr


def test_settings_reads_values_from_dotenv(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Settings loads values from the configured dotenv file."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("CACHE_TTL", raising=False)
    (tmp_path / ".env").write_text("CACHE_TTL=123\n", encoding="utf-8")

    assert Settings().cache_ttl == 123


def test_settings_environment_overrides_dotenv(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Environment variables take precedence over dotenv values."""
    monkeypatch.chdir(tmp_path)
    (tmp_path / ".env").write_text("CACHE_TTL=123\n", encoding="utf-8")
    monkeypatch.setenv("CACHE_TTL", "456")

    assert Settings().cache_ttl == 456


def test_the_dead_rate_limit_knob_is_gone(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The unused requests-per-minute knob is no longer a declared setting."""
    monkeypatch.chdir(tmp_path)

    assert "cf_api_rate_limit" not in Settings.model_fields
    assert Settings().cf_api_min_request_interval == 2.0
