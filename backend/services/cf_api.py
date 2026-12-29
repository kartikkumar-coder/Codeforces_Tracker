"""Codeforces API service for fetching user data."""
import json
import logging
import re
import sys
import time
from contextvars import ContextVar
from datetime import datetime
from typing import Any, Dict, Final, List, Optional

import httpx

from backend.config import get_settings
from backend.services.cache import cache_service
from backend.services.operational_metrics import upstream_event
from backend.services.pacing import Pacer, PacerQuotaExhausted, get_global_pacer
from backend.services.upstream import (
    CodeforcesAPIError,
    map_status_error,
    read_upstream_result,
)
from backend.services.worker_upstream import WorkerUpstreamClient
from backend.models import (
    CFUser,
    CFRatingChange,
    CFSubmission,
    CFContest,
    UserStatsResponse,
)

logger = logging.getLogger(__name__)


def _runs_on_worker_runtime() -> bool:
    """Report whether the service runs on the Cloudflare Worker runtime."""
    return sys.platform == "emscripten"


#: The response header that tells a client the payload came from an expired
#: cache row because the upstream refused the request.
STALE_HEADER_NAME: Final = "X-CF-Stale"
#: The response header that tells a client whether the payload came from the
#: cache or from an upstream request.
CACHE_HEADER_NAME: Final = "X-CF-Cache"
STALE_EXPIRY_HEADER_NAME: Final = "X-CF-Cache-Expired-At"

#: Count stale fallbacks in this task. Compound operations can detect a new
#: fallback even if an earlier call in the same task was already stale.
_stale_response: ContextVar[int] = ContextVar("cf_stale_response", default=0)
_stale_expiry: ContextVar[float | None] = ContextVar("cf_stale_expiry", default=None)

#: Whether the last upstream decision was a cache hit or a cache miss.
_cache_state: ContextVar[str] = ContextVar("cf_cache_state", default="")


class CodeforcesAPIService:
    """Service for interacting with Codeforces API."""

    def __init__(self, pacer: Pacer | None = None) -> None:
        """Service for interacting with Codeforces API."""
        self.settings = get_settings()
        self.client: httpx.AsyncClient | WorkerUpstreamClient | None = None
        self.pacer = pacer if pacer is not None else get_global_pacer()

    async def _get_client(self) -> httpx.AsyncClient | WorkerUpstreamClient:
        """Get or create the client that reaches the upstream.

        The Worker runtime has no TLS socket support, so there the request runs
        inside the platform's global Durable Object instead.
        """
        if self.client is None or self.client.is_closed:
            if _runs_on_worker_runtime():
                self.client = WorkerUpstreamClient()
            else:
                self.client = httpx.AsyncClient(
                    timeout=httpx.Timeout(self.settings.cf_api_timeout),
                    limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
                )
        return self.client

    async def close(self) -> None:
        """Close HTTP client."""
        if self.client and not self.client.is_closed:
            await self.client.aclose()

    def is_stale_response(self) -> bool:
        """Report whether the current request served stale cached data."""
        return _stale_response.get() > 0

    def cache_state(self) -> str:
        """Report the last upstream decision: "hit", "miss" or ""."""
        return _cache_state.get()

    def record_local_cache_hit(self, elapsed_ms: int) -> None:
        """Record a fresh derived-cache hit without making an upstream request."""
        _cache_state.set("hit")
        upstream_event("cache", "hit", elapsed_ms)

    def stale_expired_at(self) -> int | None:
        """Return the earliest fallback expiry in Unix milliseconds."""
        expiry = _stale_expiry.get()
        return int(expiry * 1000) if expiry is not None else None

    async def _stale_cached(self, key: str) -> Any | None:
        """Read a fallback and retain the oldest expiry for compound responses."""
        entry = await cache_service.get_expired_entry(key)
        if entry is None or entry[0] is None:
            return None
        value, expiry = entry
        _stale_response.set(_stale_response.get() + 1)
        previous = _stale_expiry.get()
        _stale_expiry.set(expiry if previous is None else min(previous, expiry))
        return value

    def _build_cache_key(self, endpoint: str, params: Dict[str, Any]) -> str:
        """Build cache key from endpoint and params."""
        # Normalize handles to lowercase for consistent caching
        normalized_params = {}
        for k, v in params.items():
            if k in ("handle", "handles") and isinstance(v, str):
                normalized_params[k] = v.lower()
            else:
                normalized_params[k] = v
        return f"cf:{endpoint}:{json.dumps(normalized_params, sort_keys=True)}"

    async def _request(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        use_cache: bool = True,
        force_refresh: bool = False,
    ) -> Any:
        """Measure cache decisions without recording endpoints or request inputs."""
        started = time.monotonic()
        stale_before = _stale_response.get()
        _cache_state.set("")
        outcome = "error"
        try:
            result = await self._request_cached(endpoint, params, use_cache, force_refresh)
            outcome = "stale" if _stale_response.get() > stale_before else _cache_state.get() or "miss"
            return result
        finally:
            upstream_event("cache", outcome, round((time.monotonic() - started) * 1000))

    async def _request_cached(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        use_cache: bool = True,
        force_refresh: bool = False,
    ) -> Any:
        """Make request to Codeforces API with caching and a stale fallback.

        A fresh cache row is served without touching the upstream. When the
        upstream refuses, the expired row for the same key is served instead
        and the response is marked stale. A genuine miss still raises the
        mapped error.
        """
        params = params or {}
        cache_key = self._build_cache_key(endpoint, params)

        # Check cache first
        if use_cache and not force_refresh:
            cached = await cache_service.get(cache_key)
            if cached is not None:
                logger.debug(f"Cache hit for {endpoint}")
                _cache_state.set("hit")
                return cached
        _cache_state.set("miss")

        try:
            return await self._request_upstream(endpoint, params, cache_key, use_cache)
        except CodeforcesAPIError as error:
            if not (use_cache and error.upstream_refusal):
                raise
            stale = await self._stale_cached(cache_key)
            if stale is None:
                raise
            logger.warning(
                f"Serving stale cached data for {endpoint} after an upstream refusal"
            )
            return stale
        except PacerQuotaExhausted as error:
            # The shared upstream budget is gone. Serve what we have; never
            # bypass the pacer to catch up, and never issue an upstream call.
            stale = await self._stale_cached(cache_key) if use_cache else None
            if stale is None:
                raise CodeforcesAPIError(
                    "Codeforces request budget is temporarily exhausted",
                    status_code=503,
                    upstream_refusal=True,
                ) from error
            logger.warning(
                f"Serving stale cached data for {endpoint}: upstream budget spent"
            )
            return stale

    async def _request_upstream(
        self,
        endpoint: str,
        params: Dict[str, Any],
        cache_key: str,
        use_cache: bool,
    ) -> Any:
        """Make the upstream request and map its failures."""
        client = await self._get_client()
        url = f"{self.settings.cf_api_base}/{endpoint}"

        try:
            logger.debug("Requesting upstream endpoint")
            await self.pacer.acquire()
            response = await client.get(url, params=params)
            response.raise_for_status()
        except httpx.HTTPStatusError as e:
            raise map_status_error(endpoint, e.response)
        except httpx.TimeoutException:
            logger.error(f"Timeout for {endpoint}")
            raise CodeforcesAPIError(
                "Request timed out",
                status_code=504,
                upstream_refusal=True,
            )
        except httpx.RequestError as e:
            logger.error("Upstream request failed (%s)", type(e).__name__)
            raise CodeforcesAPIError(
                f"Request failed: {str(e)}",
                status_code=500,
                upstream_refusal=True,
            )

        result = read_upstream_result(endpoint, response)

        if use_cache:
            await cache_service.set(cache_key, result)

        return result

    async def get_user_info(self, handle: str) -> CFUser:
        """Get user info by handle."""
        result = await self._request("user.info", {"handles": handle})
        if not result:
            raise CodeforcesAPIError("User not found", status_code=404)
        return CFUser.model_validate(result[0])

    async def _stale_single(self, handle: str) -> Any | None:
        """Return the expired per-handle row and mark the response stale."""
        return await self._stale_cached(
            self._build_cache_key("user.info", {"handles": handle})
        )

    async def _stale_batch(self, batch_key: str) -> Any | None:
        """Return the expired batch row and mark the response stale."""
        return await self._stale_cached(batch_key)

    async def get_users_info(self, handles: List[str]) -> Dict[str, Optional[CFUser]]:
        """Resolve normalized handles with one batched Codeforces request when possible."""
        normalized_handles = list(dict.fromkeys(handle.strip().lower() for handle in handles))
        raw_users: Dict[str, Dict[str, Any]] = {}
        unresolved: set[str] = set()
        misses: List[str] = []
        served_from_cache = False

        for handle in normalized_handles:
            cached = await cache_service.get(
                self._build_cache_key("user.info", {"handles": handle})
            )
            if cached is None:
                misses.append(handle)
            else:
                served_from_cache = True
                if cached:
                    raw_users[handle] = cached[0]
                else:
                    unresolved.add(handle)

        if misses:
            batch_key = self._build_cache_key(
                "user.info.batch",
                {"handles": ";".join(normalized_handles)},
            )
            cached_batch = await cache_service.get(batch_key)
            if cached_batch is not None:
                served_from_cache = True
                stale_served = False
                for raw_user in cached_batch.get("users", []):
                    returned_handle = str(raw_user.get("handle", "")).lower()
                    if returned_handle in normalized_handles:
                        raw_users[returned_handle] = raw_user
                unresolved.update(set(normalized_handles) - raw_users.keys())
            else:
                remaining = misses.copy()
                # For Codeforces' documented invalid-handle response, each retry removes one
                # bad handle. The loop therefore makes at most one request per handle, no worse
                # than the previous per-friend lookup, and exactly one when all handles exist.
                stale_served = False
                while remaining:
                    stale_before = _stale_response.get()
                    try:
                        try:
                            result = await self._request(
                                "user.info",
                                {"handles": ";".join(remaining)},
                            )
                        except PacerQuotaExhausted as exhausted:
                            # A spent upstream budget is a refusal as well, so
                            # the stale fallback below has to see it as one.
                            raise CodeforcesAPIError(
                                "Upstream refused the request",
                                status_code=503,
                                upstream_refusal=True,
                            ) from exhausted
                    except CodeforcesAPIError as error:
                        stale_served = False
                        if error.upstream_refusal:
                            stale_batch = await self._stale_batch(batch_key)
                            if stale_batch is not None:
                                stale_served = True
                                for raw_user in stale_batch.get("users", []):
                                    returned_handle = str(raw_user.get("handle", "")).lower()
                                    if returned_handle in normalized_handles:
                                        raw_users[returned_handle] = raw_user
                            for handle in remaining:
                                stale_single = await self._stale_single(handle)
                                if stale_single is None:
                                    continue
                                stale_served = True
                                if stale_single:
                                    raw_users[handle] = stale_single[0]
                            if stale_served:
                                unresolved.update(set(remaining) - raw_users.keys())
                                break
                        if error.status_code == 429:
                            raise
                        invalid_handle = None
                        if error.status_code in (400, 404) and error.detail:
                            match = re.search(
                                r"User with handle\s+(\S+)\s+not found",
                                error.detail,
                                flags=re.IGNORECASE,
                            )
                            if match:
                                candidate = match.group(1).strip().lower()
                                if candidate in remaining:
                                    invalid_handle = candidate
                        if invalid_handle is not None:
                            unresolved.add(invalid_handle)
                            remaining.remove(invalid_handle)
                            continue
                        for handle in remaining:
                            stale_before = _stale_response.get()
                            try:
                                individual_result = await self._request(
                                    "user.info",
                                    {"handles": handle},
                                )
                            except CodeforcesAPIError as individual_error:
                                if individual_error.status_code == 429:
                                    raise
                                if individual_error.status_code in (400, 404):
                                    unresolved.add(handle)
                                    continue
                                raise
                            if _stale_response.get() != stale_before:
                                stale_served = True
                            if individual_result:
                                raw_handle = str(individual_result[0].get("handle", "")).lower()
                                raw_users[raw_handle] = individual_result[0]
                            else:
                                unresolved.add(handle)
                        break
                    if _stale_response.get() != stale_before:
                        stale_served = True
                    for raw_user in result:
                        returned_handle = str(raw_user.get("handle", "")).lower()
                        if returned_handle in remaining:
                            raw_users[returned_handle] = raw_user
                    unresolved.update(set(remaining) - raw_users.keys())
                    break

            if not stale_served:
                for handle, raw_user in raw_users.items():
                    single_value: Any = [raw_user]
                    single_key = self._build_cache_key("user.info", {"handles": handle})
                    await cache_service.set(single_key, single_value)
                for handle in unresolved:
                    unresolved_value: Any = []
                    single_key = self._build_cache_key("user.info", {"handles": handle})
                    await cache_service.set(single_key, unresolved_value)
                await cache_service.set(batch_key, {"users": list(raw_users.values())})

        _cache_state.set("hit" if served_from_cache else "miss")

        users: Dict[str, Optional[CFUser]] = {}
        for handle in normalized_handles:
            raw_user = raw_users.get(handle)
            users[handle] = CFUser.model_validate(raw_user) if raw_user else None
        return users

    async def get_user_rating_history(self, handle: str) -> List[CFRatingChange]:
        """Get user rating history."""
        result = await self._request("user.rating", {"handle": handle})
        return [CFRatingChange.model_validate(r) for r in result]

    async def get_user_submissions(
        self,
        handle: str,
        count: int = 10000,
        from_page: int = 1,
        fresh: bool = False,
    ) -> List[CFSubmission]:
        """Get submissions, optionally bypassing cache after an official submit."""
        params = {
            "handle": handle,
            "from": from_page,
            "count": min(count, 10000),
        }
        if fresh:
            result = await self._request("user.status", params, force_refresh=True)
        else:
            result = await self._request("user.status", params)
        return [CFSubmission.model_validate(s) for s in result]

    async def get_contests(self, gym: bool = False, fresh: bool = False) -> List[CFContest]:
        """Get all contests."""
        params = {"gym": str(gym).lower()}
        if fresh:
            result = await self._request("contest.list", params, force_refresh=True)
        else:
            result = await self._request("contest.list", params)
        return [CFContest.model_validate(c) for c in result]

    async def get_problemset(self) -> Dict[str, Any]:
        """Get problemset."""
        return await self._request("problemset.problems", {})

    async def get_user_stats(self, handle: str) -> UserStatsResponse:
        """Get comprehensive user stats (aggregated from multiple endpoints)."""
        user = await self.get_user_info(handle)
        submissions = await self.get_user_submissions(handle)
        rating_history = await self.get_user_rating_history(handle)

        # Calculate stats
        stats = self._calculate_stats(submissions, rating_history, user)

        # Build heatmap
        heatmap = self._build_heatmap(submissions)

        return UserStatsResponse(
            handle=handle,
            user=user,
            rating_history=[
                {
                    "contest_id": r.contestId,
                    "contest_name": r.contestName,
                    "date": datetime.fromtimestamp(r.ratingUpdateTimeSeconds).strftime("%Y-%m-%d"),
                    "rank": r.rank,
                    "old_rating": r.oldRating,
                    "new_rating": r.newRating,
                    "change": r.newRating - r.oldRating,
                }
                for r in rating_history
            ],
            stats=stats,
            heatmap=heatmap,
        )

    def _calculate_stats(
        self,
        submissions: List[CFSubmission],
        rating_history: List[CFRatingChange],
        user: CFUser,
    ) -> Dict[str, Any]:
        """Calculate comprehensive statistics from submissions and rating history."""
        # Basic counts
        accepted = [s for s in submissions if s.verdict == "OK"]
        solved_problems: Dict[str, CFSubmission] = {}
        attempted_problems: set[str] = set()

        for sub in accepted:
            key = f"{sub.problem.get('contestId', '')}{sub.problem.get('index', '')}"
            if key not in solved_problems or sub.creationTimeSeconds < solved_problems[key].creationTimeSeconds:
                solved_problems[key] = sub

        for sub in submissions:
            key = f"{sub.problem.get('contestId', '')}{sub.problem.get('index', '')}"
            attempted_problems.add(key)

        tag_dist: Dict[str, int] = {}
        lang_dist: Dict[str, int] = {}
        verdict_dist: Dict[str, int] = {}

        for sub in solved_problems.values():
            prob = sub.problem
            for tag in prob.get("tags", []):
                tag_dist[tag] = tag_dist.get(tag, 0) + 1

        for sub in submissions:
            lang = sub.programmingLanguage or "Unknown"
            lang_dist[lang] = lang_dist.get(lang, 0) + 1
            verdict = sub.verdict or "UNKNOWN"
            verdict_dist[verdict] = verdict_dist.get(verdict, 0) + 1

        return {
            "total_submissions": len(submissions),
            "problems_solved": len(solved_problems),
            "problems_attempted": len(attempted_problems),
            "current_rating": user.rating,
            "max_rating": user.maxRating,
            "current_rank": user.rank,
            "max_rank": user.maxRank,
            "verdict_distribution": sorted(verdict_dist.items(), key=lambda x: x[1], reverse=True),
            "top_tags": sorted(tag_dist.items(), key=lambda x: x[1], reverse=True)[:20],
            "languages": sorted(lang_dist.items(), key=lambda x: x[1], reverse=True)[:10],
        }

    def _build_heatmap(self, submissions: List[CFSubmission]) -> List[Dict[str, Any]]:
        """Build heatmap data from submissions."""
        daily: Dict[str, int] = {}
        for sub in submissions:
            date = datetime.fromtimestamp(sub.creationTimeSeconds).strftime("%Y-%m-%d")
            daily[date] = daily.get(date, 0) + 1
        return [{"date": k, "count": v} for k, v in sorted(daily.items())]


# Global service instance
cf_api_service = CodeforcesAPIService()
