"""Solver routes must agree with the client before serving the app shell."""

import pytest

from backend.site_routes import is_solve_detail_path, is_spa_path


@pytest.mark.parametrize("path", [
    "/solve/1801/A", "/solve/1801/A1/", "/solve/001/A99", "/solve/9007199254740991/Z99",
])
def test_valid_solver_routes(path: str) -> None:
    assert is_solve_detail_path(path)
    assert is_spa_path(path)


@pytest.mark.parametrize("path", [
    "/solve/nope/A", "/solve/0/A", "/solve/1801/a", "/solve/1801/A/extra",
    "/solve/9007199254740992/A", "/solve/1801/A1234", "/solve/1801/%41", "/solve/1801/A//",
    "/solve/١/A", "/solve/1801/A-1", "/solve//",
])
def test_invalid_solver_routes(path: str) -> None:
    assert not is_solve_detail_path(path)
    assert not is_spa_path(path)
