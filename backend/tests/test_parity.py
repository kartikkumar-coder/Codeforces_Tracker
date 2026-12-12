"""The parity suite: the native app and the deployed Worker must agree.

The suite runs in NATIVE mode when ``CF_WORKER_BASE_URL`` is unset, which is what
the repository's own test command runs. When the variable IS set — which is what
the dedicated CI step does after ``wrangler deploy`` — the suite runs BOTH
runtimes and compares their normalised results. A mismatch fails the run, and a
Worker that cannot be reached in that step fails the run too: an unavailable
Worker is never a silent skip.
"""
from __future__ import annotations

import os
from collections.abc import Mapping

import pytest

from parity_harness import (
    NON_DRIVABLE_ON_WORKER,
    SCENARIOS,
    NativeAdapter,
    ParityAdapter,
    ParityResponse,
    WorkerAdapter,
    assert_non_drivable_set_is_exact,
    drivable_ids,
    run_scenarios,
    worker_base_url,
)


class TamperedAdapter:
    """An adapter that hides one account's friend list from the caller.

    It is the deliberate defect the suite must catch: the ownership check is
    skipped, so one account can see another account's list.
    """

    def __init__(self, inner: ParityAdapter) -> None:
        """Wrap the adapter whose answers are tampered with."""
        self._inner = inner

    def call(
        self,
        method: str,
        path: str,
        *,
        payload: Mapping[str, object] | None = None,
    ) -> ParityResponse:
        """Answer like the wrapped adapter, except for the friend list."""
        response = self._inner.call(method, path, payload=payload)
        if method == "GET" and path.endswith("/auth/friends"):
            return ParityResponse(
                status=response.status,
                body={"success": True, "data": {"friends": [], "count": 0}},
                headers=response.headers,
            )
        return response

    def signed_in(self, email: str, password: str) -> None:
        """Sign the wrapped adapter in."""
        self._inner.signed_in(email, password)

    def sign_out(self) -> None:
        """Sign the wrapped adapter out."""
        self._inner.sign_out()

    def reset_budget(self) -> None:
        """Give the wrapped adapter a fresh request budget."""
        self._inner.reset_budget()


def _native_results() -> dict[str, object]:
    """Run the suite natively. Every scenario runs here, including the two faults."""
    with NativeAdapter() as adapter:
        return run_scenarios(adapter, drivable=drivable_ids())


def test_the_non_drivable_set_is_exactly_the_two_faults() -> None:
    """The gap between the runtimes can never grow silently."""
    assert_non_drivable_set_is_exact()


def test_every_scenario_is_defined() -> None:
    """The suite covers every scenario the platform promises."""
    assert len(SCENARIOS) == 13
    assert len({scenario.id for scenario in SCENARIOS}) == 13


def test_the_native_run_proves_every_scenario() -> None:
    """Every scenario behaves as the platform promises."""
    results = _native_results()

    assert set(results) == {scenario.id for scenario in SCENARIOS}
    for scenario_id, result in results.items():
        assert isinstance(result, Mapping), scenario_id
        assert result != {"status": "not_drivable_on_deployed_worker"}, scenario_id


def test_the_deployed_worker_agrees_with_the_native_app() -> None:
    """The two runtimes produce the same normalised result set."""
    base_url = worker_base_url()
    if base_url is None:
        pytest.skip(
            "CF_WORKER_BASE_URL is not set: the Worker half runs in its own CI step, "
            "after wrangler deploy"
        )

    native = _native_results()
    worker = run_scenarios(
        WorkerAdapter(base_url),
        drivable=drivable_ids(NON_DRIVABLE_ON_WORKER),
    )

    comparable = drivable_ids(NON_DRIVABLE_ON_WORKER)
    assert {key: native[key] for key in comparable} == {
        key: worker[key] for key in comparable
    }


def test_a_broken_adapter_is_caught() -> None:
    """One doctored answer is enough to fail the run.

    The scenarios assert their own expectations, so a doctored response fails
    the scenario that depends on it — which is exactly the "one mismatch, then
    a non-zero exit" the suite has to produce.
    """
    with pytest.raises(AssertionError):
        with NativeAdapter() as adapter:
            run_scenarios(
                TamperedAdapter(adapter),
                drivable=drivable_ids(NON_DRIVABLE_ON_WORKER),
            )


def test_the_worker_mode_is_selected_by_the_environment() -> None:
    """The mode follows the environment variable the CI step sets."""
    configured = os.environ.get("CF_WORKER_BASE_URL", "").strip()

    assert (worker_base_url() is not None) is bool(configured)
