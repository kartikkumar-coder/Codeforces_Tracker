"""Synthetic tests for the local learner-pilot report."""
import json
import subprocess
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from scripts.report_learner_pilot import Participant, load_records, summarize


def test_report_preserves_denominators_and_separates_transfer_and_interest(tmp_path: Path) -> None:
    rows = [
        {"code": "AAAA", "consent": "consented", "segment": "beginner",
         "tasks": {"find_next": {"outcome": "independent", "seconds": 25},
                   "choose_target": {"outcome": "assisted", "seconds": 45,
                                     "barrier": "navigation", "severity": "high"}},
         "transfer": {"fresh": True, "different_form": True, "reviewed": True, "delay_hours": 48,
                      "outcome": "independent", "hint_revealed": False, "explanation": "clear"},
         "offer": {"explains_use": "yes", "interest": "unsure"}, "return_status": "returned"},
        {"code": "BBBB", "consent": "consented", "segment": "returning",
         "tasks": {"find_next": {"outcome": "failed", "seconds": 60}},
         "transfer": {"fresh": True, "different_form": True, "reviewed": True, "delay_hours": 2,
                      "outcome": "independent", "hint_revealed": False},
         "offer": {"explains_use": "missing", "interest": "missing"}, "return_status": "window_open"},
        {"code": "CCCC", "consent": "consented", "segment": "experienced"},
        {"code": "DDDD", "consent": "declined"},
        {"code": "EEEE", "consent": "withdrawn"},
        {"code": "FFFF", "consent": "invited"},
    ]
    path = tmp_path / "pilot.jsonl"
    path.write_text("\n".join(json.dumps(row) for row in rows), encoding="utf-8")
    result = summarize(load_records(path), 24)
    assert result["invitation_records"] == 6
    assert result["consent_status"] == {"invited": 1, "declined": 1, "withdrawn": 1, "consented": 3}
    overall = result["overall"]
    assert overall["tasks"]["find_next"]["outcomes"] == {
        "independent": 1, "assisted": 0, "failed": 1, "missing": 1,
    }
    assert overall["tasks"]["find_next"]["median_seconds"] == 42.5
    assert overall["tasks"]["choose_target"]["barriers"] == {"navigation/high": 1}
    assert overall["transfer"]["assigned"] == 2
    assert overall["transfer"]["qualified_independent"] == 1
    assert overall["transfer"]["not_assigned"] == 1
    assert overall["offer"]["interest"]["unsure"] == 1
    assert overall["offer"]["interest"]["missing"] == 1
    assert overall["days_7_to_14"]["window_open"] == 1
    assert result["segments"]["beginner"]["consented"] == 1
    assert "AAAA" not in json.dumps(result)
    assert summarize(load_records(path), 72)["overall"]["transfer"]["qualified_independent"] == 0
    command = [sys.executable, "-m", "scripts.report_learner_pilot", "--input", str(path), "--minimum-delay-hours", "24"]
    response = subprocess.run(command, capture_output=True, text=True, check=True)
    assert json.loads(response.stdout) == result
    assert "AAAA" not in response.stdout and not response.stderr


@pytest.mark.parametrize("row", [
    {"code": "AAAA", "consent": "declined", "segment": "beginner"},
    {"code": "AAAA", "consent": "declined", "study_group": "control"},
    {"code": "AAAA", "consent": "consented"},
    {"code": "AAAA", "consent": "consented", "segment": "beginner", "email": "private@example.test"},
    {"code": "AAAA", "consent": "consented", "segment": "beginner",
     "tasks": {"find_next": {"outcome": "missing", "seconds": 1}}},
    {"code": "AAAA", "consent": "consented", "segment": "beginner",
     "tasks": {"find_next": {"outcome": "failed", "barrier": "data"}}},
    {"code": "AAAA", "consent": "consented", "segment": "beginner",
     "transfer": {"fresh": True, "different_form": True, "reviewed": True,
                  "outcome": "independent", "hint_revealed": True}},
])
def test_invalid_records_rejected(row: dict) -> None:
    with pytest.raises(ValidationError):
        Participant.model_validate(row)


def test_cli_does_not_echo_invalid_input_or_duplicate_codes(tmp_path: Path) -> None:
    path = tmp_path / "pilot.jsonl"
    path.write_text('{"code":"AAAA","consent":"invited"}\n{"secret":"private-value"}', encoding="utf-8")
    with pytest.raises(ValueError, match="line 2") as error:
        load_records(path)
    assert "private-value" not in str(error.value)
    command = [sys.executable, "-m", "scripts.report_learner_pilot", "--input", str(path)]
    response = subprocess.run(command, capture_output=True, text=True, check=False)
    assert response.returncode == 1 and "private-value" not in response.stderr and not response.stdout
    path.write_text('{"code":"AAAA","consent":"invited"}\n{"code":"AAAA","consent":"declined"}', encoding="utf-8")
    with pytest.raises(ValueError, match="Duplicate pilot code"):
        load_records(path)


def test_comparison_reports_transfer_evidence_separately() -> None:
    base = {"consent": "consented", "segment": "beginner"}
    transfer = {"fresh": True, "different_form": True, "reviewed": True, "delay_hours": 48}
    records = [Participant.model_validate(row) for row in [
        {**base, "code": "AAAA", "study_group": "control", "transfer": {
            **transfer, "outcome": "independent", "hint_revealed": False, "hints_used": 0, "seconds": 90}},
        {**base, "code": "BBBB", "study_group": "guided", "transfer": {
            **transfer, "outcome": "assisted", "hint_revealed": True, "hints_used": 2, "seconds": 150}},
        {**base, "code": "CCCC", "study_group": "guided", "transfer": {**transfer, "outcome": "missing"}},
        {**base, "code": "DDDD"},
    ]]
    result = summarize(records)
    comparison = result["comparison"]
    assert comparison["not_assigned"] == 1
    control = comparison["groups"]["control"]["transfer"]
    guided = comparison["groups"]["guided"]["transfer"]
    assert control["qualified_independent"] == 1 and control["median_seconds"] == 90
    assert guided["qualified_independent"] == 0 and guided["outcomes"]["missing"] == 1
    assert guided["timed"] == 1 and guided["median_seconds"] == 150
    assert guided["hints_used"]["two"] == 1 and guided["hints_used"]["unknown"] == 1
    assert "AAAA" not in json.dumps(result)


@pytest.mark.parametrize("transfer", [
    {"outcome": "independent", "hint_revealed": False, "hints_used": 1},
    {"outcome": "assisted", "hint_revealed": True, "hints_used": 0},
    {"outcome": "missing", "seconds": 1},
    {"outcome": "assisted", "hints_used": 4},
])
def test_inconsistent_transfer_measurements_rejected(transfer: dict) -> None:
    with pytest.raises(ValidationError):
        Participant.model_validate({"code": "AAAA", "consent": "consented", "segment": "beginner",
                                    "transfer": {"fresh": True, "different_form": True, "reviewed": True, **transfer}})
