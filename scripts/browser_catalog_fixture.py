"""Controlled public catalog responses for browser review scripts."""
from urllib.parse import parse_qs, urlsplit


def catalog_response(url: str, problems: list[dict]) -> dict:
    query = parse_qs(urlsplit(url).query)
    def value(name: str, default: str = "") -> str:
        return query.get(name, [default])[0]

    tags = set(value("tags").split(",")) - {""}
    excluded = set(value("exclude").split(",")) - {""}
    curated = set(value("curated").split(",")) - {""}
    minimum = int(value("min_rating", "800"))
    maximum = int(value("max_rating", "10000"))
    offset, limit = int(value("offset", "0")), int(value("limit", "2000"))
    selected = []
    for problem in problems:
        rating = problem.get("rating")
        key = str(problem.get("contestId")) + str(problem.get("index"))
        problem_tags = set(problem.get("tags", []))
        if (problem.get("type") == "PROGRAMMING" and isinstance(rating, int) and minimum <= rating <= maximum
                and (key in curated or (tags & problem_tags and not excluded & problem_tags))):
            selected.append(problem)
    selected.sort(key=lambda p: (p["contestId"], p["index"]))
    page = selected[offset:offset + limit]
    end = offset + len(page)
    return {"success": True, "data": {"problems": page, "total": len(selected),
            "version": "a" * 64, "nextOffset": end if end < len(selected) else None}}
