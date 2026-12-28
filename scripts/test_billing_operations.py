"""Synthetic tests for the read-only billing aggregate report."""
import json
from contextlib import closing
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "report-billing-operations.py"


class BillingOperationsTests(unittest.TestCase):
    def test_retained_aggregates_are_separated_and_do_not_expose_identifiers(self):
        with tempfile.TemporaryDirectory() as folder:
            database = Path(folder) / "fixture.db"
            with closing(sqlite3.connect(database)) as connection:
                connection.execute("CREATE TABLE users (id TEXT PRIMARY KEY)")
                connection.executescript((ROOT / "migrations" / "0011_billing_reports.sql").read_text(encoding="utf-8-sig"))
                connection.executemany(
                    "INSERT INTO billing_purchases VALUES (?,?,?,?,?)",
                    [("pi_test", "user", "cs_test", 100, 0), ("pi_a", "user", "cs_a", 500, 1),
                     ("pi_b", "user", "cs_b", 700, 1), ("pi_c", "user", "cs_c", 900, 1)],
                )
                connection.execute("INSERT INTO billing_restrictions VALUES ('pi_b',1,1)")
                connection.execute("INSERT INTO billing_disputes VALUES ('dp_a','pi_a',1,1,1,1)")
                connection.execute("INSERT INTO billing_checkouts VALUES ('token','user',1,2,500,1,'pending',NULL,NULL)")
                connection.commit()
            before = database.read_bytes()
            result = subprocess.run([sys.executable, str(SCRIPT), "--database", str(database)],
                                    capture_output=True, text=True, check=True)
            report = json.loads(result.stdout)
            test, live = report["modes"]
            self.assertEqual((test["mode"], test["recorded_purchases"]), ("test", 1))
            self.assertEqual((live["recorded_purchases"], live["recorded_original_usd_cents"]), (3, 2100))
            self.assertEqual((live["fully_refunded_purchases"], live["fully_refunded_original_usd_cents"]), (1, 700))
            self.assertEqual((live["blocked_purchases"], live["active_purchases"], live["pending_checkouts"]), (1, 1, 1))
            self.assertNotIn("pi_a", result.stdout)
            self.assertNotIn("user", result.stdout)
            self.assertEqual(database.read_bytes(), before)

    def test_missing_database_is_not_created(self):
        with tempfile.TemporaryDirectory() as folder:
            database = Path(folder) / "missing.db"
            result = subprocess.run([sys.executable, str(SCRIPT), "--database", str(database)], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(database.exists())


if __name__ == "__main__":
    unittest.main()
