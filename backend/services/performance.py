"""Consent-based, anonymous performance histograms without user identifiers."""
from __future__ import annotations

import secrets
import sys
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.config import get_settings
from backend.storage import D1Database, Database, SqliteDatabase, Statement

Route = Literal["home", "practice", "overview", "solving", "consistency", "activity",
                "problems", "solve", "contests", "friends", "settings", "pricing",
                "privacy", "support", "topics", "recovery"]
Device = Literal["small", "medium", "large"]
Metric = Literal["LCP", "INP", "CLS", "PRACTICE_READY", "PRACTICE_UNAVAILABLE",
                 "CATALOG_BYTES", "CATALOG_PARSE_MS", "CATALOG_REQUEST_MS",
                 "CATALOG_CACHE_CLIENT", "CATALOG_CACHE_SHARED", "CATALOG_CACHE_HIT",
                 "CATALOG_CACHE_MISS", "CATALOG_CACHE_STALE", "CATALOG_CACHE_UNKNOWN", "CATALOG_FAILURE"]
CATALOG_STATES = {"CATALOG_CACHE_CLIENT", "CATALOG_CACHE_SHARED", "CATALOG_CACHE_HIT",
                  "CATALOG_CACHE_MISS", "CATALOG_CACHE_STALE", "CATALOG_CACHE_UNKNOWN", "CATALOG_FAILURE"}
BOUNDS: dict[str, tuple[float, ...]] = {
    "LCP": (500, 1000, 1500, 2500, 4000, 8000, 16000, 60000),
    "INP": (100, 200, 500, 1000, 2000, 5000, 16000, 60000),
    "CLS": (0.01, 0.05, 0.1, 0.25, 0.5, 1, 5, 20),
    "PRACTICE_READY": (250, 500, 1000, 2000, 4000, 8000, 16000, 30000, 60000),
    "PRACTICE_UNAVAILABLE": (250, 500, 1000, 2000, 4000, 8000, 16000, 30000, 60000),
    "CATALOG_BYTES": (1024, 4096, 16384, 65536, 262144, 1048576, 4194304, 10000000),
    "CATALOG_PARSE_MS": (1, 2, 5, 10, 20, 50, 100, 250, 1000, 60000),
    "CATALOG_REQUEST_MS": (50, 100, 250, 500, 1000, 2000, 4000, 8000, 16000, 60000),
    **{name: (1,) for name in CATALOG_STATES},
}
DAILY_LIMIT = 1000
RETENTION_DAYS = 30
SCHEMA = (
    """CREATE TABLE IF NOT EXISTS performance_budgets (
       day INTEGER PRIMARY KEY, hits INTEGER NOT NULL, claim TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS performance_histograms (
       day INTEGER NOT NULL, route TEXT NOT NULL, device TEXT NOT NULL,
       metric TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL,
       PRIMARY KEY(day,route,device,metric,bucket))""",
)


class PerformanceSample(BaseModel):
    """Accept only coarse route/device labels and bounded numeric metrics."""
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    route: Route
    device: Device
    consent: Literal[True]
    task_consent: Literal[True] | None = None
    catalog_consent: Literal[True] | None = None
    metrics: dict[Metric, float] = Field(min_length=1, max_length=4)

    @model_validator(mode="after")
    def bounded_metrics(self) -> PerformanceSample:
        task_metrics = {"PRACTICE_READY", "PRACTICE_UNAVAILABLE"}.intersection(self.metrics)
        if task_metrics and (self.route != "practice" or len(self.metrics) != 1 or self.task_consent is not True):
            raise ValueError("Practice task metrics require separate consent and a single Practice outcome.")
        if not task_metrics and self.task_consent is not None:
            raise ValueError("Task consent is only valid for a Practice task sample.")
        catalog_metrics = {name for name in self.metrics if name.startswith("CATALOG_")}
        if catalog_metrics:
            states = catalog_metrics & CATALOG_STATES
            if (self.route != "practice" or self.catalog_consent is not True or task_metrics
                    or len(catalog_metrics) != len(self.metrics) or len(states) != 1):
                raise ValueError("Catalog metrics require separate consent and one catalog state.")
            state = next(iter(states))
            if self.metrics[state] != 1 or (state in {"CATALOG_FAILURE", "CATALOG_CACHE_CLIENT", "CATALOG_CACHE_SHARED"}
                                           and len(catalog_metrics) != 1):
                raise ValueError("Invalid catalog state.")
        elif self.catalog_consent is not None:
            raise ValueError("Catalog consent is only valid for catalog samples.")
        if any(value < 0 or value > BOUNDS[name][-1] for name, value in self.metrics.items()):
            raise ValueError("Metric is outside the accepted range.")
        return self


class PerformanceService:
    def __init__(self, database: Database | None = None) -> None:
        self.database = database if database is not None else (
            D1Database() if sys.platform == "emscripten" else SqliteDatabase(get_settings().db_path)
        )
        self._ready = False

    async def init_db(self) -> None:
        if not self._ready:
            await self.database.init_schema(SCHEMA)
            self._ready = True

    async def record(self, sample: PerformanceSample, day: int) -> bool:
        await self.init_db()
        claim = secrets.token_hex(16)
        statements = [Statement(
            """INSERT INTO performance_budgets(day,hits,claim) VALUES (?,1,?)
               ON CONFLICT(day) DO UPDATE SET hits=hits+1,claim=excluded.claim WHERE hits<?""",
            (day, claim, DAILY_LIMIT),
        )]
        for name, value in sample.metrics.items():
            bucket = next(i for i, upper in enumerate(BOUNDS[name]) if value <= upper)
            statements.append(Statement(
                """INSERT INTO performance_histograms(day,route,device,metric,bucket,count)
                   SELECT ?,?,?,?, ?,1 FROM performance_budgets WHERE day=? AND claim=?
                   ON CONFLICT(day,route,device,metric,bucket) DO UPDATE SET count=count+1""",
                (day, sample.route, sample.device, name, bucket, day, claim),
            ))
        results = await self.database.batch(statements)
        return results[0].rowcount > 0

    async def prune(self, day: int) -> None:
        await self.init_db()
        await self.database.execute(
            """DELETE FROM performance_histograms WHERE rowid IN (
               SELECT rowid FROM performance_histograms WHERE day<? LIMIT 500)""",
            (day - RETENTION_DAYS,),
        )
        await self.database.execute("DELETE FROM performance_budgets WHERE day<?", (day - RETENTION_DAYS,))


performance_service = PerformanceService()
