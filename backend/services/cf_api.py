"""Codeforces API service for fetching user data."""
import json
import logging
import re
import sys
from datetime import datetime
from typing import Any, Dict, Final, List, Optional

import httpx

from backend.config import get_settings
from backend.services.cache import cache_service
from backend.services.pacing import Pacer, get_global_pacer
from backend.services.worker_upstream import WorkerUpstreamClient
from backend.models import (
    CFUser,
    CFRatingChange,
    CFSubmission,
    CFContest,
    UserStatsResponse,
)

logger = logging.getLogger(__name__)

# Codeforces answers HTTP 400 with a "not found" comment for unknown handles.
_USER_NOT_FOUND_COMMENT: Final[re.Pattern[str]] = re.compile(
    r"user with handle\s+\S+\s+not found",
    re.IGNORECASE,
)


class CodeforcesAPIError(Exception):
    """Custom exception for Codeforces API errors."""
    def __init__(self, message: str, status_code: int = 400, detail: Optional[str] = None):
        super().__init__(message)
        self.status_code = status_code
        self.detail = detail


def _runs_on_worker_runtime() -> bool:
    """Report whether the service runs on the Cloudflare Worker runtime."""
    return sys.platform == "emscripten"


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
    ) -> Any:
        """Make request to Codeforces API with caching."""
        params = params or {}
        cache_key = self._build_cache_key(endpoint, params)

        # Check cache first
        if use_cache:
            cached = await cache_service.get(cache_key)
            if cached is not None:
                logger.debug(f"Cache hit for {endpoint}")
                return cached

        # Make API request
        client = await self._get_client()
        url = f"{self.settings.cf_api_base}/{endpoint}"

        try:
            logger.debug(f"Requesting {url} with params: {params}")
            await self.pacer.acquire()
            response = await client.get(url, params=params)
            response.raise_for_status()
        except httpx.HTTPStatusError as e:
            logger.error(f"HTTP error for {endpoint}: {e.response.status_code} - {e.response.text}")
            if e.response.status_code == 404:
                raise CodeforcesAPIError("Resource not found", status_code=404)
            elif e.response.status_code == 429:
                raise CodeforcesAPIError("Rate limit exceeded", status_code=429)
            detail = None
            if e.response.status_code == 400:
                try:
                    payload = e.response.json()
                except ValueError:
                    payload = {}
                comment = payload.get("comment") if isinstance(payload, dict) else None
                if isinstance(comment, str):
                    detail = comment
                    if _USER_NOT_FOUND_COMMENT.search(comment):
                        raise CodeforcesAPIError(
                            "User not found",
                            status_code=404,
                            detail=detail,
                        )
            raise CodeforcesAPIError(
                f"API error: {e.response.status_code}",
                status_code=e.response.status_code,
                detail=detail,
            )
        except httpx.TimeoutException:
            logger.error(f"Timeout for {endpoint}")
            raise CodeforcesAPIError("Request timed out", status_code=504)
        except httpx.RequestError as e:
            logger.error(f"Request error for {endpoint}: {str(e)}")
            raise CodeforcesAPIError(f"Request failed: {str(e)}", status_code=500)

        data = response.json()

        if data.get("status") != "OK":
            comment = data.get("comment", "Unknown error")
            logger.warning(f"Codeforces API error: {comment}")
            if "call limit exceeded" in comment.lower():
                raise CodeforcesAPIError("Rate limit exceeded", status_code=429, detail=comment)
            if _USER_NOT_FOUND_COMMENT.search(comment):
                raise CodeforcesAPIError("User not found", status_code=404, detail=comment)
            raise CodeforcesAPIError(comment, status_code=400, detail=comment)

        result = data["result"]

        # Cache the result
        if use_cache:
            await cache_service.set(cache_key, result)

        return result

    async def get_user_info(self, handle: str) -> CFUser:
        """Get user info by handle."""
        result = await self._request("user.info", {"handles": handle})
        if not result:
            raise CodeforcesAPIError("User not found", status_code=404)
        return CFUser.model_validate(result[0])

    async def get_users_info(self, handles: List[str]) -> Dict[str, Optional[CFUser]]:
        """Resolve normalized handles with one batched Codeforces request when possible."""
        normalized_handles = list(dict.fromkeys(handle.strip().lower() for handle in handles))
        raw_users: Dict[str, Dict[str, Any]] = {}
        unresolved: set[str] = set()
        misses: List[str] = []

        for handle in normalized_handles:
            cached = await cache_service.get(
                self._build_cache_key("user.info", {"handles": handle})
            )
            if cached is None:
                misses.append(handle)
            elif cached:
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
                while remaining:
                    try:
                        result = await self._request(
                            "user.info",
                            {"handles": ";".join(remaining)},
                        )
                    except CodeforcesAPIError as error:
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
                            if individual_result:
                                raw_handle = str(individual_result[0].get("handle", "")).lower()
                                raw_users[raw_handle] = individual_result[0]
                            else:
                                unresolved.add(handle)
                        break
                    for raw_user in result:
                        returned_handle = str(raw_user.get("handle", "")).lower()
                        if returned_handle in remaining:
                            raw_users[returned_handle] = raw_user
                    unresolved.update(set(remaining) - raw_users.keys())
                    break

            for handle, raw_user in raw_users.items():
                single_value: Any = [raw_user]
                single_key = self._build_cache_key("user.info", {"handles": handle})
                await cache_service.set(single_key, single_value)
            for handle in unresolved:
                unresolved_value: Any = []
                single_key = self._build_cache_key("user.info", {"handles": handle})
                await cache_service.set(single_key, unresolved_value)
            await cache_service.set(batch_key, {"users": list(raw_users.values())})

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
    ) -> List[CFSubmission]:
        """Get user submissions."""
        result = await self._request("user.status", {
            "handle": handle,
            "from": from_page,
            "count": min(count, 10000),
        })
        return [CFSubmission.model_validate(s) for s in result]

    async def get_contests(self, gym: bool = False) -> List[CFContest]:
        """Get all contests."""
        result = await self._request("contest.list", {"gym": str(gym).lower()})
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
