"""Compare a normalized provider export with retained local fulfillment records."""
from __future__ import annotations

import argparse
import csv
import json
import re
import sqlite3
import sys
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

Mode = Literal["test", "live"]
FIELDS = ["payment_intent", "mode", "currency", "amount_cents", "refunded_cents", "fee_cents", "dispute_blocked"]


@dataclass(frozen=True)
class ProviderRecord:
    amount: int
    refunded: int
    fee: int
    blocked: bool


def cents(value: str | None, row: int) -> int:
    if value is None or not re.fullmatch(r"[0-9]{1,12}", value):
        raise ValueError(f"Invalid integer cents on row {row}.")
    return int(value)


def read_provider(path: Path, mode: Mode) -> dict[str, ProviderRecord]:
    """Read only the explicitly scoped, normalized report columns."""
    records: dict[str, ProviderRecord] = {}
    seen: set[tuple[str, str]] = set()
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != FIELDS:
            raise ValueError("CSV headers must match the documented column order.")
        for index, row in enumerate(reader, 2):
            intent, row_mode = row.get("payment_intent"), row.get("mode")
            if (None in row or not intent or not re.fullmatch(r"pi_[A-Za-z0-9_]{1,128}", intent)
                    or row_mode not in ("test", "live") or row.get("currency") != "USD"
                    or row.get("dispute_blocked") not in ("0", "1")):
                raise ValueError(f"Invalid provider record on row {index}.")
            key = (intent, row_mode)
            if key in seen:
                raise ValueError(f"Duplicate provider record on row {index}.")
            seen.add(key)
            amount, refunded, fee = (cents(row.get(field), index) for field in FIELDS[3:6])
            if amount == 0 or refunded > amount:
                raise ValueError(f"Invalid amount or refund on row {index}.")
            if row_mode == mode:
                records[intent] = ProviderRecord(amount, refunded, fee, row["dispute_blocked"] == "1")
    return records


def reconcile(database: Path, provider: dict[str, ProviderRecord], mode: Mode) -> dict[str, Any]:
    """Return counts and amounts only. No account or payment identifiers are emitted."""
    path = database.resolve(strict=True)
    if not path.is_file():
        raise ValueError("Database must be an existing file.")
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as connection:
        connection.execute("PRAGMA query_only = ON")
        rows = connection.execute(
            """SELECT p.payment_intent,p.amount,COALESCE(r.refunded,0),
                      EXISTS(SELECT 1 FROM billing_disputes d
                             WHERE d.payment_intent=p.payment_intent AND d.live=p.live AND d.blocked=1)
               FROM billing_purchases p LEFT JOIN billing_restrictions r
                 ON r.payment_intent=p.payment_intent AND r.live=p.live WHERE p.live=?""",
            (int(mode == "live"),),
        ).fetchall()
    local = {intent: (amount, bool(refunded), bool(blocked)) for intent, amount, refunded, blocked in rows}
    common = local.keys() & provider.keys()
    differences = {
        "empty_scope": int(not local and not provider),
        "provider_only": len(provider.keys() - local.keys()),
        "retained_only": len(local.keys() - provider.keys()),
        "amount_mismatch": sum(local[k][0] != provider[k].amount for k in common),
        "full_refund_mismatch": sum(local[k][1] != (provider[k].refunded == provider[k].amount) for k in common),
        "dispute_block_mismatch": sum(local[k][2] != provider[k].blocked for k in common),
    }
    gross = sum(record.amount for record in provider.values())
    refunds = sum(record.refunded for record in provider.values())
    fees = sum(record.fee for record in provider.values())
    return {"mode": mode, "currency": "USD", "provider_records": len(provider), "retained_records": len(local),
            "matched_records": len(common), "differences": differences, "provider_gross_cents": gross,
            "provider_refunded_cents": refunds, "provider_fee_cents": fees,
            "provider_after_refunds_and_fees_cents": gross - refunds - fees}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path, help="Existing SQLite snapshot")
    parser.add_argument("--provider-csv", required=True, type=Path, help="Normalized product-only export")
    parser.add_argument("--mode", required=True, choices=("test", "live"))
    args = parser.parse_args()
    try:
        report = reconcile(args.database, read_provider(args.provider_csv, args.mode), args.mode)
        print(json.dumps(report, indent=2))
        return 1 if any(report["differences"].values()) else 0
    except (OSError, ValueError, sqlite3.Error, csv.Error) as error:
        print(f"Cannot reconcile: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
