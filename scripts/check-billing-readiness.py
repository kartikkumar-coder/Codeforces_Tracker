"""Inspect local billing settings without contacting Stripe or printing secrets."""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.services.billing_provider import billing_config, billing_policy_urls, checkout_enabled  # noqa: E402
from backend.services.support_contact import public_support_email  # noqa: E402

SETTINGS = (
    "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "BILLING_PUBLIC_URL",
    "BILLING_AMOUNT_USD_CENTS",
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require", choices=("configured", "test", "live"),
                        help="Exit unsuccessfully unless the requested state is ready.")
    args = parser.parse_args()
    config = billing_config()
    enabled = checkout_enabled()
    requested = os.getenv("BILLING_CHECKOUT_ENABLED", "").strip().lower() == "true"
    present = [name for name in SETTINGS if os.environ.get(name, "")]
    missing = [name for name in SETTINGS if name not in present]

    print("Checkout: " + ("enabled" if enabled else "disabled"))
    print("Checkout requested: " + ("yes" if requested else "no"))
    print("Public support contact: " + ("configured" if public_support_email() else "missing or invalid"))
    print("Public policies: " + ("configured" if billing_policy_urls() else "missing or invalid"))
    print("Live launch review: " + ("attested" if os.getenv("BILLING_LIVE_LAUNCH_REVIEWED", "").strip().lower() == "true" else "not attested"))
    print("Configuration: " + ("valid" if config else "incomplete or invalid"))
    if missing:
        print("Missing settings: " + ", ".join(missing))
    if config:
        print("Payment mode: " + ("live" if config.live else "test"))
    if enabled and config and config.live:
        print("Warning: live checkout is enabled in this environment.")
    print("Local inspection only. Provider credentials, webhook delivery and deployment were not checked.")

    if args.require == "configured":
        return 0 if config else 1
    if args.require in ("test", "live"):
        return 0 if config and enabled and config.live == (args.require == "live") else 1
    return 1 if (not config and (requested or present)) or (requested and not enabled) else 0


if __name__ == "__main__":
    raise SystemExit(main())
