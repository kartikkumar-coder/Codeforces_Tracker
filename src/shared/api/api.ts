import { catalogConsent } from '@/shared/performance/catalogConsent';
import type { CatalogObservation } from '@/shared/performance/catalogDiagnostics';
import axios, { type AxiosInstance, type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { ApiError, toApiError } from '@/shared/api/apiError';
import type { AtmosphereId, MotionLevel, Theme } from '@/shared/theme/appearance';
import type { ColorSchemeName } from '@/shared/theme/colorSchemes';
import { isSameOriginRequest } from '@/shared/api/sameOrigin';
import { getSessionSnapshot, notifyUnauthorized, type SessionSnapshot } from '@/shared/api/unauthorized';
import type { NotificationInbox, NotificationPreferences, NotificationSettings } from '@/shared/types/notificationTypes';
import { SUBMISSION_FETCH_LIMIT } from '@/shared/api/limits';
import type { AccountUser } from '@/shared/types/account';

export interface PracticeQueueItem {
  contestId: number;
  index: string;
  name: string;
  solved: boolean;
  savedAt?: number | null;
  solvedAt?: number | null;
}
import type {
  CFUser,
  CFSubmission,
  CFRatingChange,
  CFContest,
  CFProblem,
  ProblemStatement,
  APIResponse,
  BackendUserStatsResponse,
  BackendHealthResponse,
  BackendCacheStats,
  FriendEntryStatus,
  FriendListEntry,
  FriendListResponse,
  FriendMutationResponse,
  FriendRemovalResponse,
} from '@cf-tracker/shared-types';

const BASE_URL = '/api';

interface CFApiConfig {
  baseURL: string;
  timeout: number;
  cacheDuration: number;
  cacheMaxEntries: number;
}

interface CFUserWire {
  handle: string;
  email?: string;
  vk_id?: string;
  open_id?: string;
  first_name?: string;
  last_name?: string;
  country?: string;
  city?: string;
  organization?: string;
  contribution: number;
  rank?: string | null;
  rating?: number | null;
  max_rank?: string | null;
  max_rating?: number | null;
  last_online_time_seconds: number;
  registration_time_seconds: number;
  friend_of_count: number;
  avatar: string;
  title_photo?: string;
}

interface FriendEntryWire {
  handle: string;
  status: FriendEntryStatus;
  user?: CFUserWire | null;
}

interface FriendListWire {
  owner_handle: string;
  friends: FriendEntryWire[];
  count: number;
  limit: number;
}

interface FriendMutationWire {
  owner_handle: string;
  friend: FriendEntryWire;
  count: number;
  limit: number;
}

interface FriendRemovalWire {
  owner_handle: string;
  friend_handle: string;
  count: number;
  limit: number;
}

interface AccountUserWire {
  id: string | number;
  email: string;
  is_admin: boolean;
  created_at: string;
  last_login_at: string | null;
}

interface AccountResponseWire {
  user: AccountUserWire;
}

/**
 * The handles one account keeps, exactly as the backend sends them.
 */
export interface SavedHandlesResponse {
  handles: string[];
}

/**
 * One account's stored appearance preferences, in the backend's wire shape.
 *
 * The vocabulary is frozen: `theme` is `light | dark`, `color_scheme` is one of
 * the scheme keys in `@/shared/theme/colorSchemes`, `atmosphere` is one of
 * the IDs in `ATMOSPHERES`, and `motion` is one
 * of `full | subtle | off`.
 */
export interface AppearancePreferences {
  theme: Theme;
  color_scheme: ColorSchemeName;
  atmosphere: AtmosphereId;
  motion: MotionLevel;
}

/**
 * The preferences payload the backend returns.
 */
export interface PreferencesResponse {
  preferences: AppearancePreferences;
}

function isCancellation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ('__CANCEL__' in error && error.__CANCEL__ === true) return true;
  if ('code' in error && error.code === 'ERR_CANCELED') return true;
  if ('name' in error && (error.name === 'CanceledError' || error.name === 'AbortError')) return true;
  return false;
}

function accountDataConfig(accountId: string) {
  return { headers: { 'X-Account-Id': accountId } };
}

class CFApi {
  readonly client: AxiosInstance;
  private cache: Map<string, { data: unknown; timestamp: number }> = new Map();
  private readonly CACHE_DURATION: number;
  private readonly CACHE_MAX_ENTRIES: number;
  private inflightRequests = new Map<string, Promise<{ data: unknown; stale: boolean }>>();
  private cacheGeneration = 0;
  private readonly staleProfileResources = new Map<string, Map<string, number | null>>();

  constructor(config: Partial<CFApiConfig> = {}) {
    this.CACHE_DURATION = config.cacheDuration ?? 5 * 60 * 1000;
    this.CACHE_MAX_ENTRIES = config.cacheMaxEntries ?? 100;

    this.client = axios.create({
      baseURL: config.baseURL ?? BASE_URL,
      timeout: config.timeout ?? 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const requestSessions = new WeakMap<InternalAxiosRequestConfig, SessionSnapshot>();
    this.client.interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        config.withCredentials = isSameOriginRequest(config);
        requestSessions.set(config, getSessionSnapshot());
        return config;
      },
      (error) => Promise.reject(error)
    );

    this.client.interceptors.response.use(
      (response) => {
        const match = (response.config.url ?? '').match(/^\/user\/([^/]+)(?:\/(rating|submissions))?$/);
        if (match?.[1]) {
          const resource = match[2] === 'rating' || match[2] === 'submissions' ? match[2] : 'profile';
          this.recordProfileResponse(decodeURIComponent(match[1]), resource, response.headers['x-cf-stale'],
            response.headers['x-cf-cache-expired-at'], response.config.params?.from);
        }
        return response;
      },
      (error: AxiosError) => {
        if (isCancellation(error)) throw error;
        if (error.response?.status === 401) {
          const config = error.config;
          const snapshot = config ? requestSessions.get(config) : undefined;
          const path = (config?.url ?? '').split(/[?#]/, 1)[0]?.replace(/\/$/, '') ?? '';
          // Credential failures describe the submitted credentials, not the current session.
          const publicAuth = /(?:^|\/)auth\/(?:login|register|forgot-password|reset-password)$/.test(path);
          if (snapshot && !publicAuth && config && isSameOriginRequest(config)) notifyUnauthorized(snapshot);
        }
        throw toApiError(error);
      }
    );
  }

  clearProfileFreshness(handle: string): void {
    this.staleProfileResources.delete(handle.trim().toLowerCase());
  }

  /** Forget metadata for older pages when their data is discarded. */
  clearOlderSubmissionFreshness(handle: string): void {
    const key = handle.trim().toLowerCase();
    const resources = this.staleProfileResources.get(key);
    if (!resources) return;
    for (const resource of resources.keys()) if (resource.startsWith('submissions:')) resources.delete(resource);
    if (!resources.size) this.staleProfileResources.delete(key);
  }

  hasStaleProfileData(handle: string): boolean {
    return (this.staleProfileResources.get(handle.trim().toLowerCase())?.size ?? 0) > 0;
  }

  isStaleProfileResource(handle: string, resource: 'profile' | 'rating' | 'submissions'): boolean {
    return this.staleProfileResources.get(handle.trim().toLowerCase())?.has(resource) ?? false;
  }

  /** Earliest reported cache freshness deadline among stale profile resources. */
  getStaleProfileExpiredAt(handle: string): number | null {
    const values = [...(this.staleProfileResources.get(handle.trim().toLowerCase())?.values() ?? [])]
      .filter((value): value is number => value !== null);
    return values.length ? Math.min(...values) : null;
  }

  private recordProfileResponse(
    handle: string,
    resource: 'profile' | 'rating' | 'submissions',
    staleHeader: unknown,
    expiryHeader: unknown,
    from: unknown
  ): void {
    const key = handle.trim().toLowerCase();
    const resources = this.staleProfileResources.get(key) ?? new Map<string, number | null>();
    const resourceKey = resource === 'submissions' && typeof from === 'number' && from > 1 ? `submissions:${from}` : resource;
    const expiry = typeof expiryHeader === 'string' && /^\d{1,16}$/.test(expiryHeader) ? Number(expiryHeader) : NaN;
    if (String(staleHeader ?? '') === '1') resources.set(resourceKey, Number.isSafeInteger(expiry) && expiry <= 8_640_000_000_000_000 ? expiry : null);
    else resources.delete(resourceKey);
    if (resources.size > 0) this.staleProfileResources.set(key, resources);
    else this.staleProfileResources.delete(key);
  }

  private getCacheKey(method: string, url: string, params: Record<string, unknown>): string {
    const normalizedParams = { ...params };
    if (normalizedParams.handle) normalizedParams.handle = String(normalizedParams.handle).toLowerCase();
    if (normalizedParams.handles) normalizedParams.handles = String(normalizedParams.handles).toLowerCase();
    return `${method}:${url}:${JSON.stringify(normalizedParams)}`;
  }

  private getFromCache<T>(key: string): { hit: boolean; data?: T } {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.timestamp < this.CACHE_DURATION) {
      return { hit: true, data: cached.data as T };
    }
    if (cached) {
      this.cache.delete(key);
    }
    return { hit: false };
  }

  private setCache(key: string, data: unknown): void {
    if (this.cache.size >= this.CACHE_MAX_ENTRIES) {
      const now = Date.now();
      for (const [cacheKey, entry] of this.cache) {
        if (now - entry.timestamp >= this.CACHE_DURATION) {
          this.cache.delete(cacheKey);
        }
      }
      while (this.cache.size >= this.CACHE_MAX_ENTRIES) {
        const oldest = this.cache.keys().next();
        if (oldest.done) break;
        this.cache.delete(oldest.value);
      }
    }
    this.cache.set(key, { data, timestamp: Date.now() });
  }

  private async requestWithRetry<T>(
    url: string,
    params: Record<string, unknown>,
    retryCount = 0,
    signal?: AbortSignal,
    observation?: CatalogObservation
  ): Promise<{ data: T; stale: boolean; cache?: 'HIT' | 'MISS' | 'STALE' | 'UNKNOWN' }> {
    try {
      const defaults = observation ? this.client.defaults?.transformResponse : undefined;
      const transforms = Array.isArray(defaults) ? defaults : defaults ? [defaults] : [];
      const response = await this.client.get<T>(url, {
        params, signal,
        ...(observation ? { transformResponse: [
          (data: unknown) => { observation.beforeParse(data); return data; },
          ...transforms,
          (data: unknown) => { observation.afterParse(); return data; },
        ] } : {}),
      });
      const stale = String(response.headers['x-cf-stale'] ?? '') === '1';
      const state = observation ? String(response.headers['x-cf-cache'] ?? '').toUpperCase() : '';
      const cache = stale ? 'STALE' : state === 'HIT' || state === 'MISS' ? state : 'UNKNOWN';
      return { data: response.data, stale, cache };
    } catch (error) {
      if (isCancellation(error)) throw error;
      const failedStatus =
        error instanceof ApiError
          ? error.status
          : axios.isAxiosError(error)
            ? error.response?.status
            : undefined;
      if (failedStatus === 429 && retryCount < 3) {
        const delay = Math.min(1000 * 2 ** retryCount, 10000);
        await new Promise((r) => setTimeout(r, delay));
        return this.requestWithRetry(url, params, retryCount + 1, signal, observation);
      }
      throw toApiError(error);
    }
  }

  private async requestResult<T>(
    url: string,
    params: Record<string, unknown> = {},
    signal?: AbortSignal,
    observation?: CatalogObservation
  ): Promise<{ data: T; stale: boolean }> {
    if (signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
    const cacheKey = this.getCacheKey('GET', url, params);
    const cached = this.getFromCache<T>(cacheKey);
    if (cached.hit) { observation?.complete('CLIENT'); return { data: cached.data as T, stale: false }; }

    // A caller's abort signal must never cancel another caller's request.
    const existing = signal ? undefined : this.inflightRequests.get(cacheKey);
    if (existing) {
      const result = await existing as { data: T; stale: boolean };
      observation?.complete('SHARED');
      return result;
    }
    const generation = this.cacheGeneration;
    const promise = (async () => {
      const { data: result, stale, cache } = await this.requestWithRetry<APIResponse<T>>(url, params, 0, signal, observation);
      if (!result.success) throw new Error(result.error || 'API request failed');
      if (result.data === undefined) throw new Error('API request failed: response contained no data');
      // Stale responses must remain retryable, and invalidated requests cannot refill the cache.
      if (!stale && !signal && generation === this.cacheGeneration) this.setCache(cacheKey, result.data);
      observation?.complete(cache ?? 'UNKNOWN');
      return { data: result.data, stale };
    })().catch((error: unknown) => {
      if (isCancellation(error)) throw error;
      throw toApiError(error);
    });
    if (!signal) this.inflightRequests.set(cacheKey, promise);

    try {
      return await promise;
    } finally {
      if (this.inflightRequests.get(cacheKey) === promise) this.inflightRequests.delete(cacheKey);
    }
  }

  private async request<T>(url: string, params: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
    return (await this.requestResult<T>(url, params, signal)).data;
  }

  private async post<T>(url: string, params: Record<string, unknown> = {}, headers?: Record<string, string>): Promise<T> {
    try {
      const response = headers
        ? await this.client.post<T>(url, params, { headers })
        : await this.client.post<T>(url, params);
      return response.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  private mapCFUser(user: CFUserWire): CFUser {
    return {
      handle: user.handle,
      email: user.email,
      vkId: user.vk_id,
      openId: user.open_id,
      firstName: user.first_name,
      lastName: user.last_name,
      country: user.country,
      city: user.city,
      organization: user.organization,
      contribution: user.contribution,
      rank: user.rank ?? 'unrated',
      rating: user.rating ?? 0,
      maxRank: user.max_rank ?? 'unrated',
      maxRating: user.max_rating ?? 0,
      lastOnlineTimeSeconds: user.last_online_time_seconds,
      registrationTimeSeconds: user.registration_time_seconds,
      friendOfCount: user.friend_of_count,
      avatar: user.avatar,
      titlePhoto: user.title_photo,
    };
  }

  private mapFriendEntry(entry: FriendEntryWire): FriendListEntry {
    const mapped: FriendListEntry = {
      handle: entry.handle,
      status: entry.status,
    };
    if (entry.user) {
      mapped.user = this.mapCFUser(entry.user);
    }
    return mapped;
  }

  private mapAccountUser(user: AccountUserWire): AccountUser {
    return {
      id: String(user.id),
      email: user.email,
      isAdmin: Boolean(user.is_admin),
      createdAt: user.created_at,
      lastLoginAt: user.last_login_at ?? null,
    };
  }

  async getAccountUser(): Promise<AccountUser> {
    try {
      const response = await this.client.get<AccountResponseWire>('/auth/me');
      return this.mapAccountUser(response.data.user);
    } catch (error) {
      throw toApiError(error);
    }
  }

  async getNotificationSettings(accountId: string): Promise<NotificationSettings> {
    return (await this.client.get<NotificationSettings>('/notifications/preferences', {
      headers: { 'X-Notification-Account': accountId },
    })).data;
  }

  async saveNotificationSettings(accountId: string, preferences: NotificationPreferences): Promise<NotificationSettings> {
    return (await this.client.put<NotificationSettings>('/notifications/preferences', preferences, {
      headers: { 'X-Notification-Account': accountId },
    })).data;
  }

  async getNotificationInbox(accountId: string, offset = 0): Promise<NotificationInbox> {
    return (await this.client.get<NotificationInbox>('/notifications/inbox', {
      params: { offset }, headers: { 'X-Notification-Account': accountId },
    })).data;
  }

  async readNotifications(accountId: string, id?: string): Promise<void> {
    await this.client.post('/notifications/read' + (id ? '/' + encodeURIComponent(id) : ''), {}, {
      headers: { 'X-Notification-Account': accountId },
    });
  }

  async testNotification(accountId: string): Promise<void> {
    await this.client.post('/notifications/test', {}, { headers: { 'X-Notification-Account': accountId } });
  }

  async requestNotificationEmail(accountId: string): Promise<void> {
    await this.client.post('/notifications/email/request', {}, { headers: { 'X-Notification-Account': accountId } });
  }

  async verifyNotificationEmail(accountId: string, token: string): Promise<void> {
    await this.client.post('/notifications/email/verify', { token }, { headers: { 'X-Notification-Account': accountId } });
  }

  async retryNotificationEmail(accountId: string): Promise<void> {
    await this.client.post('/notifications/email/retry', {}, { headers: { 'X-Notification-Account': accountId } });
  }

  async registerAccount(email: string, password: string): Promise<AccountUser> {
    try {
      const response = await this.client.post<AccountResponseWire>('/auth/register', { email, password });
      return this.mapAccountUser(response.data.user);
    } catch (error) {
      throw this.toAccountError(error, 'An account with that email already exists.');
    }
  }

  async loginAccount(email: string, password: string): Promise<AccountUser> {
    try {
      const response = await this.client.post<AccountResponseWire>('/auth/login', { email, password });
      return this.mapAccountUser(response.data.user);
    } catch (error) {
      const accountError = this.toAccountError(error, 'That email and password do not match.');
      if (accountError.status === 429) {
        const cause = accountError.cause;
        const retryHeader = axios.isAxiosError(cause) ? cause.response?.headers['retry-after'] : undefined;
        const seconds = typeof retryHeader === 'string' && /^\d+$/.test(retryHeader) ? Number(retryHeader) : 0;
        const wait = seconds > 0 && seconds <= 86400
          ? ` Try again in ${Math.ceil(seconds / 60)} minute${seconds > 60 ? 's' : ''}.`
          : ' Please wait before trying again.';
        throw new ApiError({
          kind: 'rate-limited', status: 429, cause: error,
          message: `Too many sign-in attempts.${wait} If you forgot your password, you can reset it.`,
        });
      }
      throw accountError;
    }
  }

  async logoutAccount(): Promise<void> {
    try {
      await this.client.post('/auth/logout', null, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    } catch (error) {
      throw toApiError(error);
    }
  }

  async requestPasswordReset(email: string): Promise<void> {
    try {
      await this.client.post('/auth/forgot-password', { email });
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.status === 503 && apiError.detail === 'password recovery email is temporarily unavailable.') {
        throw new ApiError({
          kind: 'server',
          status: 503,
          detail: apiError.detail,
          message: 'Password reset emails are currently unavailable. Please try again later or contact the site administrator.',
          cause: error,
        });
      }
      throw apiError;
    }
  }

  async resetPassword(token: string, password: string): Promise<void> {
    await this.client.post('/auth/reset-password', { token, password });
  }

  private toAccountError(error: unknown, conflictMessage: string): ApiError {
    const apiError = toApiError(error);
    if (apiError.status === 409) {
      return new ApiError({ kind: 'invalid', message: conflictMessage, status: 409 });
    }
    if (apiError.status === 401) {
      return new ApiError({ kind: 'invalid', message: conflictMessage, status: 401 });
    }
    return apiError;
  }

  async getUserInfo(handle: string, signal?: AbortSignal): Promise<CFUser> {
    try {
      const response = await this.client.get<APIResponse<CFUserWire>>(`/user/${encodeURIComponent(handle)}`, signal ? { signal } : {});
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      return this.mapCFUser(response.data.data);
    } catch (error) {
      throw toApiError(error);
    }
  }

  async getUserSubmissions(handle: string, count = SUBMISSION_FETCH_LIMIT, from = 1, fresh = false, signal?: AbortSignal): Promise<CFSubmission[]> {
    const response = await this.client.get<APIResponse<any[]>>(`/user/${encodeURIComponent(handle)}/submissions`, {
      params: { ...(from === 1 ? { count } : { count, from }), ...(fresh ? { fresh: true } : {}) },
      ...(signal ? { signal } : {}),
    });
    if (!response.data.success) {
      throw new ApiError({ kind: 'unknown', message: response.data.error || 'API request failed' });
    }
    const data = response.data.data ?? [];
    return data.map((s: any) => ({
      id: s.id,
      contestId: s.contest_id,
      creationTimeSeconds: s.creation_time_seconds,
      relativeTimeSeconds: s.relative_time_seconds,
      problem: {
        contestId: s.problem?.contestId,
        problemsetName: s.problem?.problemsetName,
        index: s.problem?.index,
        name: s.problem?.name,
        type: s.problem?.type,
        points: s.problem?.points,
        rating: s.problem?.rating,
        tags: s.problem?.tags ?? [],
      },
      author: {
        contestId: s.contest_id,
        members: [{ handle: s.author?.handle ?? '', name: s.author?.name }],
      },
      verdict: s.verdict,
      testset: s.testset ?? '',
      programmingLanguage: s.programming_language,
      passedTestCount: s.passed_test_count,
      timeConsumedMillis: s.time_consumed_millis,
      memoryConsumedBytes: s.memory_consumed_bytes,
    }));
  }

  async getUserRatingHistory(handle: string, signal?: AbortSignal): Promise<CFRatingChange[]> {
    const response = await this.client.get<APIResponse<any[]>>(`/user/${encodeURIComponent(handle)}/rating`, signal ? { signal } : undefined);
    if (!response.data.success) {
      throw new ApiError({ kind: 'unknown', message: response.data.error || 'API request failed' });
    }
    const data = response.data.data ?? [];
    return data.map((r: any) => ({
      contestId: r.contest_id,
      contestName: r.contest_name,
      handle: r.handle,
      rank: r.rank,
      ratingUpdateTimeSeconds: r.rating_update_time_seconds,
      oldRating: r.old_rating,
      newRating: r.new_rating,
    }));
  }

  async getUserStats(handle: string, signal?: AbortSignal): Promise<BackendUserStatsResponse> {
    return this.request<BackendUserStatsResponse>(`/user/${encodeURIComponent(handle)}/stats`, {}, signal);
  }

  // Account-scoped data: the friend list, the saved handles and the appearance
  // preferences belong to the account identified when the request was started.
  // These endpoints use the shared `APIResponse` envelope.

  async listFriends(accountId: string): Promise<FriendListResponse> {
    try {
      const response = await this.client.get<APIResponse<FriendListWire>>('/auth/friends', accountDataConfig(accountId));
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      const data = response.data.data;
      return {
        ownerHandle: data.owner_handle,
        friends: data.friends.map(friend => this.mapFriendEntry(friend)),
        count: data.count,
        limit: data.limit,
      };
    } catch (error) {
      throw toApiError(error);
    }
  }

  async addFriend(accountId: string, friendHandle: string): Promise<FriendMutationResponse> {
    try {
      const response = await this.client.post<APIResponse<FriendMutationWire>>('/auth/friends', {
        friend_handle: friendHandle.trim(),
      }, accountDataConfig(accountId));
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      const data = response.data.data;
      return {
        ownerHandle: data.owner_handle,
        friend: this.mapFriendEntry(data.friend),
        count: data.count,
        limit: data.limit,
      };
    } catch (error) {
      throw toApiError(error, 'add');
    }
  }

  async removeFriend(accountId: string, friendHandle: string): Promise<FriendRemovalResponse> {
    try {
      // No request body: proxies and edge adapters drop a DELETE body.
      const response = await this.client.delete<APIResponse<FriendRemovalWire>>(
        `/auth/friends/${encodeURIComponent(friendHandle.trim())}`, accountDataConfig(accountId)
      );
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      const data = response.data.data;
      return {
        ownerHandle: data.owner_handle,
        friendHandle: data.friend_handle,
        count: data.count,
        limit: data.limit,
      };
    } catch (error) {
      throw toApiError(error, 'remove');
    }
  }

  async listSavedHandles(accountId: string): Promise<SavedHandlesResponse> {
    try {
      const response = await this.client.get<APIResponse<SavedHandlesResponse>>('/auth/saved-handles', accountDataConfig(accountId));
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      return response.data.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  async listPractice(handle: string, accountId: string): Promise<PracticeQueueItem[]> {
    const response = await this.client.get<APIResponse<{ items: PracticeQueueItem[] }>>(`/auth/practice/${encodeURIComponent(handle)}`, { headers: { 'X-Practice-Account': accountId } });
    if (!response.data.success || !response.data.data) throw new Error('Could not load practice queue');
    return response.data.data.items;
  }

  async getPracticeProgress(handle: string, accountId: string): Promise<{ saved: number; solved: number }> {
    const response = await this.client.get<APIResponse<{ saved: number; solved: number }>>(`/auth/practice/${encodeURIComponent(handle)}/progress`, { headers: { 'X-Practice-Account': accountId } });
    if (!response.data.success || !response.data.data) throw new Error('Could not load practice progress');
    return response.data.data;
  }

  async savePractice(handle: string, accountId: string, item: PracticeQueueItem): Promise<PracticeQueueItem[]> {
    const response = await this.client.post<APIResponse<{ items: PracticeQueueItem[] }>>(`/auth/practice/${encodeURIComponent(handle)}`, item, { headers: { 'X-Practice-Account': accountId } });
    if (!response.data.success || !response.data.data) throw new Error('Could not save practice problem');
    return response.data.data.items;
  }

  async removePractice(handle: string, accountId: string, contestId: number, index: string): Promise<PracticeQueueItem[]> {
    const response = await this.client.delete<APIResponse<{ items: PracticeQueueItem[] }>>(`/auth/practice/${encodeURIComponent(handle)}/${contestId}/${encodeURIComponent(index)}`, { headers: { 'X-Practice-Account': accountId } });
    if (!response.data.success || !response.data.data) throw new Error('Could not remove practice problem');
    return response.data.data.items;
  }

  async markPracticeSolved(handle: string, accountId: string, item: PracticeQueueItem): Promise<PracticeQueueItem[]> {
    const response = await this.client.put<APIResponse<{ items: PracticeQueueItem[] }>>(`/auth/practice/${encodeURIComponent(handle)}/solved`, item, { headers: { 'X-Practice-Account': accountId } });
    if (!response.data.success || !response.data.data) throw new Error('Could not sync solved status');
    return response.data.data.items;
  }

  async addSavedHandle(accountId: string, handle: string): Promise<SavedHandlesResponse> {
    try {
      const response = await this.client.post<APIResponse<SavedHandlesResponse>>(
        '/auth/saved-handles',
        { handle: handle.trim() }, accountDataConfig(accountId)
      );
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      return response.data.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  async removeSavedHandle(accountId: string, handle: string): Promise<SavedHandlesResponse> {
    try {
      // No request body: the handle to remove travels in the path.
      const response = await this.client.delete<APIResponse<SavedHandlesResponse>>(
        `/auth/saved-handles/${encodeURIComponent(handle.trim())}`, accountDataConfig(accountId)
      );
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      return response.data.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  async getPreferences(accountId: string): Promise<PreferencesResponse> {
    try {
      const response = await this.client.get<APIResponse<PreferencesResponse>>('/auth/preferences', accountDataConfig(accountId));
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      return response.data.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  async savePreferences(accountId: string, preferences: AppearancePreferences): Promise<PreferencesResponse> {
    try {
      const response = await this.client.put<APIResponse<PreferencesResponse>>('/auth/preferences', {
        preferences,
      }, accountDataConfig(accountId));
      if (!response.data.success) {
        throw new Error(response.data.error || 'API request failed');
      }
      if (response.data.data === undefined) {
        throw new Error('API request failed: response contained no data');
      }
      return response.data.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  /** @deprecated The friend list belongs to the signed-in account now; use {@link listFriends}. */
  async getUserFriends(accountId: string): Promise<FriendListResponse> {
    return this.listFriends(accountId);
  }

  /** @deprecated The friend list belongs to the signed-in account now; use {@link addFriend}. */
  async addUserFriend(accountId: string, friendHandle: string): Promise<FriendMutationResponse> {
    return this.addFriend(accountId, friendHandle);
  }

  /** @deprecated The friend list belongs to the signed-in account now; use {@link removeFriend}. */
  async removeUserFriend(accountId: string, friendHandle: string): Promise<FriendRemovalResponse> {
    return this.removeFriend(accountId, friendHandle);
  }

  async getContests(gym = false): Promise<CFContest[]> {
    return (await this.getContestCatalog(gym)).contests;
  }

  async getContestCatalog(gym = false): Promise<{ contests: CFContest[]; stale: boolean }> {
    const response = await this.client.get<APIResponse<any[]>>(`/general/contests`, { params: { gym } });
    if (!response.data.success) {
      throw new ApiError({ kind: 'unknown', message: response.data.error || 'API request failed' });
    }
    const data = response.data.data ?? [];
    const contests: CFContest[] = data.map((c: any) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      phase: c.phase,
      frozen: c.frozen,
      durationSeconds: c.duration_seconds,
      startTimeSeconds: c.start_time_seconds,
      relativeTimeSeconds: c.relative_time_seconds,
      preparedBy: c.prepared_by,
      websiteUrl: c.website_url,
      description: c.description,
      difficulty: c.difficulty,
      kind: c.kind,
      icpcRegion: c.icpc_region,
      country: c.country,
      city: c.city,
      season: c.season,
    }));
    return { contests, stale: String(response.headers['x-cf-stale'] ?? '') === '1' };
  }

  async getContest(contestId: number): Promise<CFContest> {
    const response = await this.client.get<APIResponse<any>>(`/general/contests/${contestId}`);
    if (!response.data.success) {
      throw new ApiError({ kind: 'unknown', message: response.data.error || 'API request failed' });
    }
    const c = response.data.data;
    return {
      id: c.id,
      name: c.name,
      type: c.type,
      phase: c.phase,
      frozen: c.frozen,
      durationSeconds: c.duration_seconds,
      startTimeSeconds: c.start_time_seconds,
      relativeTimeSeconds: c.relative_time_seconds,
      preparedBy: c.prepared_by,
      websiteUrl: c.website_url,
      description: c.description,
      difficulty: c.difficulty,
      kind: c.kind,
      icpcRegion: c.icpc_region,
      country: c.country,
      city: c.city,
      season: c.season,
    };
  }

  async getProblems(view?: 'practice'): Promise<{ problems: CFProblem[]; problemStatistics?: Array<{ contestId: number; index: string; solvedCount: number }>; stale?: boolean }> {
    const { data, stale } = await this.requestResult<{ problems: CFProblem[]; problemStatistics?: Array<{ contestId: number; index: string; solvedCount: number }> }>('/general/problems', view ? { view } : {});
    return stale ? { ...data, stale: true } : data;
  }

  async getPracticeCatalogPage(options: {
    tags: readonly string[]; curated: readonly string[]; excluded: readonly string[];
    minimumRating: number; maximumRating?: number; offset?: number; limit?: number; version?: string; cursor?: string;
  }, signal?: AbortSignal): Promise<{
    problems: CFProblem[]; nextOffset: number | null; nextCursor?: string | null; version: string; total: number; stale?: boolean;
  }> {
    const observation = !options.cursor && !(options.offset ?? 0) && catalogConsent()
      ? await import('@/shared/performance/catalogDiagnostics').then(module => module.observeCatalog()).catch(() => null)
      : null;
    try {
      const { data, stale } = await this.requestResult<{
        problems: CFProblem[]; nextOffset: number | null; nextCursor?: string | null; version: string; total: number;
      }>('/general/practice/catalog', {
        tags: options.tags.join(','), curated: options.curated.join(','), exclude: options.excluded.join(','),
        min_rating: options.minimumRating, limit: options.limit ?? 2000,
        ...(options.cursor ? { cursor: options.cursor } : { offset: options.offset ?? 0 }),
        ...(options.maximumRating !== undefined ? { max_rating: options.maximumRating } : {}),
        ...(!options.cursor && options.version ? { version: options.version } : {}),
      }, signal, observation ?? undefined);
      return stale ? { ...data, stale: true } : data;
    } catch (error) {
      if (isCancellation(error) || signal?.aborted) observation?.dispose();
      else observation?.failed();
      throw error;
    }
  }

  async getProblem(contestId: number, index: string): Promise<CFProblem> {
    return this.request<CFProblem>(`/general/problems/${contestId}/${index}`);
  }

  async getProblemStatement(contestId: number, index: string, signal?: AbortSignal): Promise<ProblemStatement> {
    return this.request<ProblemStatement>(`/general/problems/${contestId}/${index}/statement`, {}, signal);
  }

  async getHealth(): Promise<BackendHealthResponse> {
    try {
      const response = await this.client.get<BackendHealthResponse>('/general/health');
      return response.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  async getCacheStats(): Promise<BackendCacheStats> {
    return this.request<BackendCacheStats>('/general/cache/stats');
  }

  async clearRemoteCache(): Promise<{ cleared_entries: number }> {
    const response = await this.post<APIResponse<{ cleared_entries: number }>>('/general/cache/clear', {}, {
      'X-Requested-With': 'XMLHttpRequest',
    });
    return response.data ?? { cleared_entries: 0 };
  }

  async cleanupRemoteCache(): Promise<{ removed_entries: number }> {
    const response = await this.post<APIResponse<{ removed_entries: number }>>('/general/cache/cleanup', {}, {
      'X-Requested-With': 'XMLHttpRequest',
    });
    return response.data ?? { removed_entries: 0 };
  }

  clearCache(): void {
    this.cacheGeneration++;
    this.cache.clear();
    this.inflightRequests.clear();
  }

  invalidateCache(pattern: string): void {
    this.cacheGeneration++;
    for (const key of this.cache.keys()) {
      if (key.includes(pattern)) {
        this.cache.delete(key);
      }
    }
    for (const key of this.inflightRequests.keys()) {
      if (key.includes(pattern)) this.inflightRequests.delete(key);
    }
  }
}

export const cfApi = new CFApi();

export async function fetchUserProfile(handle: string) {
  const stats = await cfApi.getUserStats(handle);
  const ratingHistory: CFRatingChange[] = stats.rating_history.map((r) => ({
    contestId: r.contest_id,
    contestName: r.contest_name,
    handle: stats.handle,
    rank: r.rank,
    ratingUpdateTimeSeconds: Math.floor(new Date(r.date).getTime() / 1000),
    oldRating: r.old_rating,
    newRating: r.new_rating,
  }));

  const submissions = await cfApi.getUserSubmissions(handle).catch(() => []);

  return {
    user: stats.user,
    submissions,
    ratingHistory,
    contests: [],
  };
}
