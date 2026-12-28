"""Native SPA routes. Keep these in sync with the frontend navigation."""
import re

SPA_PATHS = frozenset({
    "/", "/overview", "/solving", "/consistency", "/practice", "/problems",
    "/solve", "/contests", "/heatmap", "/friends", "/settings", "/pricing",
    "/privacy", "/support", "/reset-password",
})
_SOLVE_PATH = re.compile(r"/solve/([0-9]+)/[A-Z][0-9]{0,2}/?")


def is_solve_detail_path(path: str) -> bool:
    """Match the solver's positive, JavaScript-safe contest IDs and indices."""
    match = _SOLVE_PATH.fullmatch(path)
    if not match:
        return False
    digits = match.group(1).lstrip("0")
    return bool(digits) and (len(digits) < 16 or (len(digits) == 16 and digits <= "9007199254740991"))


def is_spa_path(path: str) -> bool:
    """Recognize application routes without treating arbitrary URLs as pages."""
    if path.startswith("/solve/"):
        return path == "/solve/" or is_solve_detail_path(path)
    normalized = path.rstrip("/") or "/"
    return normalized in SPA_PATHS
