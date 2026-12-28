"""Public catalog pagination, filters, and snapshot consistency."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import backend.routes.general as general
from backend.services.practice_catalog import catalog_page, parse_curated, parse_tags
from main import app


def problem(contest: int, index: str, rating: int | None, tags: list[str]) -> dict[str, object]:
    return {
        "contestId": contest, "index": index, "name": f"Problem {contest}{index}",
        "type": "PROGRAMMING", "rating": rating, "tags": tags,
    }


def test_catalog_matches_topic_rules_and_stable_pages() -> None:
    problems = [
        problem(20, "B", 1000, ["graphs"]),
        problem(10, "A2", 800, ["graphs", "trees"]),
        problem(10, "A1", 900, ["trees"]),
        problem(10, "A", 800, ["graphs"]),
        problem(30, "A", None, ["graphs"]),
        problem(40, "A", 700, ["graphs"]),
    ]
    def page_for(items: list[dict[str, object]], offset: int, version: str | None) -> dict:
        return catalog_page(
            items, tags=frozenset(["graphs"]), curated=frozenset(["10A2"]),
            excluded=frozenset(["trees"]), minimum_rating=800, offset=offset, limit=2, version=version,
        )

    first = page_for(problems, 0, None)
    assert [(p["contestId"], p["index"]) for p in first["problems"]] == [(10, "A"), (10, "A2")]
    assert first["total"] == 3 and first["nextOffset"] == 2
    second = page_for(list(reversed(problems)), 2, first["version"])
    assert not second["versionChanged"]
    assert [(p["contestId"], p["index"]) for p in second["problems"]] == [(20, "B")]
    assert second["nextOffset"] is None
    changed = page_for(problems + [problem(50, "A", 900, ["graphs"])], 2, first["version"])
    assert changed["versionChanged"]


def test_catalog_route_validates_and_rejects_changed_versions(monkeypatch: pytest.MonkeyPatch) -> None:
    data = [problem(1, "A", 800, ["implementation"]), problem(2, "B", 900, ["implementation"])]

    async def get_problemset() -> dict[str, object]:
        return {"problems": data}

    monkeypatch.setattr(general.cf_api_service, "get_problemset", get_problemset)
    with TestClient(app) as client:
        first = client.get("/api/general/practice/catalog", params={"tags": "implementation", "limit": 1})
        assert first.status_code == 200
        page = first.json()["data"]
        assert page["nextOffset"] == 1 and page["total"] == 2
        data.append(problem(3, "C", 1000, ["implementation"]))
        assert client.get("/api/general/practice/catalog", params={
            "tags": "implementation", "offset": 1, "version": page["version"],
        }).status_code == 409
        assert client.get("/api/general/practice/catalog").status_code == 422
        assert client.get("/api/general/practice/catalog", params={"curated": "invalid"}).status_code == 422
        assert client.get("/api/general/practice/catalog", params={"tags": "graphs", "limit": 5001}).status_code == 422
        bounded = client.get("/api/general/practice/catalog", params={
            "tags": "implementation", "min_rating": 900, "max_rating": 1000,
        })
        assert bounded.status_code == 200
        assert [entry["rating"] for entry in bounded.json()["data"]["problems"]] == [900, 1000]
        assert client.get("/api/general/practice/catalog", params={
            "tags": "implementation", "min_rating": 1000, "max_rating": 900,
        }).status_code == 422


def test_catalog_upper_bound_is_inclusive_even_for_curated_problems() -> None:
    entries = [problem(1, "A", 800, ["graphs"]), problem(2, "A", 1000, []), problem(3, "A", 1100, [])]
    page = catalog_page(
        entries, tags=frozenset(["graphs"]), curated=frozenset(["2A", "3A"]),
        excluded=frozenset(), minimum_rating=800, maximum_rating=1000, offset=0, limit=10, version=None,
    )
    assert [entry["contestId"] for entry in page["problems"]] == [1, 2]


def test_catalog_rejects_unbounded_public_filters() -> None:
    with pytest.raises(ValueError):
        parse_curated(",".join(f"{n}A" for n in range(1, 102)))
    with pytest.raises(ValueError):
        parse_tags(",".join(f"tag{n}" for n in range(33)))
