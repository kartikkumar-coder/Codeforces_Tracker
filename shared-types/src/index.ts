/**
 * Shared TypeScript types for Codeforces Tracker
 * Used by both frontend and backend for type safety
 */

// ============================================
// Codeforces API Types
// ============================================

export interface CFUser {
  handle: string;
  email?: string;
  vkId?: string;
  openId?: string;
  firstName?: string;
  lastName?: string;
  country?: string;
  city?: string;
  organization?: string;
  contribution: number;
  rank: string;
  rating: number;
  maxRank: string;
  maxRating: number;
  lastOnlineTimeSeconds: number;
  registrationTimeSeconds: number;
  friendOfCount: number;
  avatar: string;
  titlePhoto?: string;
}

export type FriendEntryStatus = 'resolved' | 'unresolved';

export interface FriendListEntry {
  handle: string;
  status: FriendEntryStatus;
  user?: CFUser;
}

export interface FriendListResponse {
  ownerHandle: string;
  friends: FriendListEntry[];
  count: number;
  limit: number;
}

export interface FriendMutationResponse {
  ownerHandle: string;
  friend: FriendListEntry;
  count: number;
  limit: number;
}

export interface FriendRemovalResponse {
  ownerHandle: string;
  friendHandle: string;
  count: number;
  limit: number;
}

export interface CFProblem {
  contestId?: number;
  problemsetName?: string;
  index: string;
  name: string;
  type: string;
  points?: number;
  rating?: number;
  tags: string[];
}

export interface ProblemStatement {
  contest_id: number;
  index: string;
  name: string;
  statement_html: string;
  samples: Array<{ input: string; output: string }>;
  source_url: string;
  stale?: boolean;
}

export interface CFSubmission {
  id: number;
  contestId?: number | null;
  creationTimeSeconds: number;
  relativeTimeSeconds: number;
  problem: CFProblem;
  author: {
    contestId: number;
    members: Array<{
      handle: string;
      name?: string;
    }>;
  };
  programmingLanguage: string;
  verdict: string;
  testset: string;
  passedTestCount: number;
  timeConsumedMillis: number;
  memoryConsumedBytes: number;
}

export interface CFContest {
  id: number;
  name: string;
  type: string;
  phase: string;
  frozen: boolean;
  durationSeconds: number;
  startTimeSeconds: number;
  relativeTimeSeconds: number;
  preparedBy?: string;
  websiteUrl?: string;
  description?: string;
  difficulty?: number;
  kind?: string;
  icpcRegion?: string;
  country?: string;
  city?: string;
  season?: string;
}

export interface CFRatingChange {
  contestId: number;
  contestName: string;
  handle: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

// ============================================
// API Response Types
// ============================================

export interface APIResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface ErrorResponse {
  success: false;
  error: string;
  detail?: string;
  status_code: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ============================================
// Statistics Types
// ============================================

export interface VerdictDistribution {
  verdict: string;
  count: number;
}

export interface TagStats {
  tag: string;
  solved: number;
  attempted: number;
  solveRate: number;
}

export interface LanguageStats {
  language: string;
  count: number;
  accepted: number;
  successRate: number;
}

export interface RatingDistribution {
  rating: number;
  count: number;
}

export interface StreakData {
  currentStreak: number;
  maxStreak: number;
  lastSubmissionDate: string;
}

export interface HeatmapDataPoint {
  date: string;
  count: number;
}

export interface ProblemStats {
  solvedCount: number;
  attemptedCount: number;
  ratingDistribution: Record<number, number>;
  tagDistribution: Record<string, number>;
  languageDistribution: Record<string, number>;
  verdictDistribution: Record<string, number>;
  heatmapData: Record<string, number>;
  streakData: StreakData;
}

export interface UserProfileData {
  user: CFUser;
  submissions: CFSubmission[];
  ratingHistory: CFRatingChange[];
  problemStats: ProblemStats;
  contests: CFContest[];
}

// ============================================
// Backend Specific Types
// ============================================

export interface BackendUserStatsResponse {
  handle: string;
  user: CFUser;
  rating_history: Array<{
    contest_id: number;
    contest_name: string;
    date: string;
    rank: number;
    old_rating: number;
    new_rating: number;
    change: number;
  }>;
  stats: {
    total_submissions: number;
    problems_solved: number;
    problems_attempted: number;
    current_rating: number | null;
    max_rating: number | null;
    current_rank: string | null;
    max_rank: string | null;
    verdict_distribution: Array<[string, number]>;
    top_tags: Array<[string, number]>;
    languages: Array<[string, number]>;
  };
  heatmap: Array<{ date: string; count: number }>;
}

export interface BackendCacheStats {
  total_entries: number;
  valid_entries: number;
  expired_entries: number;
  max_size: number;
}

export interface BackendHealthResponse {
  status: string;
  version: string;
  timestamp: number;
  uptime_seconds: number;
}

// ============================================
// Frontend Specific Types
// ============================================

export interface RankInfo {
  name: string;
  color: string;
  bgColor: string;
  minRating: number;
  maxRating: number;
  abbreviation: string;
}

export interface ChartDataPoint {
  label: string;
  rating: number;
  index: number;
  change?: number;
  date?: number;
}

export interface ContestPerformanceData {
  label: string;
  rating: number;
  change: number;
}

export interface RatingDistributionChartData {
  rating: number;
  count: number;
}

// ============================================
// Utility Types
// ============================================

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

export type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>;

// ============================================
// Constants
// ============================================

export const RANKS: RankInfo[] = [
  { name: 'Legendary Grandmaster', color: '#ffcc00', bgColor: '#ffcc00', minRating: 3000, maxRating: 9999, abbreviation: 'LGM' },
  { name: 'International Grandmaster', color: '#ff6600', bgColor: '#ff6600', minRating: 2600, maxRating: 2999, abbreviation: 'IGM' },
  { name: 'Grandmaster', color: '#ff3333', bgColor: '#ff3333', minRating: 2400, maxRating: 2599, abbreviation: 'GM' },
  { name: 'International Master', color: '#ff99ff', bgColor: '#ff99ff', minRating: 2300, maxRating: 2399, abbreviation: 'IM' },
  { name: 'Master', color: '#cc66ff', bgColor: '#cc66ff', minRating: 2100, maxRating: 2299, abbreviation: 'M' },
  { name: 'Candidate Master', color: '#9999ff', bgColor: '#9999ff', minRating: 1900, maxRating: 2099, abbreviation: 'CM' },
  { name: 'Expert', color: '#66ccff', bgColor: '#66ccff', minRating: 1600, maxRating: 1899, abbreviation: 'E' },
  { name: 'Specialist', color: '#33ff33', bgColor: '#33ff33', minRating: 1400, maxRating: 1599, abbreviation: 'S' },
  { name: 'Pupil', color: '#99ff99', bgColor: '#99ff99', minRating: 1200, maxRating: 1399, abbreviation: 'P' },
  { name: 'Newbie', color: '#cccccc', bgColor: '#cccccc', minRating: 0, maxRating: 1199, abbreviation: 'N' },
];

export function getRankInfo(rating: number): RankInfo {
  return RANKS.find(r => rating >= r.minRating && rating <= r.maxRating) || RANKS[RANKS.length - 1];
}

export function formatRating(rating: number): string {
  return rating.toLocaleString();
}

export function formatTimeAgo(timestamp: number): string {
  const now = Date.now() / 1000;
  const diff = now - timestamp;

  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  if (diff < 2592000) return `${Math.floor(diff / 604800)}w ago`;
  return `${Math.floor(diff / 2592000)}mo ago`;
}

export function formatDate(timestamp: unknown): string {
  if (timestamp === undefined || timestamp === null) return 'Unknown date';
  const num = Number(timestamp);
  if (isNaN(num) || num <= 0) return 'Unknown date';
  try {
    const date = new Date(num * 1000);
    if (isNaN(date.getTime())) return 'Invalid date';
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Invalid date';
  }
}

export function formatDateTime(timestamp: unknown): string {
  if (timestamp === undefined || timestamp === null) return 'Unknown date';
  const num = Number(timestamp);
  if (isNaN(num) || num <= 0) return 'Unknown date';
  try {
    const date = new Date(num * 1000);
    if (isNaN(date.getTime())) return 'Invalid date';
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Invalid date';
  }
}
