"""Controlled tests for the offline billing configuration checker."""
import os
import subprocess
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("check-billing-readiness.py")
SETTINGS = (
    "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "BILLING_PUBLIC_URL",
    "BILLING_AMOUNT_USD_CENTS", "BILLING_CHECKOUT_ENABLED",
    "SUPPORT_PUBLIC_EMAIL",
    "BILLING_TERMS_URL", "BILLING_REFUND_POLICY_URL",
    "BILLING_LIVE_LAUNCH_REVIEWED",
)
FIXTURE = {
    "STRIPE_SECRET_KEY": "sk_test_FixtureOnly",
    "STRIPE_WEBHOOK_SECRET": "whsec_FixtureOnly",
    "BILLING_PUBLIC_URL": "https://tracker.example",
    "BILLING_AMOUNT_USD_CENTS": "499",
    "BILLING_CHECKOUT_ENABLED": "true",
    "SUPPORT_PUBLIC_EMAIL": "help@example.com",
    "BILLING_TERMS_URL": "https://tracker.example.com/terms",
    "BILLING_REFUND_POLICY_URL": "https://tracker.example.com/refunds",
}


class BillingReadinessTests(unittest.TestCase):
    def run_checker(self, settings, *args):
        env = {key: value for key, value in os.environ.items() if key not in SETTINGS}
        env.update(settings)
        return subprocess.run([sys.executable, str(SCRIPT), *args], env=env,
                              capture_output=True, text=True, check=False)

    def test_disabled_default_and_required_configuration(self):
        self.assertEqual(self.run_checker({}).returncode, 0)
        self.assertEqual(self.run_checker({}, "--require", "configured").returncode, 1)

    def test_test_mode_and_no_secret_output(self):
        result = self.run_checker(FIXTURE, "--require", "test")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Payment mode: test", result.stdout)
        self.assertNotIn(FIXTURE["STRIPE_SECRET_KEY"], result.stdout + result.stderr)
        self.assertNotIn(FIXTURE["STRIPE_WEBHOOK_SECRET"], result.stdout + result.stderr)
        self.assertEqual(self.run_checker(FIXTURE, "--require", "live").returncode, 1)

    def test_invalid_or_disabled_checkout_cannot_pass_live_gate(self):
        live = {**FIXTURE, "STRIPE_SECRET_KEY": "sk_live_FixtureOnly", "BILLING_LIVE_LAUNCH_REVIEWED": "true"}
        self.assertEqual(self.run_checker(live, "--require", "live").returncode, 0)
        self.assertEqual(self.run_checker({**live, "BILLING_LIVE_LAUNCH_REVIEWED": "false"},
                                          "--require", "live").returncode, 1)
        self.assertEqual(self.run_checker({**live, "BILLING_CHECKOUT_ENABLED": "false"},
                                          "--require", "live").returncode, 1)
        self.assertEqual(self.run_checker({**live, "BILLING_PUBLIC_URL": "http://invalid"},
                                          "--require", "live").returncode, 1)
        for support in ("", "invalid", "help@example.com?subject=bad"):
            result = self.run_checker({**live, "SUPPORT_PUBLIC_EMAIL": support}, "--require", "live")
            self.assertEqual(result.returncode, 1)
            self.assertIn("Public support contact: missing or invalid", result.stdout)
            self.assertNotIn(live["STRIPE_SECRET_KEY"], result.stdout + result.stderr)
            self.assertEqual(self.run_checker({**live, "SUPPORT_PUBLIC_EMAIL": support}).returncode, 1)
        for key in ("BILLING_TERMS_URL", "BILLING_REFUND_POLICY_URL"):
            for url in ("", "http://tracker.example.com/terms", "https://user@tracker.example.com/terms",
                        "https://127.0.0.1/terms", "https://tracker.local/terms"):
                result = self.run_checker({**live, key: url}, "--require", "live")
                self.assertEqual(result.returncode, 1)
                self.assertIn("Public policies: missing or invalid", result.stdout)
                self.assertNotIn(live["STRIPE_SECRET_KEY"], result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
