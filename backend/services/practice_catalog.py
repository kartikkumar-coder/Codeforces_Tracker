"""Public, deterministic pages of the Codeforces problemset for a topic."""
from __future__ import annotations

import hashlib
import json
import re
from typing import Any

_CURATED_ID = re.compile(r"([1-9][0-9]{0,8})([A-Z][0-9]{0,2})")
_INDEX = re.compile(r"[A-Z][0-9]{0,2}")
_FIELDS = ("contestId", "index", "name", "type", "rating", "tags")


def catalog_page(
    problems: list[dict[str, Any]],
    *,
    tags: frozenset[str],
    curated: frozenset[str],
    excluded: frozenset[str],
    minimum_rating: int,
    offset: int,
    limit: int,
    version: str | None,
    maximum_rating: int | None = None,
) -> dict[str, Any]:
    """Filter public data and bind offsets to the exact projected snapshot.

    Curated problems bypass tag exclusions, matching the client curriculum.
    No account, handle, submission history or local notes are sent here.
    """
    selected: dict[tuple[int, str], dict[str, Any]] = {}
    for problem in problems:
        contest = problem.get("contestId")
        index = problem.get("index")
        rating = problem.get("rating")
        raw_tags = problem.get("tags")
        if (type(contest) is not int or contest <= 0 or not isinstance(index, str)
                or not _INDEX.fullmatch(index) or problem.get("type") != "PROGRAMMING"
                or type(rating) is not int or rating < minimum_rating
                or (maximum_rating is not None and rating > maximum_rating)
                or not isinstance(raw_tags, list)):
            continue
        problem_tags = {tag for tag in raw_tags if isinstance(tag, str)}
        if (str(contest) + index not in curated
                and (not tags.intersection(problem_tags) or excluded.intersection(problem_tags))):
            continue
        selected[(contest, index)] = {field: problem[field] for field in _FIELDS if field in problem}

    def order(item: tuple[int, str]) -> tuple[int, str, int]:
        contest, index = item
        return contest, index[0], int(index[1:] or "0")

    rows = [selected[key] for key in sorted(selected, key=order)]
    digest = hashlib.sha256(
        json.dumps(rows, ensure_ascii=True, separators=(",", ":"), sort_keys=True).encode()
    ).hexdigest()
    page = rows[offset:offset + limit]
    return {
        "problems": page,
        "nextOffset": offset + len(page) if offset + len(page) < len(rows) else None,
        "version": digest,
        "total": len(rows),
        "versionChanged": version is not None and version != digest,
    }


def parse_curated(value: str) -> frozenset[str]:
    """Validate bounded public curriculum identifiers from a request."""
    entries = frozenset(part for part in value.split(",") if part)
    if len(entries) > 100 or any(not _CURATED_ID.fullmatch(entry) for entry in entries):
        raise ValueError("Invalid curated problem IDs")
    return entries


def parse_tags(value: str) -> frozenset[str]:
    """Parse a bounded list of public Codeforces tag names."""
    entries = frozenset(part.strip() for part in value.split(",") if part.strip())
    if len(entries) > 32 or any(len(entry) > 80 for entry in entries):
        raise ValueError("Invalid problem tags")
    return entries
