"""Contract tests for the operator-facing deployment runbook.

The runbook is the manual for the live platform, so the test pins the
procedures, the quota numbers and the environment variables it names. A
procedure that disappears, a quota number that drifts or a variable that the
settings model does not declare all fail here.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from backend.config import Settings

PROJECT_ROOT = Path(__file__).resolve().parents[2]
RUNBOOK_PATH = PROJECT_ROOT / "docs" / "deployment.md"
ENV_TEMPLATE_PATH = PROJECT_ROOT / ".env.example"

#: Operator and CLI inputs that are never settings fields. They live in the
#: gitignored .env.cloudflare or in CI secrets, so the settings model cannot
#: declare them and the committed template does not carry them.
OPERATOR_ONLY_KEYS = frozenset(
    {
        "CLOUDFLARE_API_TOKEN",
        "ACCOUNT_ID",
        "CF_OWNER_EMAIL",
        "CF_OWNER_PASSWORD",
        "CF_WORKER_BASE_URL",
        "CLOUDFLARE_ACCOUNT_ID",
        "CODECOV_TOKEN",
        "GITHUB_REPO_URL",
    }
)

#: One literal from every operator procedure the runbook has to carry.
REQUIRED_COMMANDS = (
    "npm run build:worker",
    "npx wrangler deploy",
    "npx wrangler versions list",
    "npx wrangler versions deploy",
    "npx wrangler d1 migrations list cf-tracker --remote",
    "npx wrangler d1 migrations apply cf-tracker --remote",
    "npx wrangler d1 export cf-tracker --remote --output backup.sql",
    "npx wrangler d1 execute cf-tracker --remote --file backup.sql",
    "npx wrangler d1 execute cf-tracker --remote --command",
    "DELETE FROM users WHERE email",
    "python -m backend.scripts.provision_admin",
    "UPDATE users SET is_admin = 1",
    "npx wrangler whoami",
    "python -m backend.scripts.migrate_legacy_friends",
    "data/cf_tracker.migrated.db",
)

#: The measured Free-plan allowances the operator reads off the dashboards.
REQUIRED_QUOTAS = (
    "100 000 requests per day",
    "10 ms of CPU per request",
    "13 000 GB-s per day",
)

#: The measured deployment facts the runbook states verbatim.
REQUIRED_DEPLOYMENT_FACTS = (
    "https://cf-tracker.spike-python.workers.dev",
    "f4b2dbf7d9191e07f3f0f5b509199066",
    "990c6cc5-694b-4fe1-8b05-594e4616ba19",
    'compatibility_flags = ["python_workers"]',
    'run_worker_first = ["/api", "/api/*"]',
    "X-CF-Stale: 1",
)

#: An environment variable name: upper case words joined by underscores. The
#: lookarounds keep angle-bracket placeholders such as <VERSION_ID> out.
ENVIRONMENT_NAME_PATTERN = re.compile(r"(?<!<)[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b(?!>)")

#: The SQLite error code the runbook quotes for the operator.
NOT_ENVIRONMENT_NAMES = frozenset({"SQLITE_TOOBIG"})


def _runbook_text() -> str:
    """Return the runbook's text."""
    return RUNBOOK_PATH.read_text(encoding="utf-8")


def _flattened(text: str) -> str:
    """Return the text with every whitespace run collapsed to one space."""
    return re.sub(r"\s+", " ", text)


def _sentences(text: str) -> list[str]:
    """Split the text into sentences."""
    without_quotes = re.sub(r"(?m)^\s*>\s?", "", text)
    flattened = _flattened(without_quotes)
    return [part for part in re.split(r"(?<=[.!?])\s+", flattened) if part.strip()]


def _paragraphs(text: str) -> list[str]:
    """Split the text into paragraphs, without the blockquote markers."""
    blocks = re.split(r"\n\s*\n", text)
    return [_flattened(re.sub(r"(?m)^\s*>\s?", "", block)) for block in blocks if block.strip()]


def _template_keys() -> set[str]:
    """Return the keys the committed environment template declares."""
    keys: set[str] = set()
    for line in ENV_TEMPLATE_PATH.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        keys.add(stripped.split("=", 1)[0].strip().upper())
    return keys


def test_the_runbook_exists_and_is_not_empty() -> None:
    """The runbook is present and carries content."""
    assert RUNBOOK_PATH.is_file(), "docs/deployment.md must exist"

    text = _runbook_text()

    assert text.strip(), "docs/deployment.md must not be empty"


@pytest.mark.parametrize("command", REQUIRED_COMMANDS)
def test_the_runbook_names_every_required_procedure(command: str) -> None:
    """Every operator procedure appears in the runbook."""
    assert command in _runbook_text(), command


@pytest.mark.parametrize("quota", REQUIRED_QUOTAS)
def test_the_runbook_states_the_free_plan_quotas(quota: str) -> None:
    """The Free-plan allowance numbers are stated as measured."""
    assert quota in _flattened(_runbook_text()), quota


@pytest.mark.parametrize("fact", REQUIRED_DEPLOYMENT_FACTS)
def test_the_runbook_states_the_measured_deployment_facts(fact: str) -> None:
    """The deployment target is recorded exactly as it was measured."""
    assert fact in _runbook_text(), fact


def test_the_runbook_never_claims_a_card_or_a_paid_plan() -> None:
    """No sentence mentions a card or a paid plan without also saying no."""
    for sentence in _sentences(_runbook_text()):
        lowered = sentence.lower()
        if "card" not in lowered and "paid plan" not in lowered:
            continue
        assert re.search(r"\bno\b", lowered), sentence


def test_the_runbook_records_the_no_payment_method_fact_as_an_owner_attestation() -> None:
    """The absence of a payment method is an owner attestation, not a command."""
    attestations = [
        paragraph
        for paragraph in _paragraphs(_runbook_text())
        if "attestation" in paragraph.lower()
        and "payment method" in paragraph.lower()
        and "owner" in paragraph.lower()
    ]

    assert attestations, "the runbook must record the no-payment-method fact as an attestation"


def test_every_environment_variable_the_runbook_names_is_declared() -> None:
    """Every environment variable the runbook names exists in the template."""
    settings_names = {name.upper() for name in Settings.model_fields}
    template_keys = _template_keys()
    named = set(ENVIRONMENT_NAME_PATTERN.findall(_runbook_text())) - NOT_ENVIRONMENT_NAMES

    assert named, "the runbook must name environment variables"

    for name in sorted(named):
        if name in settings_names:
            assert name in template_keys, name
        else:
            assert name in OPERATOR_ONLY_KEYS, name


def test_the_runbook_has_no_stale_kubernetes_reference() -> None:
    """The stale manifests reference is gone from the operator manual."""
    assert "k8s/" not in _runbook_text()
