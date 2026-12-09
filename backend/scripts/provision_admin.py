"""One-shot operator command that provisions the owner's admin account.

Run it from the project root so the backend package is importable:

    CF_OWNER_EMAIL=owner@example.com CF_OWNER_PASSWORD=... \
        python -m backend.scripts.provision_admin

The credentials are read from the environment only, never from the command
line, where they would land in the shell history.
"""

from __future__ import annotations

import os
import sys

import anyio

from backend.services.auth import AuthError, AuthService

OWNER_EMAIL_VARIABLE = "CF_OWNER_EMAIL"
OWNER_PASSWORD_VARIABLE = "CF_OWNER_PASSWORD"


async def provision_owner_admin() -> int:
    """Create or promote the owner's account and report the outcome."""
    email = os.environ.get(OWNER_EMAIL_VARIABLE, "")
    password = os.environ.get(OWNER_PASSWORD_VARIABLE, "")
    if not email or not password:
        print(
            f"Set {OWNER_EMAIL_VARIABLE} and {OWNER_PASSWORD_VARIABLE} in the environment.",
            file=sys.stderr,
        )
        return 2

    service = AuthService()
    await service.init_db()
    try:
        account = await service.provision_admin(email, password)
    except AuthError as error:
        print(f"Owner account not provisioned: {error.detail}", file=sys.stderr)
        return 1

    print(f"Owner admin account ready: {account.email}")
    return 0


def main() -> int:
    """Run the provisioning command."""
    return anyio.run(provision_owner_admin)


if __name__ == "__main__":
    raise SystemExit(main())
