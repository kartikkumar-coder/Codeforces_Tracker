"""Offline reconciliation uses synthetic exports and never changes the database."""
from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest

from scripts.reconcile_billing import ProviderRecord, read_provider, reconcile

ROOT = Path(__file__).resolve().parents[2]
HEADER = "payment_intent,mode,currency,amount_cents,refunded_cents,fee_cents,dispute_blocked\n"


def test_reconciliation_modes_and_discrepancies(tmp_path: Path) -> None:
    path = tmp_path / "billing.db"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE users(id TEXT PRIMARY KEY)")
        db.executescript((ROOT / "migrations/0011_billing_reports.sql").read_text(encoding="utf-8"))
        db.executemany("INSERT INTO billing_purchases VALUES (?,?,?,?,?)", [
            ("pi_one", "private-a", "cs_a", 500, 0),
            ("pi_two", "private-b", "cs_b", 600, 0),
            ("pi_only", "private-c", "cs_c", 700, 0),
            ("pi_live", "private-d", "cs_d", 900, 1),
        ])
        db.execute("INSERT INTO billing_restrictions VALUES (?,?,?)", ("pi_two", 0, 1))
        db.execute("INSERT INTO billing_disputes VALUES (?,?,?,?,?,?)", ("dp_a", "pi_one", 0, 1, 1, 1))
    export = tmp_path / "provider.csv"
    export.write_text(HEADER + "pi_one,test,USD,500,100,45,1\n"
                      "pi_two,test,USD,650,650,40,0\n"
                      "pi_extra,test,USD,200,0,20,0\n"
                      "pi_live,live,USD,900,0,50,0\n", encoding="utf-8")
    before = path.read_bytes()
    report = reconcile(path, read_provider(export, "test"), "test")
    assert report["differences"] == {"empty_scope": 0, "provider_only": 1, "retained_only": 1,
                                     "amount_mismatch": 1, "full_refund_mismatch": 0, "dispute_block_mismatch": 0}
    assert report["provider_gross_cents"] == 1350
    assert report["provider_refunded_cents"] == 750
    assert report["provider_fee_cents"] == 105
    assert report["provider_after_refunds_and_fees_cents"] == 495
    assert "pi_" not in json.dumps(report) and "private" not in json.dumps(report)
    assert reconcile(path, read_provider(export, "live"), "live")["matched_records"] == 1
    altered = reconcile(path, {"pi_one": ProviderRecord(500, 500, 45, False)}, "test")
    assert altered["differences"]["full_refund_mismatch"] == 1
    assert altered["differences"]["dispute_block_mismatch"] == 1
    result = subprocess.run([sys.executable, str(ROOT / "scripts/reconcile_billing.py"), "--database", str(path),
                             "--provider-csv", str(export), "--mode", "test"], capture_output=True, text=True, check=False)
    assert result.returncode == 1 and "pi_" not in result.stdout + result.stderr
    assert path.read_bytes() == before


@pytest.mark.parametrize("rows", [
    "pi_one,test,USD,500,0,45,0\npi_one,test,USD,500,0,45,0\n",
    "pi_one,test,USD,500,501,45,0\n",
    "pi_one,test,EUR,500,0,45,0\n",
    "pi_one,test,USD,500,0,45,maybe\n",
    "pi_one,test,USD,5.00,0,45,0\n",
    "pi_one,test,USD,500,0,45,0,unexpected\n",
])
def test_rejects_invalid_exports_without_echoing_identifiers(tmp_path: Path, rows: str) -> None:
    export = tmp_path / "invalid.csv"
    export.write_text(HEADER + rows, encoding="utf-8")
    with pytest.raises(ValueError) as error:
        read_provider(export, "test")
    assert "pi_one" not in str(error.value)
