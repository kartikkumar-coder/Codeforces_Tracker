"""Exercise consent, fixed cohorts and withdrawal using synthetic data only."""
from __future__ import annotations

import asyncio
import hashlib
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

import backend.routes.practice_experiment as routes
import backend.services.practice_experiment as module
from backend.services.first_session import CLOCK_SKEW_SECONDS, SESSION_SECONDS, LocalMeasurementLimiter
from backend.services.practice_experiment import ExperimentConflict, ExperimentInput, ExperimentService, ExperimentWindow
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from main import app

NOW = 1_800_000_000
WINDOW = ExperimentWindow(NOW - 60, NOW + 7200)


def event(action: str, suffix: str = "a", issued: int = NOW, protocol: int | None = None) -> ExperimentInput:
    return ExperimentInput.model_validate({
        "token": f"v2{issued:08x}" + suffix * 56, "action": action, "consent": True,
        **({"protocol": protocol} if protocol else {}),
    })


@pytest.mark.anyio
async def test_versioned_observations_and_withdrawal(tmp_path: Path) -> None:
    async def exercise(service: ExperimentService) -> None:
        with pytest.raises(ExperimentConflict):
            await service.record(event("exposed"), WINDOW, NOW)
        with pytest.raises(ExperimentConflict):
            await service.record(event("started", protocol=2), WINDOW, NOW)
        arm = await service.record(event("assign", protocol=2), WINDOW, NOW)
        assert arm in ("control", "variant")
        with pytest.raises(ExperimentConflict):
            await service.record(event("completed", protocol=2), WINDOW, NOW + 1)
        for action in ("exposed", "exposed", "started", "started", "completed", "confusing"):
            assert await service.record(event(action, protocol=2), WINDOW, NOW + 2) is None
        observations = await service.database.fetch_all("SELECT exposed,started FROM practice_experiment_observations")
        assert [(row["exposed"], row["started"]) for row in observations] == [(1, 1)]
        rows = await service.database.fetch_all("SELECT experiment_id,completed,confusing FROM practice_experiment_sessions")
        assert [(row["experiment_id"], row["completed"], row["confusing"]) for row in rows] == [(module.EXPERIMENT_V2, 1, 1)]
        with pytest.raises(ExperimentConflict):
            await service.record(event("assign"), WINDOW, NOW + 2)
        await service.record(event("revoke", protocol=2), None, NOW + 3)
        assert await service.database.fetch_all("SELECT * FROM practice_experiment_observations") == []
        with pytest.raises(ExperimentConflict):
            await service.record(event("started", protocol=2), WINDOW, NOW + 4)

    await exercise(ExperimentService(SqliteDatabase(str(tmp_path / "v2.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(ExperimentService(d1))


@pytest.mark.anyio
async def test_cohort_and_withdrawal_parity(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(module.secrets, "choice", lambda _: "variant")

    async def exercise(service: ExperimentService) -> None:
        assert await service.record(event("assign"), WINDOW, NOW) == "variant"
        assert await service.record(event("assign"), WINDOW, NOW + 1) == "variant"
        assert await service.record(event("completed"), WINDOW, NOW + 2) is None
        assert await service.record(event("completed"), WINDOW, NOW + 3) is None
        assert await service.record(event("confusing"), WINDOW, NOW + 4) is None
        rows = await service.database.fetch_all("SELECT * FROM practice_experiment_sessions")
        assert len(rows) == 1
        assert rows[0]["token_hash"] == hashlib.sha256(event("assign").token.encode()).hexdigest()
        assert rows[0]["completed"] == rows[0]["confusing"] == 1
        with pytest.raises(ExperimentConflict):
            await service.record(event("assign"), ExperimentWindow(WINDOW.starts_at, WINDOW.ends_at + 1), NOW + 5)
        assert await service.record(event("revoke"), None, NOW + 6) is None
        with pytest.raises(ExperimentConflict):
            await service.record(event("assign"), WINDOW, NOW + 7)
        with pytest.raises(ExperimentConflict):
            await service.record(event("completed"), WINDOW, NOW + 7)
        rows = await service.database.fetch_all("SELECT * FROM practice_experiment_sessions")
        assert rows[0]["revoked"] == 1 and rows[0]["completed"] == rows[0]["confusing"] == 0
        # Withdrawal can arrive before an assignment, including before the run exists.
        assert await service.record(event("revoke", "b"), None, NOW + 8) is None
        with pytest.raises(ExperimentConflict):
            await service.record(event("assign", "b"), WINDOW, NOW + 9)
        with pytest.raises(ExperimentConflict):
            await service.record(event("completed", "c"), WINDOW, NOW + 9)
        with pytest.raises(ExperimentConflict):
            await service.record(event("assign", "c"), None, NOW + 9)
        with pytest.raises(ExperimentConflict):
            await service.record(event("assign", "c", NOW - SESSION_SECONDS - CLOCK_SKEW_SECONDS - 1), WINDOW, NOW)
        await service.prune(NOW + SESSION_SECONDS + CLOCK_SKEW_SECONDS + 20)
        assert await service.database.fetch_all("SELECT * FROM practice_experiment_sessions") == []
        with pytest.raises(ExperimentConflict):
            await service.record(event("assign"), WINDOW, NOW + SESSION_SECONDS + CLOCK_SKEW_SECONDS + 20)
        assert await service.record(event("revoke", "c"), None, NOW + SESSION_SECONDS + CLOCK_SKEW_SECONDS + 20) is None

    await exercise(ExperimentService(SqliteDatabase(str(tmp_path / "experiment.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(ExperimentService(d1))


@pytest.mark.anyio
async def test_window_quota_and_concurrent_assignment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(module, "GLOBAL_LIMIT", 8)
    service = ExperimentService(SqliteDatabase(str(tmp_path / "quota.db")))
    with pytest.raises(ExperimentConflict):
        await service.record(event("assign"), WINDOW, WINDOW.starts_at - 1)
    arms = await asyncio.gather(*(service.record(event("assign"), WINDOW, NOW) for _ in range(5)))
    assert len(set(arms)) == 1
    assert len(await service.database.fetch_all("SELECT * FROM practice_experiment_sessions")) == 1
    for suffix in "bcdef012":
        try:
            await service.record(event("assign", suffix), WINDOW, NOW)
        except ExperimentConflict:
            break
    with pytest.raises(ExperimentConflict):
        await service.record(event("assign", "9"), WINDOW, NOW)
    # Existing assignments and withdrawals do not consume the assignment quota.
    assert await service.record(event("assign"), WINDOW, NOW) == arms[0]
    await service.record(event("revoke"), None, NOW)
    with pytest.raises(ExperimentConflict):
        await service.record(event("assign", "f", WINDOW.ends_at), WINDOW, WINDOW.ends_at)


@pytest.mark.anyio
async def test_fabricated_events_are_bounded_without_using_withdrawal_quota(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(module, "GLOBAL_LIMIT", 2)
    service = ExperimentService(SqliteDatabase(str(tmp_path / "event-quota.db")))
    await service.record(event("assign"), WINDOW, NOW)
    for suffix in "bc":
        with pytest.raises(ExperimentConflict):
            await service.record(event("completed", suffix), WINDOW, NOW)
    with pytest.raises(ExperimentConflict):
        await service.record(event("completed"), WINDOW, NOW)
    # Event exhaustion leaves assignment and withdrawal capacity intact.
    assert await service.record(event("assign", "d"), WINDOW, NOW) in ("control", "variant")
    assert await service.record(event("revoke"), None, NOW) is None
    rows = await service.database.fetch_all("SELECT hits FROM practice_experiment_event_windows")
    assert len(rows) == 1 and rows[0]["hits"] == 2


@pytest.mark.anyio
async def test_configuration_and_http_contract(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PRACTICE_EXPERIMENT_ENABLED", "false")
    assert module.experiment_window() is None
    monkeypatch.setenv("PRACTICE_EXPERIMENT_ENABLED", "true")
    monkeypatch.setenv("PRACTICE_EXPERIMENT_START", str(WINDOW.starts_at))
    monkeypatch.setenv("PRACTICE_EXPERIMENT_END", str(WINDOW.ends_at))
    assert module.experiment_window() == WINDOW
    monkeypatch.setenv("PRACTICE_EXPERIMENT_END", str(WINDOW.starts_at + 1))
    assert module.experiment_window() is None
    monkeypatch.setenv("PRACTICE_EXPERIMENT_END", str(WINDOW.ends_at))
    monkeypatch.setattr(routes, "experiment_service", ExperimentService(SqliteDatabase(str(tmp_path / "api.db"))))
    monkeypatch.setattr(routes, "limiter", LocalMeasurementLimiter())
    monkeypatch.setattr(routes, "experiment_now", lambda: NOW)
    url = "/api/general/practice-experiment"
    body = {"token": event("assign").token, "action": "assign", "consent": True}
    # HTTPX and Starlette annotate the same ASGI callable with different mapping types.
    transport = ASGITransport(app=app)  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="http://fixture.test") as client:
        response = await client.get(url)
        assert response.json() == {"available": True, "processing": True}
        assert response.headers["cache-control"] == "no-store"
        assert "set-cookie" not in response.headers
        assert (await client.post(url, json={**body, "consent": False})).status_code == 422
        assert (await client.post(url, json={**body, "handle": "fixture"})).status_code == 422
        assert (await client.post(url + "?x=1", json=body)).status_code == 415
        assert (await client.post(url, content="x" * 513, headers={"content-type": "application/json"})).status_code == 413
        response = await client.post(url, json=body)
        assert response.status_code == 200 and response.json()["arm"] in ("control", "variant")
        assert (await client.post(url, json=body)).json() == response.json()
        assert (await client.post(url, json={**body, "action": "completed"})).status_code == 204
        monkeypatch.setenv("PRACTICE_EXPERIMENT_ENABLED", "false")
        assert (await client.get(url)).json() == {"available": False, "processing": False}
        assert (await client.post(url, json={**body, "action": "revoke"})).status_code == 204
        assert (await client.post(url, json=body)).status_code == 409
