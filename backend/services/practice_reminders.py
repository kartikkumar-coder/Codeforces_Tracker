"""Local-time scheduling for opt-in, in-app weekly practice reminders."""
from __future__ import annotations

import re
import sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def local_datetime(timestamp: float, zone: str) -> datetime:
    """Resolve an IANA zone at the instant being checked, including DST."""
    if not re.fullmatch(r"[A-Za-z0-9_+-]+(?:/[A-Za-z0-9_+-]+)*", zone) or len(zone) > 64:
        raise ValueError("Invalid time zone.")
    if zone == "UTC":
        return datetime.fromtimestamp(timestamp, timezone.utc)
    if sys.platform == "emscripten":
        from js import Date, Intl, Object  # type: ignore[import-not-found]
        from pyodide.ffi import to_js  # type: ignore[import-not-found]

        options = to_js({"timeZone": zone, "year": "numeric", "month": "2-digit", "day": "2-digit",
                         "hour": "2-digit", "minute": "2-digit", "second": "2-digit", "hourCycle": "h23"},
                        dict_converter=Object.fromEntries)
        try:
            formatted = Intl.DateTimeFormat.new("sv-SE", options).format(Date.new(timestamp * 1000))
            return datetime.fromisoformat(str(formatted))
        except Exception as exc:
            raise ValueError("Invalid time zone.") from exc
    try:
        return datetime.fromtimestamp(timestamp, timezone.utc).astimezone(ZoneInfo(zone))
    except (ValueError, ZoneInfoNotFoundError) as exc:
        raise ValueError("Invalid time zone.") from exc


def practice_reminder_key(timestamp: float, zone: str, hour: int, quiet_start: int, quiet_end: int) -> str | None:
    """Return one stable key per local ISO week once the reminder is due."""
    local = local_datetime(timestamp, zone)
    if quiet_start != quiet_end:
        quiet = (quiet_start <= local.hour < quiet_end if quiet_start < quiet_end
                 else local.hour >= quiet_start or local.hour < quiet_end)
        if quiet:
            return None
    if local.weekday() == 0 and local.hour < hour:
        return None
    return local.strftime("practice:%G-W%V")
