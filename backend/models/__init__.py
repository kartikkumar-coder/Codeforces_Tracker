"""Pydantic models for the backend API."""
from typing import Annotated, Any, Dict, Generic, List, Literal, Optional, TypeVar
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

T = TypeVar('T')


# Codeforces API Models
class CFUser(BaseModel):
    """Codeforces user model."""
    model_config = ConfigDict(populate_by_name=True)

    handle: str
    email: Optional[str] = None
    vkId: Optional[str] = Field(None, alias='vk_id')
    openId: Optional[str] = Field(None, alias='open_id')
    firstName: Optional[str] = Field(None, alias='first_name')
    lastName: Optional[str] = Field(None, alias='last_name')
    country: Optional[str] = None
    city: Optional[str] = None
    organization: Optional[str] = None
    contribution: int = 0
    rank: str = "unrated"
    rating: int = 0
    maxRank: str = Field("unrated", alias='max_rank')
    maxRating: int = Field(0, alias='max_rating')
    lastOnlineTimeSeconds: int = Field(0, alias='last_online_time_seconds')
    registrationTimeSeconds: int = Field(0, alias='registration_time_seconds')
    friendOfCount: int = Field(0, alias='friend_of_count')
    avatar: str = ""
    titlePhoto: Optional[str] = Field(None, alias='title_photo')


class CFRatingChange(BaseModel):
    """Codeforces rating change model."""
    model_config = ConfigDict(populate_by_name=True)

    contestId: int = Field(..., alias='contest_id')
    contestName: str = Field(..., alias='contest_name')
    handle: str
    rank: int
    ratingUpdateTimeSeconds: int = Field(..., alias='rating_update_time_seconds')
    oldRating: int = Field(..., alias='old_rating')
    newRating: int = Field(..., alias='new_rating')


class CFSubmission(BaseModel):
    """Codeforces submission model."""
    model_config = ConfigDict(populate_by_name=True)

    id: int
    contestId: Optional[int] = Field(None, alias='contest_id')
    creationTimeSeconds: int = Field(..., alias='creation_time_seconds')
    relativeTimeSeconds: int = Field(..., alias='relative_time_seconds')
    problem: Dict[str, Any]
    verdict: Optional[str] = None
    programmingLanguage: Optional[str] = Field(None, alias='programming_language')
    passedTestCount: Optional[int] = Field(None, alias='passed_test_count')
    timeConsumedMillis: Optional[int] = Field(None, alias='time_consumed_millis')
    memoryConsumedBytes: Optional[int] = Field(None, alias='memory_consumed_bytes')


class CFProblem(BaseModel):
    """Codeforces problem model."""
    model_config = ConfigDict(populate_by_name=True)

    contestId: Optional[int] = Field(None, alias='contest_id')
    problemsetName: Optional[str] = Field(None, alias='problemset_name')
    index: str
    name: str
    type: str
    points: Optional[float] = None
    rating: Optional[int] = None
    tags: List[str] = []


class CFContest(BaseModel):
    """Codeforces contest model."""
    model_config = ConfigDict(populate_by_name=True)

    id: int
    name: str
    type: str
    phase: str
    frozen: bool
    durationSeconds: int = Field(..., alias='duration_seconds')
    startTimeSeconds: int = Field(..., alias='start_time_seconds')
    relativeTimeSeconds: int = Field(..., alias='relative_time_seconds')
    preparedBy: Optional[str] = Field(None, alias='prepared_by')
    websiteUrl: Optional[str] = Field(None, alias='website_url')
    description: Optional[str] = None
    difficulty: Optional[int] = None
    kind: Optional[str] = None
    icpcRegion: Optional[str] = Field(None, alias='icpc_region')
    country: Optional[str] = None
    city: Optional[str] = None
    season: Optional[str] = None


# Internal Models
class CachedResponse(BaseModel):
    """Cached API response model."""
    key: str
    data: str
    expires_at: float


class UserStatsResponse(BaseModel):
    """User stats response model."""
    handle: str
    user: CFUser
    rating_history: List[Dict[str, Any]]
    stats: Dict[str, Any]
    heatmap: List[Dict[str, Any]]


# API Response Models
class APIResponse(BaseModel, Generic[T]):
    """Standard API response wrapper."""
    success: bool = True
    data: Optional[T] = None
    error: Optional[str] = None
    message: Optional[str] = None


class ErrorResponse(BaseModel):
    """Error response model."""
    success: bool = False
    error: str
    detail: Optional[str] = None
    status_code: int = 400


FriendHandle = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=24,
    ),
]


class FriendHandleRequest(BaseModel):
    """Request body for adding or removing an application-level friend."""
    model_config = ConfigDict(extra="forbid")

    friend_handle: FriendHandle


class FriendListEntry(BaseModel):
    """Stored application-level friend and its Codeforces resolution status."""
    handle: str
    status: Literal["resolved", "unresolved"]
    user: Optional[CFUser] = None


class FriendListResponse(BaseModel):
    """Application-level friend list response."""
    owner_handle: str
    friends: List[FriendListEntry]
    count: int
    limit: int


class FriendMutationResponse(BaseModel):
    """Application-level friend addition response."""
    owner_handle: str
    friend: FriendListEntry
    count: int
    limit: int


class FriendRemovalResponse(BaseModel):
    """Application-level friend removal response."""
    owner_handle: str
    friend_handle: str
    count: int
    limit: int


class HealthCheckResponse(BaseModel):
    """Health check response model."""
    status: str = "healthy"
    version: str
    timestamp: datetime
    uptime_seconds: float


# Query Parameters
class PaginationParams(BaseModel):
    """Pagination query parameters."""
    page: int = Field(1, ge=1)
    limit: int = Field(20, ge=1, le=100)


class SubmissionsQueryParams(BaseModel):
    """Submissions query parameters."""
    handle: str
    count: int = Field(1000, ge=1, le=10000)
    from_page: int = Field(1, ge=1, alias="from")


# Statistics Models
class VerdictDistribution(BaseModel):
    """Verdict distribution model."""
    verdict: str
    count: int


class TagStats(BaseModel):
    """Tag statistics model."""
    tag: str
    solved: int
    attempted: int
    solve_rate: float


class LanguageStats(BaseModel):
    """Language statistics model."""
    language: str
    count: int
    accepted: int
    success_rate: float


class RatingDistribution(BaseModel):
    """Rating distribution model."""
    rating: int
    count: int


class StreakData(BaseModel):
    """Streak data model."""
    current_streak: int
    max_streak: int
    last_submission_date: str


class ProblemStats(BaseModel):
    """Problem statistics model."""
    solved_count: int
    attempted_count: int
    rating_distribution: Dict[int, int]
    tag_distribution: Dict[str, int]
    language_distribution: Dict[str, int]
    verdict_distribution: Dict[str, int]
    heatmap_data: Dict[str, int]
    streak_data: StreakData


class UserProfileData(BaseModel):
    """Complete user profile data."""
    user: CFUser
    submissions: List[CFSubmission]
    rating_history: List[CFRatingChange]
    problem_stats: ProblemStats
    contests: List[CFContest]