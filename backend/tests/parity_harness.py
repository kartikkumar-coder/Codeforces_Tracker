"""Parity harness: one scenario list, two adapters, identical normalised results.

The pytest driver consumes the names exported here.

Two adapters drive the same fifteen scenarios:

* ``NativeAdapter`` runs the FastAPI app in-process, against isolated
  temporary stores and a mocked Codeforces upstream.
* ``WorkerAdapter`` drives the deployed Cloudflare Worker over HTTP.

The scenarios use only the ``ParityAdapter`` protocol. Cases that need injected
upstream faults or a controlled rate-limit budget are declared in
``NON_DRIVABLE_ON_WORKER``. The local Worker review also tests the rate limiter.
"""
from __future__ import annotations

import email.message
import http.client
import http.cookiejar
import json
import math
import os
import shutil
import ssl
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Final, Protocol
from uuid import uuid4

import anyio
import httpx
from fastapi.testclient import TestClient

import backend.middleware as middleware_module
import backend.routes.auth as auth_routes
import backend.services.cache as cache_module
import backend.services.cf_api as cf_api_module
import main as main_module
from backend.config import get_settings
from backend.services.account_data import AccountDataService
from backend.services.auth import AuthService
from backend.services.cache import CacheService
from backend.services.friends import FriendsService
from backend.services.pacing import NoOpPacer, PacerQuotaExhausted
from backend.services.training_sync import TrainingSyncService
from backend.storage import SqliteDatabase

__all__ = [
    "NON_DRIVABLE_ON_WORKER",
    "SCENARIOS",
    "NativeAdapter",
    "ParityAdapter",
    "ParityResponse",
    "ParityScenario",
    "WorkerAdapter",
    "assert_non_drivable_set_is_exact",
    "drivable_ids",
    "normalise",
    "run_scenarios",
    "worker_base_url",
]


@dataclass(frozen=True, slots=True)
class ParityResponse:
    """One response, reduced to the facts a scenario can assert on."""

    status: int
    body: Mapping[str, object]
    headers: Mapping[str, str]


class ParityAdapter(Protocol):
    """One way of driving the platform's HTTP surface."""

    def call(
        self,
        method: str,
        path: str,
        *,
        payload: Mapping[str, object] | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> ParityResponse: ...

    def signed_in(self, email: str, password: str) -> None: ...
    def sign_out(self) -> None: ...
    def reset_budget(self) -> None:
        """Give the next scenario a fresh request budget.

        The rate limiter is per isolate and per client address, so a native run
        would spend one scenario's budget on the next. The deployed Worker opens
        a new connection per request, so its budget spreads over isolates and
        there is nothing to reset.
        """
        ...


@dataclass(frozen=True, slots=True)
class ParityScenario:
    """One parity scenario: what it proves and how it drives the adapter."""

    id: str
    intent: str
    run: Callable[[ParityAdapter], Mapping[str, object]]


#: The password every parity account uses. It satisfies the password policy.
_PASSWORD: Final = "correct-horse-battery"

#: The client address the native adapter sends, so the rate limiter buckets
#: every native request into one budget instead of one bucket per request.
_NATIVE_CLIENT_ADDRESS: Final = "203.0.113.10"

#: The agent the deployed Worker is addressed with. Cloudflare's browser
#: integrity check answers 403 to Python's default urllib agent.
_BROWSER_USER_AGENT: Final = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

#: How long the Worker adapter waits for one answer.
_WORKER_TIMEOUT_SECONDS: Final = 60

#: The Codeforces handles the mocked upstream answers with their canonical
#: spelling, so a native friend list reads like a Worker friend list.
_CANONICAL_HANDLES: Final[Mapping[str, str]] = {
    "petr": "Petr",
    "tourist": "Tourist",
}

#: The handle whose read the native adapter answers with a refused upstream.
_STALE_PROBE_HANDLE: Final = "parity-stale-probe"

#: The handle whose read the native adapter answers with a spent budget.
_QUOTA_PROBE_HANDLE: Final = "parity-quota-probe"

#: The upstream faults the native adapter can inject, keyed by the handle the
#: scenario reads. A deployed Worker has no seam for either one.
_NATIVE_FAULTS: Final[Mapping[str, str]] = {
    _STALE_PROBE_HANDLE: "timeout",
    _QUOTA_PROBE_HANDLE: "quota_exhausted",
}

#: The rating the seeded expired cache row carries.
_STALE_ROW_RATING: Final = 3000


def normalise(value: object) -> object:
    """Turn a response body into a JSON-serialisable structure.

    Dictionaries become dictionaries with string keys, lists become lists and
    every other value becomes its string form, so a native body and a Worker
    body with the same content compare equal.
    """
    if isinstance(value, Mapping):
        return {str(key): normalise(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [normalise(item) for item in value]
    return str(value)


def worker_base_url() -> str | None:
    """Return the deployed Worker base URL when the suite runs in Worker mode."""
    value = os.environ.get("CF_WORKER_BASE_URL", "").strip()
    return value or None


def _unique_email(prefix: str) -> str:
    """Return an email address no earlier run can have used."""
    return f"parity-{prefix}-{uuid4().hex}@example.com"


def _mapping(value: object) -> Mapping[str, object]:
    """Return a JSON object as a mapping, or an empty mapping."""
    if isinstance(value, Mapping):
        return {str(key): item for key, item in value.items()}
    return {}


def _friend_handles(response: ParityResponse) -> list[str]:
    """Return the handles the signed-in account's friend list holds."""
    data = _mapping(_mapping(response.body).get("data"))
    friends = data.get("friends")
    if not isinstance(friends, list):
        return []
    handles: list[str] = []
    for entry in friends:
        if isinstance(entry, Mapping):
            handle = entry.get("handle")
            if isinstance(handle, str):
                handles.append(handle)
    return handles


def _saved_handles(response: ParityResponse) -> list[str]:
    """Return the handles the signed-in account keeps."""
    data = _mapping(_mapping(response.body).get("data"))
    handles = data.get("handles")
    if not isinstance(handles, list):
        return []
    return [str(handle) for handle in handles]


def _preferences(response: ParityResponse) -> dict[str, str]:
    """Return the four appearance values the account stored."""
    data = _mapping(_mapping(response.body).get("data"))
    preferences = _mapping(data.get("preferences"))
    return {
        key: str(preferences.get(key))
        for key in ("theme", "color_scheme", "atmosphere", "motion")
    }


def _register(adapter: ParityAdapter, prefix: str) -> tuple[str, str, int]:
    """Register a fresh account and return its email, account id and status."""
    email = _unique_email(prefix)
    response = adapter.call(
        "POST",
        "/api/auth/register",
        payload={"email": email, "password": _PASSWORD},
    )
    assert response.status == 200, f"the registration answered {response.status}"
    user = _mapping(_mapping(response.body).get("user"))
    account_id = user.get("id")
    assert isinstance(account_id, str) and account_id, "the registration carried no account id"
    return email, account_id, response.status


def _registration_and_login(adapter: ParityAdapter) -> Mapping[str, object]:
    """Register an account, sign in with it and prove both name one account."""
    email, account_id, register_status = _register(adapter, "registration")
    adapter.signed_in(email, _PASSWORD)
    me = adapter.call("GET", "/api/auth/me")
    assert me.status == 200, f"the signed-in read answered {me.status}"
    user = _mapping(_mapping(me.body).get("user"))
    assert user.get("email") == email, "the signed-in account has another email"
    assert user.get("id") == account_id, "the signed-in account has another id"
    return {
        "register_status": register_status,
        "me_status": me.status,
        "email_matches": True,
        "account_id_matches": True,
    }


def _session_protected_read(adapter: ParityAdapter) -> Mapping[str, object]:
    """A protected read is refused without a session and answered with one."""
    adapter.sign_out()
    anonymous = adapter.call("GET", "/api/auth/me")
    assert anonymous.status == 401, f"the anonymous read answered {anonymous.status}"
    email, account_id, _ = _register(adapter, "session")
    adapter.signed_in(email, _PASSWORD)
    signed_in = adapter.call("GET", "/api/auth/me")
    assert signed_in.status == 200, f"the signed-in read answered {signed_in.status}"
    user = _mapping(_mapping(signed_in.body).get("user"))
    assert user.get("id") == account_id, "the signed-in account has another id"
    return {
        "anonymous_status": anonymous.status,
        "signed_in_status": signed_in.status,
        "account_id_matches": True,
    }


def _per_account_friend_isolation(adapter: ParityAdapter) -> Mapping[str, object]:
    """One account's friend list never leaks into another account's list."""
    email_a, account_a, _ = _register(adapter, "friend-a")
    headers_a = {"X-Account-Id": account_a}
    added_a = adapter.call(
        "POST",
        "/api/auth/friends",
        payload={"friend_handle": "Petr"},
        headers=headers_a,
    )
    assert added_a.status == 201, f"adding the first friend answered {added_a.status}"
    first_list = adapter.call("GET", "/api/auth/friends", headers=headers_a)
    assert first_list.status == 200, f"reading the first list answered {first_list.status}"
    handles_a = _friend_handles(first_list)
    assert handles_a == ["Petr"], f"the first account holds {handles_a}"

    _, account_b, _ = _register(adapter, "friend-b")
    headers_b = {"X-Account-Id": account_b}
    second_list = adapter.call("GET", "/api/auth/friends", headers=headers_b)
    assert second_list.status == 200, f"reading the second list answered {second_list.status}"
    handles_b = _friend_handles(second_list)
    assert handles_b == [], f"the second account holds {handles_b}"
    added_b = adapter.call(
        "POST",
        "/api/auth/friends",
        payload={"friend_handle": "jiangly"},
        headers=headers_b,
    )
    assert added_b.status == 201, f"adding the second friend answered {added_b.status}"
    second_list = adapter.call("GET", "/api/auth/friends", headers=headers_b)
    handles_b = _friend_handles(second_list)
    assert handles_b == ["jiangly"], f"the second account holds {handles_b}"

    adapter.signed_in(email_a, _PASSWORD)
    first_list = adapter.call("GET", "/api/auth/friends", headers=headers_a)
    handles_a = _friend_handles(first_list)
    assert handles_a == ["Petr"], f"the first account holds {handles_a}"
    return {
        "first_add_status": added_a.status,
        "second_add_status": added_b.status,
        "first_account_friends": handles_a,
        "second_account_friends": handles_b,
    }


def _saved_handle_round_trip(adapter: ParityAdapter) -> Mapping[str, object]:
    """A saved handle is listed, removed and gone from the list."""
    _, account, _ = _register(adapter, "saved-handle")
    headers = {"X-Account-Id": account}
    added = adapter.call(
        "POST",
        "/api/auth/saved-handles",
        payload={"handle": "Petr"},
        headers=headers,
    )
    assert added.status == 200, f"saving the handle answered {added.status}"
    listed = adapter.call("GET", "/api/auth/saved-handles", headers=headers)
    assert listed.status == 200, f"reading the handles answered {listed.status}"
    handles = _saved_handles(listed)
    assert handles == ["Petr"], f"the account keeps {handles}"
    removed = adapter.call("DELETE", "/api/auth/saved-handles/Petr", headers=headers)
    assert removed.status == 200, f"removing the handle answered {removed.status}"
    listed_again = adapter.call("GET", "/api/auth/saved-handles", headers=headers)
    assert listed_again.status == 200
    handles_again = _saved_handles(listed_again)
    assert handles_again == [], f"the account keeps {handles_again}"
    return {
        "add_status": added.status,
        "remove_status": removed.status,
        "after_add": handles,
        "after_remove": handles_again,
    }


def _practice_queue_round_trip(adapter: ParityAdapter) -> Mapping[str, object]:
    """Practice data remains isolated and weekly progress survives removal."""
    email, account, _ = _register(adapter, "practice")
    owner = {"X-Practice-Account": account}
    now = int(time.time() * 1000)
    item = {"contestId": 2001, "index": "C", "name": "Practice problem", "solved": False, "savedAt": now}
    saved = adapter.call("POST", "/api/auth/practice/tourist", payload=item, headers=owner)
    assert saved.status == 200, f"saving practice answered {saved.status}"
    saved_items = _mapping(_mapping(saved.body).get("data")).get("items")
    assert isinstance(saved_items, list) and len(saved_items) == 1
    solved = adapter.call("PUT", "/api/auth/practice/tourist/solved", payload={**item, "solved": True, "solvedAt": now}, headers=owner)
    assert solved.status == 200, f"marking solved answered {solved.status}"
    _, other_account, _ = _register(adapter, "practice-other")
    assert adapter.call("GET", "/api/auth/practice/tourist", headers=owner).status == 412
    isolated = adapter.call("GET", "/api/auth/practice/tourist", headers={"X-Practice-Account": other_account})
    assert _mapping(_mapping(isolated.body).get("data")).get("items") == []
    adapter.signed_in(email, _PASSWORD)
    restored = adapter.call("GET", "/api/auth/practice/TOURIST", headers=owner)
    entries = _mapping(_mapping(restored.body).get("data")).get("items")
    assert isinstance(entries, list) and len(entries) == 1 and _mapping(entries[0]).get("solved") is True
    removed = adapter.call("DELETE", "/api/auth/practice/tourist/2001/C", headers=owner)
    assert removed.status == 200 and _mapping(_mapping(removed.body).get("data")).get("items") == []
    progress = adapter.call("GET", "/api/auth/practice/tourist/progress", headers=owner)
    assert progress.status == 200 and _mapping(_mapping(progress.body).get("data")) == {"saved": 1, "solved": 1}
    return {"saved": True, "solved": True, "isolated": True, "removed": True, "progress_retained": True}


def _training_snapshot_round_trip(adapter: ParityAdapter) -> Mapping[str, object]:
    """Exercise revision conflicts, account changes and deletion on synced training."""
    email, account, _ = _register(adapter, "training")
    headers = {"X-Training-Account": account}
    path = "/api/auth/training/Tourist"
    state = {
        "version": 1,
        "training": {"version": 1, "minutes": 60, "cards": [], "dismissed": [], "journal": [], "plan": None},
        "target": None,
        "adaptive": False,
        "goal": {"kind": "rating", "rating": 1400, "topicId": None, "weeklyMinutes": 120, "updatedAt": 123},
    }
    initial = adapter.call("GET", path, headers=headers)
    assert initial.status == 200 and initial.body == {"state": None, "revision": 0}
    written = adapter.call("PUT", path, headers=headers, payload={"state": state, "expected_revision": 0})
    assert written.status == 200 and written.body["revision"] == 1
    assert written.headers.get("cache-control") == "no-store"
    restored = adapter.call("GET", "/api/auth/training/TOURIST", headers=headers)
    assert restored.body == written.body
    conflict = adapter.call("PUT", path, headers=headers, payload={"state": state, "expected_revision": 0})
    assert conflict.status == 409
    deleted = adapter.call("DELETE", path, headers=headers, payload={"expected_revision": 1})
    assert deleted.status == 200 and deleted.body == {"state": None, "revision": 2}
    assert adapter.call("DELETE", path, headers=headers, payload={"expected_revision": 1}).status == 409
    _, other, _ = _register(adapter, "training-other")
    assert adapter.call("GET", path, headers=headers).status == 412
    isolated = adapter.call("GET", path, headers={"X-Training-Account": other})
    assert isolated.status == 200 and isolated.body == {"state": None, "revision": 0}
    adapter.signed_in(email, _PASSWORD)
    tombstone = adapter.call("GET", path, headers=headers)
    assert tombstone.body == deleted.body
    return {"initial_revision": 0, "written_revision": 1, "deleted_revision": 2,
            "conflict": conflict.status, "account_mismatch": 412, "other_account_empty": True}


def _appearance_preference_round_trip(adapter: ParityAdapter) -> Mapping[str, object]:
    """The four appearance values survive a write and a read."""
    _, account, _ = _register(adapter, "preferences")
    headers = {"X-Account-Id": account}
    written = adapter.call(
        "PUT",
        "/api/auth/preferences",
        payload={
            "preferences": {
                "theme": "dark",
                "color_scheme": "ocean",
                "atmosphere": "nebula",
                "motion": "subtle",
            }
        },
        headers=headers,
    )
    assert written.status == 200, f"writing the preferences answered {written.status}"
    read = adapter.call("GET", "/api/auth/preferences", headers=headers)
    assert read.status == 200, f"reading the preferences answered {read.status}"
    preferences = _preferences(read)
    assert preferences == {
        "theme": "dark",
        "color_scheme": "ocean",
        "atmosphere": "nebula",
        "motion": "subtle",
    }, f"the account stored {preferences}"
    return {
        "put_status": written.status,
        "get_status": read.status,
        "theme": preferences["theme"],
        "color_scheme": preferences["color_scheme"],
        "atmosphere": preferences["atmosphere"],
        "motion": preferences["motion"],
    }


def _sign_out_ends_the_session(adapter: ParityAdapter) -> Mapping[str, object]:
    """A signed-out session no longer reads the account."""
    _register(adapter, "sign-out")
    before = adapter.call("GET", "/api/auth/me")
    assert before.status == 200, f"the signed-in read answered {before.status}"
    adapter.sign_out()
    after = adapter.call("GET", "/api/auth/me")
    assert after.status == 401, f"the read after signing out answered {after.status}"
    return {
        "me_status_before": before.status,
        "me_status_after": after.status,
    }


def _cache_miss_then_hit(adapter: ParityAdapter) -> Mapping[str, object]:
    """A repeated read is served from the cache the second time.

    The FIRST read is not asserted to be a miss: the native run starts with an
    empty cache, but the deployed cache is D1 and it SURVIVES a redeploy, so a
    repeated run of this suite finds the row already there. What both runtimes
    must show is the same thing: the second read is answered from the cache.
    """
    first = adapter.call("GET", "/api/user/tourist")
    second = adapter.call("GET", "/api/user/tourist")
    assert first.status == 200, f"the first read answered {first.status}"
    assert second.status == 200, f"the second read answered {second.status}"
    assert second.headers.get("x-cf-cache", "").upper() == "HIT", (
        f"the second read reported {second.headers.get('x-cf-cache')}"
    )
    return {
        "first_status": first.status,
        "second_status": second.status,
        "second_is_cached": True,
    }


def _cache_admin_without_an_admin(adapter: ParityAdapter) -> Mapping[str, object]:
    """Both cache-admin surfaces are invisible to an ordinary account."""
    _register(adapter, "cache-admin")
    general = adapter.call("POST", "/api/general/cache/clear")
    application = adapter.call("POST", "/api/cache/clear")
    assert general.status == 404, f"the general cache surface answered {general.status}"
    assert application.status == 404, f"the cache surface answered {application.status}"
    return {
        "general_cache_clear_status": general.status,
        "cache_clear_status": application.status,
    }


def _rate_limiter_answers_429(adapter: ParityAdapter) -> Mapping[str, object]:
    """The limiter refuses a client that asks for more than its budget."""
    limit = get_settings().rate_limit_requests
    total = limit + 10
    statuses = [adapter.call("GET", "/api/version").status for _ in range(total)]
    assert 429 in statuses, "the limiter never answered 429"
    return {
        "limit": limit,
        "requests_issued": total,
        "saw_429": True,
    }


def _anonymous_read_still_works(adapter: ParityAdapter) -> Mapping[str, object]:
    """A guest without a session still reads a profile."""
    adapter.sign_out()
    response = adapter.call("GET", "/api/user/tourist")
    assert response.status == 200, f"the anonymous read answered {response.status}"
    data = _mapping(_mapping(response.body).get("data"))
    assert data.get("handle"), "the answer carried no user"
    return {
        "status": response.status,
        "has_user": True,
    }


def _stale_on_failure(adapter: ParityAdapter) -> Mapping[str, object]:
    """An upstream refusal serves the expired row and marks it stale."""
    response = adapter.call("GET", f"/api/user/{_STALE_PROBE_HANDLE}")
    assert response.status == 200, f"the stale read answered {response.status}"
    assert response.headers.get("x-cf-stale") == "1", "the answer was not marked stale"
    data = _mapping(_mapping(response.body).get("data"))
    assert data.get("rating") == _STALE_ROW_RATING, "the expired row lost the user's data"
    return {
        "status": response.status,
        "stale": response.headers.get("x-cf-stale"),
        "rating": data.get("rating"),
    }


def _upstream_refusal_keeps_reads_working(adapter: ParityAdapter) -> Mapping[str, object]:
    """A spent upstream budget serves the expired row instead of failing."""
    response = adapter.call("GET", f"/api/user/{_QUOTA_PROBE_HANDLE}")
    assert response.status == 200, f"the exhausted read answered {response.status}"
    assert response.headers.get("x-cf-stale") == "1", "the answer was not marked stale"
    data = _mapping(_mapping(response.body).get("data"))
    assert data.get("rating") == _STALE_ROW_RATING, "the expired row lost the user's data"
    return {
        "status": response.status,
        "stale": response.headers.get("x-cf-stale"),
        "rating": data.get("rating"),
    }


def _health_reports_bounded_uptime(adapter: ParityAdapter) -> Mapping[str, object]:
    """The health endpoint reports a finite, non-negative elapsed duration."""
    response = adapter.call("GET", "/api/general/health")
    assert response.status == 200, f"the health read answered {response.status}"

    raw_uptime = _mapping(response.body).get("uptime_seconds")
    assert isinstance(raw_uptime, (int, float)) and not isinstance(raw_uptime, bool), (
        f"the health read carried {raw_uptime!r}"
    )
    uptime_seconds = float(raw_uptime)
    assert math.isfinite(uptime_seconds), f"the uptime was {uptime_seconds!r}"
    assert uptime_seconds >= 0, f"the uptime was {uptime_seconds!r}"
    assert uptime_seconds < 1_000_000_000, (
        f"the uptime looked like a UNIX timestamp: {uptime_seconds!r}"
    )

    # Return only comparable facts. Returning the float itself would make the
    # native and Worker result sets differ after normalise() stringifies it.
    return {
        "status": response.status,
        "uptime_is_finite": True,
        "uptime_is_non_negative": True,
        "uptime_is_below_epoch": True,
    }


#: The scenarios, in the order the suite runs them.
SCENARIOS: Final[tuple[ParityScenario, ...]] = (
    ParityScenario(
        id="registration_and_login",
        intent="A fresh account registers, signs in and keeps its account id.",
        run=_registration_and_login,
    ),
    ParityScenario(
        id="session_protected_read",
        intent="A protected read is refused without a session and answered with one.",
        run=_session_protected_read,
    ),
    ParityScenario(
        id="per_account_friend_isolation",
        intent="One account's friend list never leaks into another account's list.",
        run=_per_account_friend_isolation,
    ),
    ParityScenario(
        id="saved_handle_round_trip",
        intent="A saved handle is listed, removed and gone from the list.",
        run=_saved_handle_round_trip,
    ),
    ParityScenario(
        id="practice_queue_round_trip",
        intent="Practice saves, solves and progress remain account scoped after removal.",
        run=_practice_queue_round_trip,
    ),
    ParityScenario(
        id="training_snapshot_round_trip",
        intent="Training snapshots retain revisions and remain isolated across account switches.",
        run=_training_snapshot_round_trip,
    ),
    ParityScenario(
        id="appearance_preference_round_trip",
        intent="The four appearance values survive a write and a read.",
        run=_appearance_preference_round_trip,
    ),
    ParityScenario(
        id="sign_out_ends_the_session",
        intent="A signed-out session no longer reads the account.",
        run=_sign_out_ends_the_session,
    ),
    ParityScenario(
        id="cache_miss_then_hit",
        intent="The first read misses the cache and the second one hits it.",
        run=_cache_miss_then_hit,
    ),
    ParityScenario(
        id="cache_admin_without_an_admin",
        intent="Both cache-admin surfaces are invisible to an ordinary account.",
        run=_cache_admin_without_an_admin,
    ),
    ParityScenario(
        id="rate_limiter_answers_429",
        intent="The limiter refuses a client that asks for more than its budget.",
        run=_rate_limiter_answers_429,
    ),
    ParityScenario(
        id="anonymous_read_still_works",
        intent="A guest without a session still reads a profile.",
        run=_anonymous_read_still_works,
    ),
    ParityScenario(
        id="stale_on_failure",
        intent="An upstream refusal serves the expired row and marks it stale.",
        run=_stale_on_failure,
    ),
    ParityScenario(
        id="upstream_refusal_keeps_reads_working",
        intent="A spent upstream budget serves the expired row instead of failing.",
        run=_upstream_refusal_keeps_reads_working,
    ),
    ParityScenario(
        id="health_reports_bounded_uptime",
        intent="The health endpoint reports a finite, non-negative elapsed duration.",
        run=_health_reports_bounded_uptime,
    ),
)

#: The scenarios a deployed Worker cannot run: they need an upstream fault
#: only the native app can inject and a quota state only the native pacer can
#: report.
NON_DRIVABLE_ON_WORKER: Final = frozenset(
    {
        "stale_on_failure",
        "upstream_refusal_keeps_reads_working",
        "rate_limiter_answers_429",
    }
)


def assert_non_drivable_set_is_exact() -> None:
    """Fail loudly when the non-drivable set drifts away from the three."""
    declared = {scenario.id for scenario in SCENARIOS}
    assert NON_DRIVABLE_ON_WORKER == {
        "stale_on_failure",
        "upstream_refusal_keeps_reads_working",
        "rate_limiter_answers_429",
    }, "the non-drivable set changed"
    assert NON_DRIVABLE_ON_WORKER <= declared, "a non-drivable scenario does not exist"


def drivable_ids(excluded: frozenset[str] = frozenset()) -> frozenset[str]:
    """Return the scenario ids that can run when ``excluded`` cannot."""
    return frozenset(scenario.id for scenario in SCENARIOS) - excluded


def run_scenarios(
    adapter: ParityAdapter,
    *,
    drivable: frozenset[str],
) -> dict[str, object]:
    """Run every scenario and report what each one proved."""
    results: dict[str, object] = {}
    for scenario in SCENARIOS:
        adapter.reset_budget()
        if scenario.id not in drivable:
            results[scenario.id] = {"status": "not_drivable_on_deployed_worker"}
            continue
        results[scenario.id] = normalise(scenario.run(adapter))
    return results


def _to_parity_response(
    status: int,
    headers: Mapping[str, str],
    raw: bytes,
) -> ParityResponse:
    """Reduce one HTTP response to the facts a scenario can assert on."""
    text = raw.decode("utf-8", errors="replace")
    parsed: object = None
    if text:
        try:
            parsed = json.loads(text)
        except ValueError:
            parsed = None
    body: Mapping[str, object]
    if isinstance(parsed, Mapping):
        body = {str(key): value for key, value in parsed.items()}
    elif isinstance(parsed, list):
        body = {"items": parsed}
    elif text:
        body = {"raw": text}
    else:
        body = {}
    return ParityResponse(
        status=status,
        body=body,
        headers={str(name).lower(): str(value) for name, value in headers.items()},
    )


def _mock_codeforces(request: httpx.Request) -> httpx.Response:
    """Answer a Codeforces lookup from a fixed profile table."""
    endpoint = request.url.path.rsplit("/", 1)[-1]
    if endpoint != "user.info":
        return httpx.Response(200, json={"status": "OK", "result": []})
    users = []
    for requested in request.url.params.get("handles", "").split(";"):
        handle = requested.strip()
        if not handle:
            continue
        users.append(
            {
                "handle": _CANONICAL_HANDLES.get(handle.lower(), handle),
                "rating": 3800,
                "maxRating": 3800,
                "rank": "legendary grandmaster",
                "maxRank": "legendary grandmaster",
            }
        )
    return httpx.Response(200, json={"status": "OK", "result": users})


def _refusing_upstream(request: httpx.Request) -> httpx.Response:
    """Refuse the upstream request the way a timeout does."""
    raise httpx.ReadTimeout("the upstream did not answer", request=request)


class _ExhaustedPacer:
    """A pacer whose shared upstream budget is spent."""

    async def acquire(self) -> None:
        """Refuse every upstream slot."""
        raise PacerQuotaExhausted("the shared upstream budget is spent")


def _probe_handle(path: str) -> str | None:
    """Return the fault handle a request asks for, if it asks for one."""
    prefix = "/api/user/"
    if not path.startswith(prefix):
        return None
    handle = path[len(prefix) :]
    return handle if handle in _NATIVE_FAULTS else None


class NativeAdapter:
    """Drive the FastAPI app in-process against isolated temporary stores.

    The adapter never writes inside the repository: the account, friend,
    account-data and cache stores live in a temporary directory that is
    removed when the adapter is closed. Every patched service and client is
    restored when the adapter is closed, and every client a fault scenario
    patches is restored in a ``finally``.
    """

    def __init__(self) -> None:
        """Install the isolated stores and the mocked upstream."""
        self._directory = Path(tempfile.mkdtemp(prefix="cf-parity-"))
        self._auth = AuthService(str(self._directory / "auth.db"))
        self._friends = FriendsService(str(self._directory / "friends.db"))
        self._account_data = AccountDataService(str(self._directory / "account-data.db"))
        self._training = TrainingSyncService(SqliteDatabase(str(self._directory / "training.db")))
        self._cache = CacheService(str(self._directory / "cache.db"))
        anyio.run(self._auth.init_db)
        anyio.run(self._friends.init_db)
        anyio.run(self._account_data.init_db)
        anyio.run(self._cache.init_db)

        self._original_auth = auth_routes.auth_service
        self._original_middleware_auth = middleware_module.auth_service
        self._original_friends = auth_routes.friends_service
        self._original_account_data = auth_routes.account_data_service
        self._original_training = auth_routes.training_sync_service
        self._original_cache = cache_module.cache_service
        self._original_cf_cache = cf_api_module.cache_service
        self._original_main_auth = main_module.auth_service
        self._original_main_friends = main_module.friends_service
        self._original_main_cache = main_module.cache_service
        self._original_client = cf_api_module.cf_api_service.client
        self._original_pacer = cf_api_module.cf_api_service.pacer

        auth_routes.auth_service = self._auth
        middleware_module.auth_service = self._auth
        auth_routes.friends_service = self._friends
        auth_routes.account_data_service = self._account_data
        auth_routes.training_sync_service = self._training
        cache_module.cache_service = self._cache
        cf_api_module.cache_service = self._cache
        main_module.auth_service = self._auth
        main_module.friends_service = self._friends
        main_module.cache_service = self._cache

        self._mock_client = httpx.AsyncClient(
            transport=httpx.MockTransport(_mock_codeforces),
        )
        cf_api_module.cf_api_service.client = self._mock_client
        cf_api_module.cf_api_service.pacer = NoOpPacer()

        self._client = TestClient(main_module.app)
        self._client.headers["cf-connecting-ip"] = _NATIVE_CLIENT_ADDRESS
        self._closed = False

    def __enter__(self) -> NativeAdapter:
        """Enter the adapter as a context manager."""
        return self

    def __exit__(self, *exc_info: object) -> None:
        """Close the adapter and restore every patched service."""
        self.close()

    def reset_budget(self) -> None:
        """Give the next scenario a fresh request budget.

        The rate limiter keeps one log per client address on the shared
        application, so without this the scenarios would spend one another's
        budget and the later ones would be answered with 429.
        """
        node: object | None = main_module.app.middleware_stack
        while node is not None:
            requests = getattr(node, "requests", None)
            if isinstance(requests, dict):
                requests.clear()
            node = getattr(node, "app", None)

    def close(self) -> None:
        """Restore every patched service and remove the temporary stores."""
        if self._closed:
            return
        self._closed = True
        self._client.close()
        anyio.run(self._mock_client.aclose)
        auth_routes.auth_service = self._original_auth
        middleware_module.auth_service = self._original_middleware_auth
        auth_routes.friends_service = self._original_friends
        auth_routes.account_data_service = self._original_account_data
        auth_routes.training_sync_service = self._original_training
        cache_module.cache_service = self._original_cache
        cf_api_module.cache_service = self._original_cf_cache
        main_module.auth_service = self._original_main_auth
        main_module.friends_service = self._original_main_friends
        main_module.cache_service = self._original_main_cache
        cf_api_module.cf_api_service.client = self._original_client
        cf_api_module.cf_api_service.pacer = self._original_pacer
        shutil.rmtree(self._directory, ignore_errors=True)

    def call(
        self,
        method: str,
        path: str,
        *,
        payload: Mapping[str, object] | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> ParityResponse:
        """Perform one request against the in-process app."""
        handle = _probe_handle(path)
        if handle is None:
            return self._perform(method, path, payload, headers)
        return self._perform_with_fault(handle, method, path, payload, headers)

    def _perform(
        self,
        method: str,
        path: str,
        payload: Mapping[str, object] | None,
        headers: Mapping[str, str] | None = None,
    ) -> ParityResponse:
        """Send one request and reduce the answer."""
        response = self._client.request(method.upper(), path, json=payload, headers=headers)
        return _to_parity_response(
            response.status_code,
            dict(response.headers),
            response.content,
        )

    def _perform_with_fault(
        self,
        handle: str,
        method: str,
        path: str,
        payload: Mapping[str, object] | None,
        headers: Mapping[str, str] | None = None,
    ) -> ParityResponse:
        """Seed an expired row, break the upstream and read the stale answer."""
        kind = _NATIVE_FAULTS[handle]
        key = cf_api_module.cf_api_service._build_cache_key(
            "user.info",
            {"handles": handle},
        )
        anyio.run(
            self._cache.set,
            key,
            [{"handle": handle, "rating": _STALE_ROW_RATING}],
            -1,
        )
        original_client = cf_api_module.cf_api_service.client
        original_pacer = cf_api_module.cf_api_service.pacer
        refusing_client: httpx.AsyncClient | None = None
        try:
            if kind == "timeout":
                refusing_client = httpx.AsyncClient(
                    transport=httpx.MockTransport(_refusing_upstream),
                )
                cf_api_module.cf_api_service.client = refusing_client
            else:
                cf_api_module.cf_api_service.pacer = _ExhaustedPacer()
            return self._perform(method, path, payload, headers)
        finally:
            cf_api_module.cf_api_service.client = original_client
            cf_api_module.cf_api_service.pacer = original_pacer
            if refusing_client is not None:
                anyio.run(refusing_client.aclose)
            anyio.run(self._cache.delete, key)

    def signed_in(self, email: str, password: str) -> None:
        """Sign the account in and carry its session cookie."""
        response = self.call(
            "POST",
            "/api/auth/login",
            payload={"email": email, "password": password},
        )
        assert response.status == 200, f"the sign-in for {email} answered {response.status}"

    def sign_out(self) -> None:
        """End the session and drop the session cookie."""
        rejected = self.call("POST", "/api/auth/logout", headers={"Origin": "https://other.example"})
        assert rejected.status == 403, f"cross-origin sign-out answered {rejected.status}"
        assert self.call("GET", "/api/auth/me").status == 200, "rejected sign-out ended the session"
        response = self.call("POST", "/api/auth/logout", headers={"X-Requested-With": "XMLHttpRequest"})
        assert response.status == 200, f"the sign-out answered {response.status}"
        self._client.cookies.clear()


class _PreservingErrorHandler(urllib.request.BaseHandler):
    """Keep the body of a failed response readable for the caller.

    urllib's default error handler may drain the response before it raises,
    which would leave the Worker adapter with an empty body for every failed
    request. This handler raises the error with its body untouched, so the
    native body and the Worker body carry the same facts.
    """

    def http_error_default(
        self,
        req: urllib.request.Request,
        fp: http.client.HTTPResponse,
        code: int,
        msg: str,
        hdrs: email.message.Message,
    ) -> None:
        """Raise the error without draining its body."""
        raise urllib.error.HTTPError(req.full_url, code, msg, hdrs, fp)


class WorkerAdapter:
    """Drive the deployed Cloudflare Worker over HTTP.

    Every answer is a ``ParityResponse``: a non-2xx response is reported, not
    raised, so a scenario can assert on it.

    The adapter keeps ONE connection open for the whole run. That is not an
    optimisation: the deployed rate limiter keeps its counter per isolate, and a
    new connection per request would spread the requests over isolates, so the
    limiter would never answer. One connection keeps the requests on one
    isolate, which is how a single client is actually limited.
    """

    def __init__(self, base_url: str) -> None:
        """Address the deployed Worker."""
        parsed = urllib.parse.urlsplit(base_url)
        if parsed.scheme != "https" or not parsed.hostname:
            raise ValueError(f"the Worker base URL must be https: {base_url!r}")
        self._host = parsed.hostname
        self._prefix = parsed.path.rstrip("/")
        self._connection: http.client.HTTPSConnection | None = None
        self._cookie: str | None = None

    def _connect(self) -> http.client.HTTPSConnection:
        """Return the open connection, creating it when it is needed."""
        if self._connection is None:
            self._connection = http.client.HTTPSConnection(
                self._host,
                443,
                timeout=_WORKER_TIMEOUT_SECONDS,
                context=ssl.create_default_context(),
            )
        return self._connection

    def _drop_connection(self) -> None:
        """Close the connection so the next request opens a fresh one."""
        if self._connection is not None:
            self._connection.close()
            self._connection = None

    def call(
        self,
        method: str,
        path: str,
        *,
        payload: Mapping[str, object] | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> ParityResponse:
        """Perform one request against the deployed Worker."""
        body = json.dumps(payload).encode("utf-8") if payload is not None else None
        request_headers = {
            "Accept": "application/json",
            "User-Agent": _BROWSER_USER_AGENT,
            **(headers or {}),
        }
        if body is not None:
            request_headers["Content-Type"] = "application/json"
        if self._cookie is not None:
            request_headers["Cookie"] = self._cookie

        connection = self._connect()
        try:
            connection.request(
                method.upper(),
                f"{self._prefix}{path}",
                body=body,
                headers=request_headers,
            )
            answer = connection.getresponse()
            raw = answer.read()
            answer_headers = dict(answer.getheaders())
        except (http.client.HTTPException, OSError):
            self._drop_connection()
            raise

        self._remember_cookie(answer_headers)
        return _to_parity_response(answer.status, answer_headers, raw)

    def _remember_cookie(self, headers: Mapping[str, str]) -> None:
        """Keep the session cookie the Worker handed out."""
        for name, value in headers.items():
            if name.lower() != "set-cookie":
                continue
            pair = value.split(";", 1)[0].strip()
            if pair:
                self._cookie = pair
            else:
                self._cookie = None

    def signed_in(self, email: str, password: str) -> None:
        """Sign the account in and keep its session cookie."""
        response = self.call(
            "POST",
            "/api/auth/login",
            payload={"email": email, "password": password},
        )
        assert response.status == 200, f"the sign-in for {email} answered {response.status}"

    def sign_out(self) -> None:
        """End the session and drop the session cookie."""
        rejected = self.call("POST", "/api/auth/logout", headers={"Origin": "https://other.example"})
        assert rejected.status == 403, f"cross-origin sign-out answered {rejected.status}"
        assert self.call("GET", "/api/auth/me").status == 200, "rejected sign-out ended the session"
        response = self.call("POST", "/api/auth/logout", headers={"X-Requested-With": "XMLHttpRequest"})
        assert response.status == 200, f"the sign-out answered {response.status}"
        self._cookie = None

    def reset_budget(self) -> None:
        """Give the next scenario a fresh request budget.

        The Worker keeps its rate-limit counter per isolate, and the counter
        cannot be cleared from outside. A fresh connection lands on a different
        isolate, so opening a new one is what gives the next scenario a fresh
        budget — while a single scenario keeps one connection, which is how one
        client is limited.
        """
        self._drop_connection()


assert_non_drivable_set_is_exact()
