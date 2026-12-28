"""Keep backend test startup and subprocesses away from the owner's local database."""
from __future__ import annotations

import os
from pathlib import Path
from tempfile import TemporaryDirectory

_original_db_path = os.environ.get("DB_PATH")
_test_database = TemporaryDirectory(prefix="cf-tracker-pytest-")
os.environ["DB_PATH"] = str(Path(_test_database.name) / "test.db")


def pytest_unconfigure() -> None:
    """Restore the environment after tests and remove the directory we created."""
    if _original_db_path is None:
        os.environ.pop("DB_PATH", None)
    else:
        os.environ["DB_PATH"] = _original_db_path
    _test_database.cleanup()
