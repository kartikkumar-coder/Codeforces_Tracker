"""Backend utility functions."""
import logging
import sys
import time
from typing import Optional

from backend.config import get_settings


class WorkerLogFormatter(logging.Formatter):
    """Keep operational events and omit application message and exception data."""

    def format(self, record: logging.LogRecord) -> str:
        if record.name == "cf_tracker.operations":
            return record.getMessage()
        return f"{record.name} {record.levelname}"


def setup_logging() -> None:
    """Configure application logging."""
    settings = get_settings()

    # Configure root logger
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper()),
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
        handlers=[
            logging.StreamHandler(sys.stdout),
        ],
    )

    # Configure specific loggers
    logging.getLogger("uvicorn").setLevel(logging.INFO)
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)

    if sys.platform == "emscripten":
        # Persist only bounded operational messages in Worker logs.
        logging.getLogger("cf_tracker.operations").setLevel(logging.INFO)
        for handler in logging.getLogger().handlers:
            handler.setLevel(logging.INFO)
            handler.setFormatter(WorkerLogFormatter())
            handler.addFilter(lambda record: record.name == "cf_tracker.operations" or record.levelno >= logging.WARNING)
        return

    # Add file handler if log_file is configured
    if settings.log_file:
        file_handler = logging.FileHandler(settings.log_file)
        file_handler.setFormatter(
            logging.Formatter(
                "%(asctime)s - %(name)s - %(levelname)s - %(message)s"
            )
        )
        logging.getLogger().addHandler(file_handler)


def get_logger(name: str) -> logging.Logger:
    """Get a logger instance with the given name."""
    return logging.getLogger(name)


def format_timedelta(seconds: float) -> str:
    """Format timedelta as human-readable string."""
    if seconds < 60:
        return f"{seconds:.1f}s"
    elif seconds < 3600:
        return f"{seconds / 60:.1f}m"
    elif seconds < 86400:
        return f"{seconds / 3600:.1f}h"
    else:
        return f"{seconds / 86400:.1f}d"


class Timer:
    """Context manager for timing operations."""

    def __init__(self, name: str, logger: Optional[logging.Logger] = None):
        self.name = name
        self.logger = logger or logging.getLogger(__name__)
        self.start_time = 0

    def __enter__(self):
        self.start_time = time.perf_counter()
        return self

    def __exit__(self, *args):
        elapsed = time.perf_counter() - self.start_time
        self.logger.debug(f"{self.name} took {elapsed:.3f}s")