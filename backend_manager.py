#!/usr/bin/env python3
"""FastAPI backend lifecycle manager with a machine-readable CLI contract.

    python backend_manager.py status [--json]
    python backend_manager.py start  [--json] [--timeout SECONDS]
    python backend_manager.py stop   [--json]
    python backend_manager.py restart | monitor | logs
"""

import argparse
import json
import os
import signal
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Final, TypedDict

import backend_lifecycle
from backend_lifecycle import SpawnedProcess, TASKKILL_COMMAND, TASKKILL_TREE_COMMAND

PROJECT_DIR: Final = Path(__file__).parent.absolute()
VENV_PYTHON: Final = PROJECT_DIR / "venv" / "Scripts" / "python.exe"
MAIN_PY: Final = PROJECT_DIR / "main.py"
LOG_FILE: Final = PROJECT_DIR / "backend.log"
PID_FILE: Final = PROJECT_DIR / "backend.pid"
LOCK_FILE: Final = PROJECT_DIR / "backend.lock"
ENV_FILE: Final = PROJECT_DIR / ".env"

DEFAULT_PORT: Final = 8000
DEFAULT_START_TIMEOUT: Final = 60.0
HEALTH_POLL_INTERVAL: Final = 0.5
HEALTH_PROBE_TIMEOUT: Final = 2.0
LOCK_TIMEOUT: Final = 120.0
LOCK_POLL_INTERVAL: Final = 0.1
STOP_TIMEOUT: Final = 5.0


class StatusPayload(TypedDict):
    """Machine-readable status contract consumed by tooling."""

    running: bool
    healthy: bool
    pid: int | None


class StartPayload(StatusPayload):
    """Machine-readable start result contract."""

    started: bool


class StopPayload(StatusPayload):
    """Machine-readable stop result contract."""

    stopped: bool


def get_port() -> int:
    """Return the configured backend port, preferring the environment over the .env file."""
    return backend_lifecycle.resolve_port(os.environ.get("PORT", ""), ENV_FILE, DEFAULT_PORT)


def health_url() -> str:
    """Return the health endpoint URL of the configured backend port."""
    return f"http://127.0.0.1:{get_port()}/health"


def probe_health(timeout: float = HEALTH_PROBE_TIMEOUT) -> bool:
    """Return True when the backend health endpoint answers with HTTP 200."""
    return backend_lifecycle.probe_health_url(health_url(), timeout)


def wait_for_health(timeout: float, interval: float = HEALTH_POLL_INTERVAL,
                    alive: Callable[[], bool] | None = None) -> bool:
    """Poll the health probe until it succeeds, the deadline passes, or the process dies."""
    return backend_lifecycle.wait_for_health(probe_health, timeout, interval, alive)


def port_is_listening(port: int, timeout: float = 1.0) -> bool:
    """Return True when a TCP connection to the local port is accepted."""
    return backend_lifecycle.port_is_listening(port, timeout)


def is_backend_process(pid: int) -> bool:
    """Confirm the recorded PID is this project's own backend process."""
    return backend_lifecycle.is_backend_process(pid, str(MAIN_PY))


def spawn_backend() -> SpawnedProcess:
    """Launch the detached FastAPI backend process."""
    return backend_lifecycle.spawn_backend_process(VENV_PYTHON, MAIN_PY, PROJECT_DIR, LOG_FILE)


def wait_for_exit(pid: int, timeout: float = STOP_TIMEOUT, interval: float = 0.5) -> bool:
    """Wait until the given PID is no longer alive."""
    return backend_lifecycle.wait_for_exit(pid, timeout, interval)


class BackendManager:
    """Owns the FastAPI backend lifecycle for this project."""

    def __init__(self, json_mode: bool = False) -> None:
        self.process: SpawnedProcess | None = None
        self.running = False
        self.started = False
        self.healthy = False
        self.json_mode = json_mode

    def log(self, msg: str) -> None:
        """Write a timestamped line to the log file and the active console stream."""
        line = backend_lifecycle.log_line(msg)
        print(line, file=sys.stderr if self.json_mode else sys.stdout)
        backend_lifecycle.append_log(LOG_FILE, line)

    def is_running(self) -> bool:
        """Return True when the PID recorded in the PID file identifies a live process."""
        pid = self.get_pid()
        return pid is not None and backend_lifecycle.process_is_alive(pid)

    def get_pid(self) -> int | None:
        """Return the recorded PID, or None when the PID file is missing or corrupt."""
        try:
            pid = int(PID_FILE.read_text(encoding="utf-8").strip())
        except (OSError, ValueError):
            return None
        return pid if pid > 0 else None

    def _live_pid(self) -> tuple[bool, int | None]:
        """Return whether the recorded process is alive and its PID when it is."""
        running = self.is_running()
        return running, self.get_pid() if running else None

    def status_payload(self) -> StatusPayload:
        """Return the current machine-readable backend status."""
        healthy, (running, pid) = probe_health(), self._live_pid()
        return {"running": running, "healthy": healthy, "pid": pid}

    def start_payload(self) -> StartPayload:
        """Return the machine-readable result of the last start attempt."""
        running, pid = self._live_pid()
        return {"running": running, "healthy": self.healthy, "pid": pid, "started": self.started}

    def stop_payload(self, stopped: bool) -> StopPayload:
        """Return the machine-readable result of the last stop attempt."""
        healthy, (running, pid) = probe_health(), self._live_pid()
        return {"running": running, "healthy": healthy, "pid": pid, "stopped": stopped}

    def _remove_pid_file(self) -> bool:
        """Remove the PID file, reporting whether it is gone."""
        try:
            PID_FILE.unlink(missing_ok=True)
        except OSError as error:
            self.log(f"Failed to remove the PID file: {error}")
            return False
        return True

    def _is_our_backend(self, pid: int) -> bool:
        """Confirm the PID is this project's own backend process."""
        try:
            return is_backend_process(pid)
        except (OSError, subprocess.SubprocessError) as error:
            self.log(f"Could not verify PID {pid}: {error}")
            return False

    def _kill_backend_process(self, pid: int) -> bool:
        """Stop a process that is confirmed to be this project's backend."""
        if sys.platform == "win32":
            subprocess.run([*TASKKILL_TREE_COMMAND, str(pid)], capture_output=True, check=False)
        else:
            os.killpg(os.getpgid(pid), signal.SIGTERM)
        return wait_for_exit(pid)

    def _start_locked(self, timeout: float) -> bool:
        """Run the start critical section while the cross-process lock is held."""
        if probe_health():
            self.log("Backend already running and healthy")
            self.healthy = True
            return True

        recorded_pid = self.get_pid()
        if recorded_pid is not None and self.is_running():
            self.log(f"Backend process alive (PID: {recorded_pid}) but not healthy yet")
            if wait_for_health(timeout, alive=self.is_running):
                self.log("Backend verified healthy")
                self.healthy = True
                return True
            if self.is_running():
                if self._is_our_backend(recorded_pid):
                    self.log(f"Backend never became healthy; stopping PID {recorded_pid}")
                    self._kill_backend_process(recorded_pid)
                else:
                    self.log(
                        f"PID {recorded_pid} is not this project's backend; leaving it alone"
                    )
                    return False
                self._remove_pid_file()
            else:
                self.log("Recorded backend process died; starting a new one")

        port = get_port()
        if port_is_listening(port):
            self.log(
                f"Port {port} accepts connections but /health does not answer; refusing to start")
            return False

        self.log("Starting FastAPI backend...")
        try:
            process = spawn_backend()
        except (OSError, subprocess.SubprocessError) as error:
            self.log(f"Failed to start backend: {error}")
            return False

        self.process = process
        try:
            backend_lifecycle.write_pid(PID_FILE, process.pid)
        except OSError as error:
            self.log(f"Failed to write the PID file: {error}")
            self._kill_backend_process(process.pid)
            return False

        self.started = True
        self.log(f"Backend started with PID: {process.pid}")

        if wait_for_health(timeout, alive=lambda: process.poll() is None):
            self.log("Backend verified healthy")
            self.healthy = True
            return True
        self.log(f"Backend did not become healthy within {timeout:g}s (PID: {process.pid})")
        return False

    def start(self, timeout: float = DEFAULT_START_TIMEOUT) -> bool:
        """Start the backend when needed and wait until it answers health checks."""
        self.started = False
        self.healthy = False
        try:
            with backend_lifecycle.start_lock(LOCK_FILE, LOCK_TIMEOUT):
                return self._start_locked(timeout)
        except (TimeoutError, OSError) as error:
            self.log(f"Failed to start backend: {error}")
            return False

    def stop(self) -> bool:
        """Stop the recorded backend process and remove the PID file."""
        pid = self.get_pid()
        if pid is None:
            self.log("Backend not running")
            return self._remove_pid_file()
        if not self.is_running():
            self.log(f"Backend not running (stale PID {pid} removed)")
            return self._remove_pid_file()
        if not self._is_our_backend(pid):
            self.log(
                f"Refusing to kill PID {pid}: it is not this project's backend process")
            return False

        self.log(f"Stopping backend (PID: {pid})...")
        try:
            if sys.platform == "win32":
                subprocess.run([*TASKKILL_TREE_COMMAND, str(pid)], capture_output=True, check=False)
            else:
                os.killpg(os.getpgid(pid), signal.SIGTERM)
        except OSError as error:
            self.log(f"Error stopping backend: {error}")
            return False

        if not wait_for_exit(pid):
            self.log("Force killing...")
            try:
                if sys.platform == "win32":
                    subprocess.run([*TASKKILL_COMMAND, str(pid)], capture_output=True, check=False)
                else:
                    os.killpg(os.getpgid(pid), signal.SIGKILL)
            except OSError as error:
                self.log(f"Error stopping backend: {error}")
                return False

        if not self._remove_pid_file():
            return False
        self.log("Backend stopped")
        return True

    def restart(self) -> bool:
        """Stop the backend and start it again."""
        self.log("Restarting backend...")
        self.stop()
        time.sleep(1)
        return self.start()

    def monitor(self, check_interval: int = 10) -> None:
        """Keep the backend running, restarting it when the recorded process dies."""
        self.log("Starting backend monitor (auto-restart enabled)...")
        self.running = True

        if not self.start():
            self.log("Initial start failed")
            return

        try:
            while self.running:
                time.sleep(check_interval)
                if not self.is_running():
                    self.log("Backend died! Auto-restarting...")
                    self.start()
        except KeyboardInterrupt:
            self.log("Monitor stopped by user")
        finally:
            self.running = False


def format_status(payload: StatusPayload) -> str:
    """Render the human-readable status line."""
    if payload["running"]:
        health = "healthy" if payload["healthy"] else "unhealthy"
        return f"Backend RUNNING (PID: {payload['pid']}, health: {health})"
    return "Backend STOPPED"


def build_parser() -> argparse.ArgumentParser:
    """Build the argument parser for the backend manager CLI."""
    parser = argparse.ArgumentParser(
        prog="backend_manager.py", description="Manage the FastAPI backend lifecycle.")
    parser.set_defaults(as_json=False)
    commands = parser.add_subparsers(dest="command", required=True)

    status_command = commands.add_parser("status", help="Report the backend status")
    status_command.add_argument("--json", dest="as_json", action="store_true")

    start_command = commands.add_parser("start", help="Start the backend and wait for health")
    start_command.add_argument("--json", dest="as_json", action="store_true")
    start_command.add_argument(
        "--timeout", dest="timeout", type=float, default=DEFAULT_START_TIMEOUT,
        help="Seconds to wait for the health check to succeed")

    stop_command = commands.add_parser("stop", help="Stop the recorded backend process")
    stop_command.add_argument("--json", dest="as_json", action="store_true")

    commands.add_parser("restart", help="Restart the backend")
    commands.add_parser("monitor", help="Keep the backend running")
    commands.add_parser("logs", help="Print the backend log")
    return parser


def _report(payload: StatusPayload, success: bool, as_json: bool) -> int:
    """Print the JSON payload when requested and map success onto the exit code."""
    if as_json:
        print(json.dumps(payload))
    return 0 if success else 1


def main(argv: list[str] | None = None) -> int:
    """Run the backend manager CLI and return its exit code."""
    args = build_parser().parse_args(argv)
    manager = BackendManager(json_mode=args.as_json)
    command = args.command

    if command == "status":
        payload = manager.status_payload()
        print(json.dumps(payload) if args.as_json else format_status(payload))
        return 0 if payload["healthy"] else 1

    if command == "start":
        success = manager.start(timeout=max(0.0, args.timeout))
        return _report(manager.start_payload(), success, args.as_json)

    if command == "stop":
        success = manager.stop()
        return _report(manager.stop_payload(success), success, args.as_json)

    if command == "restart":
        return 0 if manager.restart() else 1

    if command == "monitor":
        manager.monitor()
        return 0

    if command == "logs":
        print(LOG_FILE.read_text(encoding="utf-8") if LOG_FILE.exists() else "No logs yet")
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
