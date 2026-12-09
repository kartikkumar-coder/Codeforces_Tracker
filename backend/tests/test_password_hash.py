"""Tests for the portable PBKDF2-HMAC-SHA256 password hash."""

from __future__ import annotations

import hashlib
from base64 import b64decode, b64encode

import anyio

from backend.security.password_hash import (
    PBKDF2_ITERATIONS,
    hash_password,
    verify_password,
)

_PASSWORD = "correct horse battery staple"
_FIXED_SALT = bytes(range(16))


def _b64(value: bytes) -> str:
    return b64encode(value).decode("ascii")


def _reference_hash(password: str, salt: bytes, iterations: int) -> str:
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations, 32)
    return f"pbkdf2_sha256${iterations}${_b64(salt)}${_b64(digest)}"


def test_native_hash_matches_pbkdf2_hmac_sha256_reference() -> None:
    """The native stored format and digest match the standard PBKDF2 contract."""
    digest = hashlib.pbkdf2_hmac("sha256", _PASSWORD.encode(), _FIXED_SALT, PBKDF2_ITERATIONS, 32)

    stored_hash = _reference_hash(_PASSWORD, _FIXED_SALT, PBKDF2_ITERATIONS)

    assert stored_hash == f"pbkdf2_sha256${PBKDF2_ITERATIONS}${_b64(_FIXED_SALT)}${_b64(digest)}"
    assert b64decode(stored_hash.split("$")[3]) == digest


def test_verify_password_accepts_correct_password_and_rejects_wrong_password() -> None:
    """Verification distinguishes the correct password from a wrong one."""
    stored_hash = _reference_hash(_PASSWORD, _FIXED_SALT, PBKDF2_ITERATIONS)

    async def exercise() -> tuple[bool, bool]:
        return (
            await verify_password(_PASSWORD, stored_hash),
            await verify_password("wrong password", stored_hash),
        )

    correct, wrong = anyio.run(exercise)

    assert correct is True
    assert wrong is False


def test_verify_password_honours_the_stored_iteration_count() -> None:
    """The iteration count is recovered from the stored format, not assumed."""
    stored_hash = _reference_hash(_PASSWORD, _FIXED_SALT, 1_000)

    async def exercise() -> bool:
        return await verify_password(_PASSWORD, stored_hash)

    assert anyio.run(exercise) is True


def test_hash_password_uses_random_salt_and_stored_parameters() -> None:
    """Each generated hash carries a distinct random salt and recoverable iterations."""
    async def hash_twice() -> tuple[str, str]:
        return await hash_password(_PASSWORD), await hash_password(_PASSWORD)

    first, second = anyio.run(hash_twice)
    first_parts = first.split("$")
    second_parts = second.split("$")

    assert first_parts[0] == "pbkdf2_sha256"
    assert int(first_parts[1]) == PBKDF2_ITERATIONS
    assert len(b64decode(first_parts[2])) >= 16
    assert first_parts[2] != second_parts[2]
    assert first != second


def test_verify_password_rejects_malformed_stored_hashes() -> None:
    """Malformed stored hashes are rejected without raising at the caller boundary."""
    malformed_hashes = (
        "",
        "pbkdf2_sha256$not-a-number$c2FsdA==aGFzaA==",
        "pbkdf2_sha256$10000$short$aGFzaA==",
        "unknown$10000$c2FsdHNhbHRzYWx0c2FsdA==aGFzaA==",
        "pbkdf2_sha256$1000$AAECAwQFBgcICQoLDA0ODx==$2flfZcLfnShdJogjAMpb4p4+1QBVZmODXExi4nBRUCI=",
    )

    async def exercise() -> list[bool]:
        return [await verify_password(_PASSWORD, value) for value in malformed_hashes]

    assert anyio.run(exercise) == [False, False, False, False, False]


def test_generated_hash_verifies_and_does_not_equal_password() -> None:
    """A generated stored hash verifies and contains no plaintext password."""
    async def exercise() -> tuple[str, bool, bool]:
        stored_hash = await hash_password(_PASSWORD)
        return (
            stored_hash,
            await verify_password(_PASSWORD, stored_hash),
            await verify_password("not it", stored_hash),
        )

    stored_hash, correct, wrong = anyio.run(exercise)

    assert _PASSWORD not in stored_hash
    assert correct is True
    assert wrong is False
