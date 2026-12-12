"""Regression tests for the backend manager."""
import json
import os
import signal
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

import backend_manager


def test_is_running_reports_live_pid(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The manager recognizes the current live process as running."""
    pid_file = tmp_path / "backend.pid"
    monkeypatch.setattr(backend_manager, "PID_FILE", pid_file)
    pid_file.write_text(str(os.getpid()), encoding="utf-8")

    assert backend_manager.BackendManager().is_running() is True


def test_is_running_reports_dead_pid(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The manager rejects a PID that does not identify a live process."""
    pid_file = tmp_path / "backend.pid"
    monkeypatch.setattr(backend_manager, "PID_FILE", pid_file)
    pid_file.write_text(str(2_147_483_647), encoding="utf-8")

    assert backend_manager.BackendManager().is_running() is False


class FakeProcess:
    """Stand-in for a spawned backend process."""

    def __init__(self, pid: int, alive: bool = True) -> None:
        self.pid = pid
        self._alive = alive

    def poll(self) -> int | None:
        """Return None while the fake process is alive."""
        return None if self._alive else 1


@pytest.fixture
def isolated_paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Point the manager at temporary PID, log, and lock files."""
    monkeypatch.setattr(backend_manager, "PID_FILE", tmp_path / "backend.pid")
    monkeypatch.setattr(backend_manager, "LOG_FILE", tmp_path / "backend.log")
    monkeypatch.setattr(backend_manager, "LOCK_FILE", tmp_path / "backend.lock")
    return tmp_path


@pytest.mark.parametrize("content", ["", "not-a-pid"])
def test_get_pid_returns_none_for_unusable_pid_file(
    isolated_paths: Path,
    content: str,
) -> None:
    """An empty or corrupt PID file yields no recorded PID."""
    (isolated_paths / "backend.pid").write_text(content, encoding="utf-8")

    assert backend_manager.BackendManager().get_pid() is None


def test_start_does_not_spawn_when_backend_is_healthy(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A healthy backend is reused instead of spawning a second one."""
    spawned: list[int] = []

    def fake_spawn() -> backend_manager.SpawnedProcess:
        spawned.append(1)
        return FakeProcess(pid=4242)

    monkeypatch.setattr(backend_manager, "probe_health", lambda: True)
    monkeypatch.setattr(backend_manager, "spawn_backend", fake_spawn)

    manager = backend_manager.BackendManager()

    assert manager.start(timeout=1.0) is True
    assert manager.started is False
    assert spawned == []


def test_start_spawns_backend_and_reports_started(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The backend is spawned once, recorded, and reported as started."""
    probe_calls = {"count": 0}
    spawned: list[int] = []

    def fake_probe() -> bool:
        probe_calls["count"] += 1
        return probe_calls["count"] >= 2

    def fake_spawn() -> backend_manager.SpawnedProcess:
        spawned.append(1)
        return FakeProcess(pid=4242)

    monkeypatch.setattr(backend_manager, "probe_health", fake_probe)
    monkeypatch.setattr(backend_manager, "spawn_backend", fake_spawn)
    monkeypatch.setattr(backend_manager, "port_is_listening", lambda port: False)

    manager = backend_manager.BackendManager()

    assert manager.start(timeout=1.0) is True
    assert manager.started is True
    assert len(spawned) == 1
    assert (isolated_paths / "backend.pid").read_text(encoding="utf-8").strip() == "4242"


def test_start_fails_when_backend_never_becomes_healthy(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A backend that never answers health checks is reported as failed."""
    monkeypatch.setattr(backend_manager, "probe_health", lambda: False)
    monkeypatch.setattr(backend_manager, "spawn_backend", lambda: FakeProcess(pid=4242))
    monkeypatch.setattr(backend_manager, "port_is_listening", lambda port: False)

    manager = backend_manager.BackendManager()

    assert manager.start(timeout=0.05) is False
    assert manager.started is True
    assert manager.start_payload()["healthy"] is False


def test_status_json_reports_the_documented_shape(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """The JSON status command emits one parseable line with the documented keys."""
    (isolated_paths / "backend.pid").write_text(str(os.getpid()), encoding="utf-8")
    monkeypatch.setattr(backend_manager, "probe_health", lambda: False)

    exit_code = backend_manager.main(["status", "--json"])

    captured = capsys.readouterr()
    assert len(captured.out.strip().splitlines()) == 1
    assert json.loads(captured.out) == {
        "running": True,
        "healthy": False,
        "pid": os.getpid(),
    }
    assert exit_code == 1


def test_status_json_never_reports_a_dead_pid(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """A stale PID file never leaks a dead PID into the status payload."""
    (isolated_paths / "backend.pid").write_text("2147483647", encoding="utf-8")
    monkeypatch.setattr(backend_manager, "probe_health", lambda: False)

    exit_code = backend_manager.main(["status", "--json"])

    captured = capsys.readouterr()
    assert json.loads(captured.out) == {
        "running": False,
        "healthy": False,
        "pid": None,
    }
    assert exit_code == 1


@pytest.mark.parametrize("platform", ["win32", "linux"])
def test_stop_only_kills_the_recorded_pid(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
    platform: str,
) -> None:
    """Stop targets the recorded backend using the platform's termination path."""
    recorded_pid = os.getpid()
    process_group = recorded_pid + 1
    pid_file = isolated_paths / "backend.pid"
    pid_file.write_text(str(recorded_pid), encoding="utf-8")
    kill_commands: list[list[str]] = []
    group_lookups: list[int] = []
    group_signals: list[tuple[int, int]] = []

    def fake_run(
        command: list[str],
        *args: object,
        **kwargs: object,
    ) -> subprocess.CompletedProcess[str]:
        kill_commands.append(list(command))
        return subprocess.CompletedProcess(command, 0, "", "")

    def fake_getpgid(pid: int) -> int:
        group_lookups.append(pid)
        return process_group

    def fake_killpg(group: int, signum: int) -> None:
        group_signals.append((group, signum))

    monkeypatch.setattr(
        backend_manager, "sys", SimpleNamespace(platform=platform, stdout=sys.stdout, stderr=sys.stderr)
    )
    monkeypatch.setattr(backend_manager.subprocess, "run", fake_run)
    monkeypatch.setattr(backend_manager.os, "getpgid", fake_getpgid, raising=False)
    monkeypatch.setattr(backend_manager.os, "killpg", fake_killpg, raising=False)
    monkeypatch.setattr(backend_manager, "is_backend_process", lambda pid: True)
    monkeypatch.setattr(
        backend_manager,
        "wait_for_exit",
        lambda pid, timeout=5.0, interval=0.5: True,
    )

    manager = backend_manager.BackendManager()

    assert manager.stop() is True
    if platform == "win32":
        assert kill_commands == [[*backend_manager.TASKKILL_TREE_COMMAND, str(recorded_pid)]]
        assert group_lookups == []
        assert group_signals == []
    else:
        assert kill_commands == []
        assert group_lookups == [recorded_pid]
        assert group_signals == [(process_group, signal.SIGTERM)]
    assert not pid_file.exists()


def test_stop_refuses_to_kill_a_recycled_pid(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A PID that is no longer this project's backend is never killed."""
    recorded_pid = os.getpid()
    pid_file = isolated_paths / "backend.pid"
    pid_file.write_text(str(recorded_pid), encoding="utf-8")
    kill_commands: list[list[str]] = []

    def fake_run(
        command: list[str],
        *args: object,
        **kwargs: object,
    ) -> subprocess.CompletedProcess[str]:
        kill_commands.append(list(command))
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(backend_manager.subprocess, "run", fake_run)
    monkeypatch.setattr(backend_manager, "is_backend_process", lambda pid: False)

    manager = backend_manager.BackendManager()

    assert manager.stop() is False
    assert kill_commands == []
    assert pid_file.exists()


def test_concurrent_starts_spawn_a_single_backend(
    isolated_paths: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Two starts that overlap in time produce exactly one backend."""
    import threading

    spawned: list[int] = []
    first_start_holds_lock = threading.Event()
    second_start_attempted = threading.Event()
    backend_is_healthy = threading.Event()

    def fake_probe() -> bool:
        return backend_is_healthy.is_set()

    def fake_spawn() -> backend_manager.SpawnedProcess:
        spawned.append(1)
        return FakeProcess(pid=4242)

    def fake_wait_for_health(*args: object, **kwargs: object) -> bool:
        first_start_holds_lock.set()
        assert second_start_attempted.wait(timeout=5.0)
        backend_is_healthy.set()
        return True

    monkeypatch.setattr(backend_manager, "probe_health", fake_probe)
    monkeypatch.setattr(backend_manager, "spawn_backend", fake_spawn)
    monkeypatch.setattr(backend_manager, "port_is_listening", lambda port: False)
    monkeypatch.setattr(backend_manager, "wait_for_health", fake_wait_for_health)

    first = backend_manager.BackendManager()
    second = backend_manager.BackendManager()
    results: dict[str, bool] = {}

    def run_first() -> None:
        results["first"] = first.start(timeout=1.0)

    def run_second() -> None:
        second_start_attempted.set()
        results["second"] = second.start(timeout=1.0)

    first_thread = threading.Thread(target=run_first)
    second_thread = threading.Thread(target=run_second)
    first_thread.start()
    first_start_holds_lock.wait(timeout=5.0)
    second_thread.start()
    first_thread.join(timeout=10.0)
    second_thread.join(timeout=10.0)

    assert results.get("first") is True
    assert results.get("second") is True
    assert len(spawned) == 1
