"""Regression tests for looking up Codeforces problems from raw API data."""
from __future__ import annotations

from fastapi.testclient import TestClient
import pytest

import backend.routes.general as general_routes
from main import app


PROBLEM = {
    "contestId": 1801,
    "index": "A",
    "name": "First Problem",
    "type": "PROGRAMMING",
    "rating": 800,
    "tags": ["implementation"],
}


def test_single_problem_route_reads_fields_from_api_dictionaries(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def get_problemset() -> dict[str, list[dict[str, object]]]:
        return {"problems": [PROBLEM]}

    monkeypatch.setattr(general_routes.cf_api_service, "get_problemset", get_problemset)
    client = TestClient(app)
    try:
        response = client.get("/api/general/problems/1801/A")
    finally:
        client.close()

    assert response.status_code == 200
    assert response.json()["data"]["contest_id"] == 1801
    assert response.json()["data"]["index"] == "A"


def test_statement_route_passes_the_matching_problem_name(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def get_problemset() -> dict[str, list[dict[str, object]]]:
        return {"problems": [PROBLEM]}

    async def get_statement(contest_id: int, index: str, name: str) -> dict[str, object]:
        assert (contest_id, index, name) == (1801, "A", "First Problem")
        return {"contest_id": contest_id, "index": index, "name": name, "samples": []}

    monkeypatch.setattr(general_routes.cf_api_service, "get_problemset", get_problemset)
    monkeypatch.setattr(general_routes, "get_problem_statement", get_statement)
    client = TestClient(app)
    try:
        response = client.get("/api/general/problems/1801/A/statement")
    finally:
        client.close()

    assert response.status_code == 200
    assert response.json()["data"]["name"] == "First Problem"
