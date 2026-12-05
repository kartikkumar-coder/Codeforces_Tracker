"""OS, process, and health primitives for the FastAPI backend lifecycle manager.

Every helper receives the paths, deadlines, and callbacks it needs as explicit
arguments, so the policy layer in ``backend_manager`` stays the single owner of
paths, defaults, and behaviour.
"""

import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import BinaryIO, Final, Optional, Protocol

LOCK_POLL_INTERVAL: Final = 0.1
COMMAND_LINE_TIMEOUT: Final = 4.0
TASKKILL_COMMAND: Final = ("taskkill", "/F", "/PID")
TASKKILL_TREE_COMMAND: Final = ("taskkill", "/F", "/T", "/PID")


class SpawnedProcess(Protocol):
    """Minimal process surface the manager relies on."""

    pid: int

    def poll(self) -> int | None:
        """Return the exit code once the process exited, otherwise None."""


def process_is_alive(pid: int) -> bool:
    """Return True when the given PID identifies a live process."""
    if pid <= 0:
        return False

    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        process_query_limited_information = 0x1000
        still_active = 259
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        kernel32.GetExitCodeProcess.restype = wintypes.BOOL
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel32.CloseHandle.restype = wintypes.BOOL

        handle = kernel32.OpenProcess(process_query_limited_information, False, pid)
        if not handle:
            return False
        try:
            exit_code = wintypes.DWORD()
            if not kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code)):
                return False
            return exit_code.value == still_active
        finally:
            kernel32.CloseHandle(handle)

    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except (OSError, OverflowError):
        return False
    return True


def _process_command_line(pid: int) -> Optional[str]:
    """Return the command line of a live process, or None when it cannot be read."""
    if sys.platform == "win32":
        try:
            result = subprocess.run(
                [
                    "powershell",
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    f"(Get-CimInstance Win32_Process -Filter 'ProcessId={pid}').CommandLine",
                ],
                capture_output=True,
                text=True,
                check=False,
                timeout=COMMAND_LINE_TIMEOUT,
            )
        except (OSError, subprocess.SubprocessError):
            return None
        if result.returncode != 0:
            return None
        return result.stdout.strip() or None
    try:
        raw = Path(f"/proc/{pid}/cmdline").read_bytes()
    except OSError:
        return None
    return " ".join(part for part in raw.decode("utf-8", "replace").split("\0") if part)


def is_backend_process(pid: int, marker: Optional[str] = None) -> bool:
    """Confirm the recorded PID is still the project's own backend process.

    The image name alone is not enough: the operating system can recycle a PID for an
    unrelated Python process, and killing that would be a destructive mistake.
    """
    command_line = _process_command_line(pid)
    if command_line is None:
        return False
    if marker is not None and marker not in command_line:
        return False
    return "main.py" in command_line


def port_is_listening(port: int, timeout: float = 1.0) -> bool:
    """Return True when a TCP connection to the local port is accepted."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe_socket:
        probe_socket.settimeout(timeout)
        try:
            probe_socket.connect(("127.0.0.1", port))
        except OSError:
            return False
    return True


def write_pid(pid_file: Path, pid: int) -> None:
    """Write the PID file atomically so a crash cannot leave a half-written file."""
    temp_path = pid_file.with_name(pid_file.name + ".tmp")
    temp_path.write_text(str(pid), encoding="utf-8")
    os.replace(temp_path, pid_file)


def wait_for_exit(pid: int, timeout: float = 5.0, interval: float = 0.5) -> bool:
    """Wait until the given PID is no longer alive."""
    deadline = time.monotonic() + timeout
    while True:
        if not process_is_alive(pid):
            return True
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        time.sleep(min(interval, remaining))


def spawn_backend_process(
    python_exe: Path,
    main_py: Path,
    project_dir: Path,
    log_file: Path,
) -> SpawnedProcess:
    """Launch the detached FastAPI backend process."""
    (project_dir / "data").mkdir(exist_ok=True)
    command = [str(python_exe), str(main_py)]
    with open(log_file, "a", encoding="utf-8") as log_handle:
        if sys.platform == "win32":
            create_new_process_group = 0x00000200
            detached_process = 0x00000008
            creation_flags = create_new_process_group | detached_process
            return subprocess.Popen(
                command,
                cwd=str(project_dir),
                stdout=log_handle,
                stderr=subprocess.STDOUT,
                creationflags=creation_flags,
            )
        return subprocess.Popen(
            command,
            cwd=str(project_dir),
            stdout=log_handle,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )


def _lock_handle(handle: BinaryIO) -> None:
    """Take an exclusive OS-level lock on the lock file."""
    handle.seek(0, os.SEEK_END)
    if handle.tell() == 0:
        handle.write(b"\0")
        handle.flush()
    handle.seek(0)
    if sys.platform == "win32":
        import msvcrt

        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        return
    import fcntl

    fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)


def _unlock_handle(handle: BinaryIO) -> None:
    """Release the OS-level lock on the lock file."""
    handle.seek(0)
    if sys.platform == "win32":
        import msvcrt

        msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
        return
    import fcntl

    fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


@contextmanager
def start_lock(lock_file: Path, timeout: float = 120.0) -> Iterator[None]:
    """Hold the cross-process start lock for the duration of the context."""
    lock_file.parent.mkdir(parents=True, exist_ok=True)
    handle = open(lock_file, "a+b")
    try:
        deadline = time.monotonic() + timeout
        while True:
            try:
                _lock_handle(handle)
                break
            except OSError:
                if time.monotonic() >= deadline:
                    raise TimeoutError(
                        f"Could not acquire the backend start lock within {timeout:g}s"
                    ) from None
                time.sleep(LOCK_POLL_INTERVAL)
        try:
            yield
        finally:
            _unlock_handle(handle)
    finally:
        handle.close()


def _parse_port(raw: str) -> int | None:
    """Parse a port value, returning None when it is not a usable TCP port."""
    try:
        port = int(raw)
    except ValueError:
        return None
    return port if 0 < port < 65536 else None


def resolve_port(environment_value: str, env_file: Path, default: int) -> int:
    """Return the configured backend port, preferring the environment over the .env file."""
    environment_port = _parse_port(environment_value)
    if environment_port is not None:
        return environment_port
    try:
        raw = env_file.read_text(encoding="utf-8")
    except FileNotFoundError:
        return default
    except OSError as error:
        print(f"[backend] Could not read {env_file}: {error}; using port {default}")
        return default
    for line in raw.splitlines():
        key, separator, value = line.partition("=")
        if separator and key.strip() == "PORT":
            file_port = _parse_port(value.strip())
            return file_port if file_port is not None else default
    return default


def probe_health_url(url: str, timeout: float) -> bool:
    """Return True when the backend health endpoint answers with HTTP 200."""
    try:
        with urllib.request.urlopen(url, timeout=timeout) as response:
            return response.status == 200
    except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError):
        return False


def log_line(msg: str) -> str:
    """Format a timestamped log line."""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    return f"[{timestamp}] {msg}"


def append_log(log_file: Path, line: str) -> None:
    """Append a line to the log file."""
    with open(log_file, "a", encoding="utf-8") as handle:
        handle.write(line + "\n")


def wait_for_health(
    probe: Callable[[], bool],
    timeout: float,
    interval: float,
    alive: Callable[[], bool] | None,
) -> bool:
    """Poll the health probe until it succeeds, the deadline passes, or the process dies."""
    deadline = time.monotonic() + timeout
    while True:
        if probe():
            return True
        if alive is not None and not alive():
            return False
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        time.sleep(min(interval, remaining))
