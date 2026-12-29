"""Worker log formatting omits potentially sensitive application messages."""
import logging

from backend.utils import WorkerLogFormatter


def test_worker_logs_keep_only_safe_operational_payloads() -> None:
    formatter = WorkerLogFormatter()
    private = logging.LogRecord("backend.services.upstream", logging.ERROR, "", 0,
                                "Private response %s", ("private-handle",), None)
    assert formatter.format(private) == "backend.services.upstream ERROR"
    event = logging.LogRecord("cf_tracker.operations", logging.INFO, "", 0,
                              '{"event":"notification_job","outcome":"complete"}', (), None)
    assert formatter.format(event) == '{"event":"notification_job","outcome":"complete"}'
