"""Portable PBKDF2-HMAC-SHA256 password hashing.

One asynchronous API covers both supported runtimes. Callers never branch on
the runtime: the module selects its implementation internally and the stored
format is identical everywhere.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import hashlib
import hmac
import secrets
import sys
from dataclasses import dataclass
from typing import Final, Protocol

__all__ = [
    "PBKDF2_ITERATIONS",
    "InvalidPasswordHashError",
    "hash_password",
    "password_needs_rehash",
    "verify_password",
]

PBKDF2_ITERATIONS: Final = 100_000
_ALGORITHM: Final = "pbkdf2_sha256"
_SALT_BYTES: Final = 16
_KEY_BYTES: Final = 32
_MAX_ITERATIONS: Final = 100_000


class InvalidPasswordHashError(Exception):
    """Raised when a stored password hash has an invalid portable format."""


@dataclass(frozen=True, slots=True)
class _StoredHash:
    iterations: int
    salt: bytes
    digest: bytes


class _JavaScriptValue(Protocol):
    """Structural type for an opaque JavaScript value crossing the FFI."""


class _JavaScriptObject(Protocol):
    """Structural type for a JavaScript algorithm object."""

    def __setattr__(self, name: str, value: str | int | _JavaScriptValue) -> None:
        """Set a JavaScript object property."""
        ...


class _ObjectConstructor(Protocol):
    """Structural type for the JavaScript ``Object`` namespace."""

    def fromEntries(
        self,
        entries: list[list[str | int | _JavaScriptValue]],
    ) -> _JavaScriptObject:
        """Build a JavaScript object from key/value pairs."""
        ...


class _ArrayConstructor(Protocol):
    """Structural type for the JavaScript ``Array`` namespace."""

    def new(self, item: str) -> _JavaScriptValue:
        """Build a single-element JavaScript array."""
        ...


class _Uint8ArrayConstructor(Protocol):
    """Structural type for the JavaScript ``Uint8Array`` namespace."""

    def new(self, values: bytes) -> _JavaScriptValue:
        """Build a JavaScript byte buffer from Python bytes."""
        ...


class _CryptoKey(Protocol):
    """Structural type for the WebCrypto key consumed by ``deriveBits``."""


class _DerivedBuffer(Protocol):
    """Structural type for a Pyodide buffer proxy."""

    def to_py(self) -> memoryview:
        """Return the JavaScript buffer as a Python memoryview."""
        ...


class _SubtleCrypto(Protocol):
    """Structural type for the WebCrypto operations used by this module."""

    async def importKey(
        self,
        format_: str,
        key_data: _JavaScriptValue,
        algorithm: _JavaScriptObject,
        extractable: bool,
        key_usages: _JavaScriptValue,
    ) -> _CryptoKey:
        """Import a raw password as a PBKDF2 base key."""
        ...

    async def deriveBits(
        self,
        algorithm: _JavaScriptObject,
        base_key: _CryptoKey,
        length: int,
    ) -> _DerivedBuffer:
        """Derive the requested number of PBKDF2 bits."""
        ...


class _Crypto(Protocol):
    """Structural type for the browser-like WebCrypto namespace."""

    subtle: _SubtleCrypto


class _JavaScriptModule(Protocol):
    """Structural type for the Pyodide ``js`` module surface this module uses."""

    crypto: _Crypto
    Object: _ObjectConstructor
    Array: _ArrayConstructor
    Uint8Array: _Uint8ArrayConstructor


def _parse_stored_hash(stored_hash: str) -> _StoredHash:
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != _ALGORITHM:
        raise InvalidPasswordHashError("unsupported password hash format")

    try:
        iterations = int(parts[1])
    except ValueError as exc:
        raise InvalidPasswordHashError("invalid password hash iteration count") from exc

    if not 1 <= iterations <= _MAX_ITERATIONS:
        raise InvalidPasswordHashError("password hash iteration count is out of range")

    try:
        salt = base64.b64decode(parts[2], validate=True)
        digest = base64.b64decode(parts[3], validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidPasswordHashError("invalid password hash encoding") from exc

    if len(salt) < _SALT_BYTES or len(digest) != _KEY_BYTES:
        raise InvalidPasswordHashError("invalid password hash parameters")

    canonical_salt = base64.b64encode(salt).decode("ascii")
    if not hmac.compare_digest(canonical_salt, parts[2]):
        raise InvalidPasswordHashError("non-canonical password hash salt encoding")

    return _StoredHash(iterations=iterations, salt=salt, digest=digest)


def _encode_stored_hash(iterations: int, salt: bytes, digest: bytes) -> str:
    salt_b64 = base64.b64encode(salt).decode("ascii")
    digest_b64 = base64.b64encode(digest).decode("ascii")
    return f"{_ALGORITHM}${iterations}${salt_b64}${digest_b64}"


def _derive_native(password: bytes, salt: bytes, iterations: int) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password, salt, iterations, _KEY_BYTES)


async def _derive_worker(password: bytes, salt: bytes, iterations: int) -> bytes:
    """Derive password bytes with the Worker runtime's WebCrypto implementation."""
    import js

    module: _JavaScriptModule = js
    crypto = module.crypto
    key = await crypto.subtle.importKey(
        "raw",
        module.Uint8Array.new(password),
        module.Object.fromEntries([["name", "PBKDF2"]]),
        False,
        module.Array.new("deriveBits"),
    )
    derive_algorithm = module.Object.fromEntries(
        [
            ["name", "PBKDF2"],
            ["salt", module.Uint8Array.new(salt)],
            ["iterations", iterations],
            ["hash", "SHA-256"],
        ],
    )
    derived = await crypto.subtle.deriveBits(
        derive_algorithm,
        key,
        _KEY_BYTES * 8,
    )
    return bytes(derived.to_py())


async def _derive(password: bytes, salt: bytes, iterations: int) -> bytes:
    """Derive password bytes natively or through the Worker crypto API."""
    if sys.platform == "emscripten":
        return await _derive_worker(password, salt, iterations)
    return await asyncio.to_thread(_derive_native, password, salt, iterations)


async def hash_password(password: str) -> str:
    """Hash a password into the portable ``pbkdf2_sha256$...`` stored format."""
    salt = secrets.token_bytes(_SALT_BYTES)
    digest = await _derive(password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return _encode_stored_hash(PBKDF2_ITERATIONS, salt, digest)


def password_needs_rehash(stored_hash: str) -> bool:
    """Report whether a verified legacy hash uses fewer rounds than the current policy."""
    try:
        return _parse_stored_hash(stored_hash).iterations < PBKDF2_ITERATIONS
    except InvalidPasswordHashError:
        return False


async def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored hash using constant-time comparison."""
    try:
        parsed = _parse_stored_hash(stored_hash)
    except InvalidPasswordHashError:
        return False

    candidate = await _derive(password.encode("utf-8"), parsed.salt, parsed.iterations)
    return hmac.compare_digest(candidate, parsed.digest)
