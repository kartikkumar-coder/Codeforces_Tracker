"""The CI workflow builds and deploys the Worker for real."""
from __future__ import annotations

from pathlib import Path

import pytest
import yaml

PROJECT_ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = PROJECT_ROOT / ".github" / "workflows" / "ci-cd.yml"


@pytest.fixture(scope="module")
def workflow() -> dict[str, object]:
    """The parsed workflow."""
    parsed = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    assert isinstance(parsed, dict)
    return parsed


def _jobs(workflow: dict[str, object]) -> dict[str, dict[str, object]]:
    """Every job in the workflow."""
    jobs = workflow.get("jobs")
    assert isinstance(jobs, dict)
    return {
        str(name): job
        for name, job in jobs.items()
        if isinstance(job, dict)
    }


def _steps(job: dict[str, object]) -> list[dict[str, object]]:
    """Every step of one job."""
    steps = job.get("steps", [])
    assert isinstance(steps, list)
    return [step for step in steps if isinstance(step, dict)]


def _run_steps(job: dict[str, object]) -> list[dict[str, object]]:
    """The steps that carry a command."""
    return [step for step in _steps(job) if "run" in step]


def _runs(job: dict[str, object]) -> list[str]:
    """The commands of one job."""
    return [str(step["run"]) for step in _run_steps(job)]


def _deployer(workflow: dict[str, object]) -> dict[str, object]:
    """The one job that deploys the Worker."""
    deployers = [
        job
        for job in _jobs(workflow).values()
        if any("wrangler deploy" in run for run in _runs(job))
    ]

    assert len(deployers) == 1, "exactly one job may deploy the Worker"
    return deployers[0]


def test_the_workflow_is_valid_yaml(workflow: dict[str, object]) -> None:
    """The file parses and declares the jobs it needs."""
    jobs = _jobs(workflow)

    assert {"frontend-lint", "frontend-test", "backend-lint", "backend-test"} <= set(jobs)


def test_a_job_deploys_the_worker(workflow: dict[str, object]) -> None:
    """One job runs `wrangler deploy`."""
    assert _deployer(workflow) is not None


def test_the_deploy_job_applies_the_migrations_first(
    workflow: dict[str, object],
) -> None:
    """The D1 migrations are applied against the remote database, before the deploy."""
    runs = _runs(_deployer(workflow))

    migration = next(
        index
        for index, run in enumerate(runs)
        if "wrangler d1 migrations apply" in run
    )
    deployment = next(
        index for index, run in enumerate(runs) if "wrangler deploy" in run
    )

    assert "--remote" in runs[migration]
    assert migration < deployment


def test_production_releases_preserve_variables_and_are_serialized(
    workflow: dict[str, object],
) -> None:
    """Concurrent releases cannot overwrite each other or remove dashboard vars."""
    deployer = _deployer(workflow)
    concurrency = deployer.get("concurrency")
    assert isinstance(concurrency, dict)
    assert concurrency.get("group") == "cf-tracker-production"
    assert concurrency.get("cancel-in-progress") is False

    steps = _steps(deployer)
    guard = next(step for step in steps if step.get("id") == "release-head")
    guard_run = str(guard.get("run"))
    assert "git ls-remote --exit-code origin refs/heads/main" in guard_run
    assert '"$main_sha" = "$GITHUB_SHA"' in guard_run
    assert "current=false" in guard_run
    for step in steps:
        command = str(step.get("run", ""))
        if "wrangler d1 migrations apply" in command or "wrangler deploy" in command:
            assert step.get("if") == "steps.release-head.outputs.current == 'true'"
        if "wrangler deploy" in command:
            assert "--keep-vars" in command


def test_runnable_study_labs_are_checked_in_frontend_ci(workflow: dict[str, object]) -> None:
    """The compiled lab fixtures and their input validation both run in CI."""
    runs = "\n".join(_runs(_jobs(workflow)["frontend-test"]))
    assert "npm run test:study-labs" in runs
    assert "node --test scripts/validate-study-lab-input.test.mjs" in runs


def test_production_verification_is_read_only_and_runs_after_deploy(workflow: dict[str, object]) -> None:
    """Production checks use the deployed URL without creating accounts."""
    steps = _run_steps(_deployer(workflow))
    commands = [str(step["run"]) for step in steps]

    verification = next(index for index, run in enumerate(commands) if "scripts/smoke-public-release.py" in run)
    deployment = next(index for index, run in enumerate(commands) if "wrangler deploy" in run)

    assert verification > deployment
    environment = steps[verification].get("env", {})
    assert isinstance(environment, dict)
    assert environment.get("WORKER_URL") == "${{ steps.deploy.outputs.url }}"
    assert commands[verification].strip() == 'python3 scripts/smoke-public-release.py "$WORKER_URL"'
    # The script's loopback regression checks that it issues only anonymous GETs.
    assert any("test_public_release_smoke.py" in run for run in _runs(_jobs(workflow)["backend-test"]))
    assert not any("test_parity.py" in run for run in commands)


def test_the_credentials_come_from_secrets_only(workflow: dict[str, object]) -> None:
    """No credential value is written into the workflow."""
    text = WORKFLOW.read_text(encoding="utf-8")

    assert "${{ secrets.CLOUDFLARE_API_TOKEN }}" in text
    assert "${{ secrets.ACCOUNT_ID }}" in text
    for line in text.splitlines():
        if "CLOUDFLARE_API_TOKEN:" in line or "ACCOUNT_ID:" in line:
            assert "secrets." in line, line


def test_the_placeholder_deploy_is_gone() -> None:
    """The job that only echoed a message is gone."""
    text = WORKFLOW.read_text(encoding="utf-8")

    assert 'echo "Deploying' not in text


def test_no_job_depends_on_a_job_that_cannot_run(workflow: dict[str, object]) -> None:
    """Every dependency can actually be satisfied on the branch that needs it."""
    jobs = _jobs(workflow)

    for name, job in jobs.items():
        needs = job.get("needs", [])
        if isinstance(needs, str):
            needs = [needs]
        assert isinstance(needs, list)
        for dependency in needs:
            parent = jobs.get(str(dependency))
            assert parent is not None, f"{name} needs the missing job {dependency}"
            parent_condition = str(parent.get("if", ""))
            condition = str(job.get("if", ""))
            if "refs/heads/develop" in condition:
                assert "refs/heads/develop" in parent_condition, (
                    f"{name} needs {dependency}, which cannot run on develop"
                )


def test_the_deploy_never_runs_for_a_pull_request(workflow: dict[str, object]) -> None:
    """A pull request must never deploy."""
    condition = str(_deployer(workflow).get("if", ""))

    assert "github.event_name == 'push'" in condition
    assert "refs/heads/main" in condition
    assert "pull_request" not in condition


def test_the_workflow_installs_the_npm_major_that_wrote_the_lock_file(
    workflow: dict[str, object],
) -> None:
    """npm 10 cannot read this lock file back; npm 11 can.

    The lock file was written by npm 11, and npm 10 (the version in node 22)
    resolves vitest 5 against a manifest that pins vitest 2, so `npm ci` fails
    with it. The workflow therefore uses the same npm major as the lock file.
    """
    environment = workflow.get("env")
    assert isinstance(environment, dict)

    assert str(environment["NODE_VERSION"]) == "24"
