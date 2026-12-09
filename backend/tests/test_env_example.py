"""The committed environment template mirrors the settings model."""
from pathlib import Path

from backend.config import Settings

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _template_lines() -> list[str]:
    return (PROJECT_ROOT / ".env.example").read_text(encoding="utf-8").splitlines()


def test_the_dead_rate_limit_knob_is_absent_from_the_template() -> None:
    """The unused requests-per-minute knob is not offered to an operator."""
    assert not any("CF_API_RATE_LIMIT" in line for line in _template_lines())


def test_the_enforced_interval_knob_is_present_in_the_template() -> None:
    """The interval knob the pacer actually honours is offered."""
    assert any(
        line.strip() == "CF_API_MIN_REQUEST_INTERVAL=2.0" for line in _template_lines()
    )


def test_every_template_key_is_a_declared_setting_or_a_documented_cli_key() -> None:
    """Every key the template offers is a settings field or a documented CLI key."""
    declared = {name.upper() for name in Settings.model_fields} | {
        "CLOUDFLARE_API_TOKEN",
        "ACCOUNT_ID",
        "CF_OWNER_EMAIL",
        "CF_OWNER_PASSWORD",
        "CF_WORKER_BASE_URL",
    }
    for line in _template_lines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key = stripped.split("=", 1)[0].strip().upper()
        assert key in declared, key
