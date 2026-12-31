"""Summarize a local, consented learner pilot from pseudonymous JSON Lines.

No network calls or participant-level output. Keep input outside the repository.
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
from collections import Counter
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

Segment = Literal["beginner", "returning", "experienced"]
Outcome = Literal["independent", "assisted", "failed", "missing"]
Task = Literal["find_next", "choose_target", "solve_review", "recover_unavailable", "return_and_data"]
Barrier = Literal["navigation", "accessibility", "data", "content", "other"]
Severity = Literal["low", "medium", "high"]
StudyGroup = Literal["control", "guided"]
TASKS: tuple[Task, ...] = ("find_next", "choose_target", "solve_review", "recover_unavailable", "return_and_data")
OUTCOMES: tuple[Outcome, ...] = ("independent", "assisted", "failed", "missing")


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class TaskResult(Record):
    outcome: Outcome
    seconds: float | None = Field(default=None, ge=0, le=14400)
    barrier: Barrier | None = None
    severity: Severity | None = None

    @model_validator(mode="after")
    def paired_barrier(self) -> TaskResult:
        if (self.barrier is None) != (self.severity is None):
            raise ValueError("Barrier and severity must be provided together.")
        if self.outcome == "missing" and self.seconds is not None:
            raise ValueError("Missing outcomes cannot have a duration.")
        return self


class TransferResult(Record):
    fresh: bool
    different_form: bool
    reviewed: bool
    delay_hours: float | None = Field(default=None, ge=0, le=8760)
    outcome: Outcome
    hint_revealed: bool | None = None
    seconds: float | None = Field(default=None, ge=0, le=31536000)
    hints_used: int | None = Field(default=None, ge=0, le=3)
    explanation: Literal["clear", "partial", "incorrect", "missing"] = "missing"

    @model_validator(mode="after")
    def consistent_hint(self) -> TransferResult:
        if self.outcome == "independent" and self.hint_revealed is not False:
            raise ValueError("Independent transfer requires no revealed hint.")
        if self.hints_used is not None and self.hint_revealed is not None and (self.hints_used > 0) != self.hint_revealed:
            raise ValueError("Hint count and hint exposure must agree.")
        if self.outcome == "missing" and self.seconds is not None:
            raise ValueError("Missing outcomes cannot have a duration.")
        return self


class OfferResult(Record):
    explains_use: Literal["yes", "partly", "no", "missing"]
    interest: Literal["interested", "unsure", "not_interested", "missing"]


class Participant(Record):
    code: str = Field(pattern=r"^[A-Z0-9]{4,12}$")
    consent: Literal["invited", "declined", "withdrawn", "consented"]
    segment: Segment | None = None
    study_group: StudyGroup | None = None
    tasks: dict[Task, TaskResult] = Field(default_factory=dict)
    transfer: TransferResult | None = None
    offer: OfferResult | None = None
    return_status: Literal["returned", "not_returned", "missing", "window_open"] | None = None

    @model_validator(mode="after")
    def require_consent(self) -> Participant:
        if self.consent == "consented" and self.segment is None:
            raise ValueError("Consenting participants need a segment.")
        if self.consent != "consented" and (self.segment or self.study_group or self.tasks or self.transfer or self.offer or self.return_status):
            raise ValueError("Only consenting participants may have observations.")
        return self


def load_records(path: Path) -> list[Participant]:
    """Reject malformed records without including input or participant codes in errors."""
    records: list[Participant] = []
    seen: set[str] = set()
    with path.open(encoding="utf-8-sig") as source:
        for line_number, line in enumerate(source, 1):
            if not line.strip():
                continue
            try:
                record = Participant.model_validate_json(line)
            except (ValidationError, ValueError):
                raise ValueError(f"Invalid pilot record on line {line_number}.") from None
            if record.code in seen:
                raise ValueError(f"Duplicate pilot code on line {line_number}.")
            seen.add(record.code)
            records.append(record)
    return records


def summarize_group(records: list[Participant], minimum_delay_hours: float) -> dict:
    """Summarize only consenting participants. Missing observations stay in denominators."""
    tasks = {}
    for task in TASKS:
        outcomes = Counter({outcome: 0 for outcome in OUTCOMES})
        barriers: Counter[str] = Counter()
        times = []
        for participant in records:
            result = participant.tasks.get(task)
            outcomes[result.outcome if result else "missing"] += 1
            if result and result.seconds is not None:
                times.append(result.seconds)
            if result and result.barrier and result.severity:
                barriers[f"{result.barrier}/{result.severity}"] += 1
        tasks[task] = {"eligible": len(records), "outcomes": dict(outcomes),
                       "timed": len(times), "median_seconds": statistics.median(times) if times else None,
                       "barriers": dict(sorted(barriers.items()))}
    transfers = [p.transfer for p in records if p.transfer is not None]
    transfer_outcomes = Counter({outcome: 0 for outcome in OUTCOMES})
    explanations: Counter[str] = Counter()
    hint_counts: Counter[str] = Counter({"none": 0, "one": 0, "two": 0, "three": 0, "unknown": 0})
    times = []
    qualified = 0
    for transfer_result in transfers:
        assert transfer_result is not None
        transfer_outcomes[transfer_result.outcome] += 1
        explanations[transfer_result.explanation] += 1
        hint_counts[(["none", "one", "two", "three"][transfer_result.hints_used]
                     if transfer_result.hints_used is not None else "unknown")] += 1
        if transfer_result.seconds is not None:
            times.append(transfer_result.seconds)
        if (transfer_result.fresh and transfer_result.different_form and transfer_result.reviewed and transfer_result.outcome == "independent"
                and transfer_result.delay_hours is not None and transfer_result.delay_hours >= minimum_delay_hours):
            qualified += 1
    offers = [p.offer for p in records if p.offer is not None]
    offer_use = Counter({"yes": 0, "partly": 0, "no": 0, "missing": 0})
    interest = Counter({"interested": 0, "unsure": 0, "not_interested": 0, "missing": 0})
    for offer in offers:
        assert offer is not None
        offer_use[offer.explains_use] += 1
        interest[offer.interest] += 1
    returns = Counter({"returned": 0, "not_returned": 0, "missing": 0, "window_open": 0, "not_tracked": 0})
    returns.update(p.return_status or "not_tracked" for p in records)
    return {
        "consented": len(records), "tasks": tasks, "days_7_to_14": dict(returns),
        "transfer": {"assigned": len(transfers), "not_assigned": len(records) - len(transfers),
                     "outcomes": dict(transfer_outcomes), "qualified_independent": qualified,
                     "timed": len(times), "median_seconds": statistics.median(times) if times else None,
                     "hints_used": dict(hint_counts),
                     "explanations": dict(sorted(explanations.items()))},
        "offer": {"shown": len(offers), "explains_use": dict(offer_use), "interest": dict(interest)},
    }


def summarize(records: list[Participant], minimum_delay_hours: float = 24) -> dict:
    if not 0 < minimum_delay_hours <= 8760:
        raise ValueError("Choose a positive delay of at most one year.")
    statuses = Counter({status: 0 for status in ("invited", "declined", "withdrawn", "consented")})
    statuses.update(record.consent for record in records)
    consenting = [record for record in records if record.consent == "consented"]
    segments = {}
    for segment in ("beginner", "returning", "experienced"):
        segments[segment] = summarize_group([record for record in consenting if record.segment == segment], minimum_delay_hours)
    result = {"invitation_records": len(records), "consent_status": dict(statuses),
            "minimum_delay_hours": minimum_delay_hours,
            "overall": summarize_group(consenting, minimum_delay_hours), "segments": segments}
    if any(record.study_group is not None for record in consenting):
        result["comparison"] = {
            "not_assigned": sum(record.study_group is None for record in consenting),
            "groups": {group: summarize_group([record for record in consenting if record.study_group == group], minimum_delay_hours)
                       for group in ("control", "guided")},
        }
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="Local JSON Lines file outside the repository")
    parser.add_argument("--minimum-delay-hours", type=float, default=24,
                        help="Predeclared minimum transfer delay, in hours (default 24)")
    args = parser.parse_args()
    if not 0 < args.minimum_delay_hours <= 8760:
        parser.error("The minimum delay must be positive and at most 8760 hours.")
    try:
        result = summarize(load_records(args.input), args.minimum_delay_hours)
    except (OSError, UnicodeError, ValueError):
        print("Cannot read or validate pilot input. Check the file and record format locally.", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
