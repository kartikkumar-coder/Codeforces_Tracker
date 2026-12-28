"""Native SPA routes. Keep these in sync with the frontend navigation."""
import re

SPA_PATHS = frozenset({
    "/", "/overview", "/solving", "/consistency", "/practice", "/problems",
    "/solve", "/contests", "/heatmap", "/friends", "/settings", "/pricing",
    "/privacy", "/support", "/reset-password",
})
_SOLVE_PATH = re.compile(r"/solve/[1-9][0-9]*/[A-Z][0-9]{0,2}")


def is_spa_path(path: str) -> bool:
    """Recognize application routes without treating arbitrary URLs as pages."""
    normalized = path.rstrip("/") or "/"
    return normalized in SPA_PATHS or bool(_SOLVE_PATH.fullmatch(normalized))
