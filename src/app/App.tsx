import { Suspense, lazy, useState, useCallback, useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { SciFiHeader } from '@/app/components/SciFiHeader';
import { useTheme } from '@/shared/hooks/useTheme';
import { useMotionVisibility } from '@/shared/hooks/useMotionPolicy';
import { cfApi } from '@/shared/api/api';
import { practiceTargetScope } from '@/features/practice/model/targets';
import { usePracticeTargets } from '@/features/practice/model/usePracticeTargets';
import { isPracticeTopicId } from '@/features/practice/model/topicIds';
import { parsePracticeSelection } from '@/features/practice/model/topicRequest';
import { ResetPassword } from '@/features/account/ResetPassword';
import { calculateProblemStats } from '@/features/analytics/model/stats';
import { SUBMISSION_FETCH_LIMIT } from '@/shared/api/limits';
import { isKnownAppPath, isPage, isSolveLevel, pageToPath, parseSolveTarget, pathToPage, practiceReturnPath, problemsReturnState, solveHistoryState, solvePath, type Page, type SolveTarget } from '@/app/navigation';
import type { CFUser, CFSubmission, CFRatingChange, CFContest, CFProblemStats } from '@/shared/types';
import { AppNotice } from '@/app/components/AppNotice';
import { SubmissionCoverage } from '@/features/analytics/components/SubmissionCoverage';
import {
  getBackendHealthSnapshot,
  subscribeBackendHealth,
} from '@/shared/api/backendHealthStore';
import { toApiError, BACKEND_UNAVAILABLE_MESSAGE, USER_NOT_FOUND_MESSAGE, type ApiError } from '@/shared/api/apiError';
import { Button } from '@/shared/components/ui/Button';
import { Atmosphere } from '@/features/appearance/components/Atmosphere';
import { Skeleton } from '@/shared/components/ui/Skeleton';
import { KeyboardShortcutsProvider } from '@/shared/hooks/useKeyboardShortcuts';
import { ErrorBoundary } from '@/shared/components/errors/ErrorBoundary';
import { DeferredCommandPalette } from '@/app/components/DeferredCommandPalette';
import { GlobalShortcuts } from '@/app/components/GlobalShortcuts';
import { KeyboardShortcutsHelp } from '@/app/components/KeyboardShortcutsHelp';
import { SearchPage } from '@/features/search/Search';
import { PricingPage } from '@/features/public/PricingPage';
import { DataPrivacyPage } from '@/features/public/DataPrivacyPage';
import { PublicLink } from '@/features/public/PublicLink';
import { DeferredAuthDialog } from '@/features/account/components/DeferredAuthDialog';
import { useAccountStore } from '@/shared/state/accountStore';
import { useCacheStore } from '@/shared/state/cacheStore';
import { RouteLoadBoundary } from '@/app/components/RouteLoadBoundary';

const Overview = lazy(() => import('@/features/analytics/Overview').then(({ Overview: page }) => ({ default: page })));
const Solving = lazy(() => import('@/features/analytics/Solving').then(({ Solving: page }) => ({ default: page })));
const Consistency = lazy(() => import('@/features/analytics/Consistency').then(({ Consistency: page }) => ({ default: page })));
const HeatmapPage = lazy(() => import('@/features/analytics/Heatmap').then(({ HeatmapPage: page }) => ({ default: page })));
const Contests = lazy(() => import('@/features/contests/Contests').then(({ Contests: page }) => ({ default: page })));
const ContestPractice = lazy(() => import('@/features/analytics/components/overview/ContestPractice').then(({ ContestPractice: page }) => ({ default: page })));
const Problems = lazy(() => import('@/features/problems/Problems').then(({ Problems: page }) => ({ default: page })));
const Friends = lazy(() => import('@/features/account/Friends').then(({ Friends: page }) => ({ default: page })));
const Settings = lazy(() => import('@/features/settings/Settings').then(({ Settings: page }) => ({ default: page })));
const Practice = lazy(() => import('@/features/practice/Practice').then(({ Practice: page }) => ({ default: page })));
const Solve = lazy(() => import('@/features/solve/Solve').then(({ Solve: page }) => ({ default: page })));
const ReportOffer = lazy(() => import('@/features/billing/ReportOffer').then(({ ReportOffer: component }) => ({ default: component })));
const SupportPage = lazy(() => import('@/features/public/SupportPage').then(({ SupportPage: page }) => ({ default: page })));
const PublicTopicClient = lazy(() => import('@/features/public/topics/PublicTopicClient'));


const AUTHENTICATED_PAGES: ReadonlySet<Page> = new Set(['overview', 'solving', 'consistency', 'problems', 'contests', 'heatmap', 'friends']);
const MAX_AUTO_RETRIES = 5;
const OLDER_SUBMISSION_PAGE_SIZE = 1000;
const SUBMISSION_PAGES: ReadonlySet<Page> = new Set(['overview', 'solving', 'consistency', 'practice', 'problems', 'heatmap']);

const PAGE_TITLES: Readonly<Record<Page, { readonly title: string; readonly description: string }>> = {
  overview: { title: 'Standing', description: 'Where this account sits in the Codeforces ladder.' },
  solving: { title: 'Solving', description: 'What gets solved, how hard, and how it ends.' },
  consistency: { title: 'Consistency', description: 'How regularly the work happens.' },
  practice: { title: 'Practice', description: 'Learn a technique and practice it with a guided sequence of problems.' },
  problems: { title: 'Problems', description: 'The solved set, filterable by tag, rating and verdict.' },
  solve: { title: 'Solve', description: 'Practice locally or optionally submit through Codeforces.' },
  contests: { title: 'Contests', description: 'Rated contest history and the rating it moved.' },
  heatmap: { title: 'Activity', description: 'Every day with submissions, across the year.' },
  friends: { title: 'Friends', description: 'Manage the friend list saved to your account.' },
  settings: { title: 'Settings', description: 'Account, appearance and cached data.' },
  search: { title: '', description: '' },
  pricing: { title: '', description: '' },
  privacy: { title: '', description: '' },
  support: { title: '', description: '' },
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppContent() {
  useMotionVisibility();
  const { atmosphere, effectiveMotion } = useTheme();
  const bootstrapAccount = useAccountStore((state) => state.bootstrapAccount);
  const accountId = useAccountStore((state) => state.account?.id ?? null);
  const accountAvailable = accountId !== null;
  const signOutAccount = useAccountStore((state) => state.signOut);
  const [currentUser, setCurrentUser] = useState<CFUser | null>(null);
  const [submissions, setSubmissions] = useState<CFSubmission[]>([]);
  const [submissionsAvailable, setSubmissionsAvailable] = useState(false);
  const [isSubmissionHistoryLoading, setIsSubmissionHistoryLoading] = useState(false);
  const [profileDataStale, setProfileDataStale] = useState(false);
  const [refreshingStale, setRefreshingStale] = useState(false);
  const staleRefreshRef = useRef(0);
  const staleRefreshControllerRef = useRef<AbortController | null>(null);
  const [nextSubmissionOffset, setNextSubmissionOffset] = useState<number | null>(null);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [olderHistoryError, setOlderHistoryError] = useState<string | null>(null);
  const olderRequestRef = useRef<number | null>(null);
  const [ratingHistory, setRatingHistory] = useState<CFRatingChange[]>([]);
  const [ratingStatus, setRatingStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [submissionError, setSubmissionError] = useState(false);
  const { targets: practiceTargets, error: targetStorageError, setTarget, claim: claimTarget, retry: retryTargetStorage } = usePracticeTargets();
  const contestCatalog = useQuery({
    queryKey: ['contest-preparation-contests'],
    queryFn: () => cfApi.getContestCatalog(),
    enabled: !!currentUser,
    staleTime: query => query.state.data?.stale ? 0 : 5 * 60 * 1000,
  });
  const contests: CFContest[] = contestCatalog.data?.contests ?? [];
  const [currentPage, setCurrentPage] = useState<Page>(() => pathToPage(window.location.pathname));
  const [, setNavigationRevision] = useState(0);
  const [solveTarget, setSolveTarget] = useState<SolveTarget | null>(() => parseSolveTarget(window.location.pathname, window.location.search));
  const [initialHandleRestoreComplete, setInitialHandleRestoreComplete] = useState(false);
  const [hadSavedProfile] = useState(() => {
    try { return Boolean(localStorage.getItem('cf-last-handle')); }
    catch { return false; }
  });
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'warning' | 'info'; message: string } | null>(null);
  const [logoutError, setLogoutError] = useState(false);
  const logoutInFlightRef = useRef(false);
  const pendingRef = useRef<{ handle: string; navigateTo: Page | null; attempts: number; lastEpoch: number } | null>(null);
  const loadGenerationRef = useRef(0);
  const submissionRequestRef = useRef(0);
  const [stats, setStats] = useState<CFProblemStats | null>(null);
  const initialPathRef = useRef(window.location.pathname);
  const retryInFlightRef = useRef(false);
  const [friendProfileContext, setFriendProfileContext] = useState<{ ownerHandle: string; friendHandle: string } | null>(null);

  useEffect(() => {
    if (accountId && currentUser) claimTarget(accountId, currentUser.handle);
  }, [accountId, currentUser, claimTarget]);

  const navigate = useCallback((page: Page, replace = false) => {
    setCurrentPage(page);
    setSolveTarget(null);
    const path = pageToPath(page);
    if (window.location.pathname === path) return;
    setNavigationRevision(revision => revision + 1);
    if (replace) {
      window.history.replaceState({ page }, '', path);
    } else {
      window.history.pushState({ page }, '', path);
    }
    document.scrollingElement?.scrollTo?.(0, 0);
  }, []);

  const navigateToSolve = useCallback((target: SolveTarget, replace = false) => {
    const path = solvePath(target.contestId, target.index, target.topicId, target.returnTo, target.level);
    setCurrentPage('solve');
    setSolveTarget(target);
    if (window.location.pathname + window.location.search !== path) {
      const state = solveHistoryState(target, window.location.pathname, window.location.search,
        replace || target.returnTo === 'problems' ? window.history.state : undefined);
      if (replace) window.history.replaceState(state, '', path);
      else window.history.pushState(state, '', path);
    }
    document.scrollingElement?.scrollTo?.(0, 0);
  }, []);

  const restoringProfile = hadSavedProfile && !initialHandleRestoreComplete
    && AUTHENTICATED_PAGES.has(currentPage) && !currentUser;
  const activePage = AUTHENTICATED_PAGES.has(currentPage) && !currentUser && !restoringProfile ? 'search' : currentPage;
  const unknownPath = !isKnownAppPath(window.location.pathname);
  const pageTitle = unknownPath || activePage === 'search' || activePage === 'pricing' || activePage === 'privacy' || activePage === 'support' ? null : PAGE_TITLES[activePage];

  useEffect(() => {
    document.title = unknownPath ? 'Page not found | CF Tracker' : activePage === 'support' ? 'Help and support | CF Tracker' : activePage === 'pricing' ? 'Pricing | CF Tracker' : activePage === 'privacy'
      ? 'Data and privacy | CF Tracker' : 'CF Tracker | Codeforces Practice and Analytics';
  }, [activePage, unknownPath]);

  const loadUserData = useCallback(async (handle: string, navigateTo: Page | null = null, knownUser?: CFUser): Promise<boolean> => {
    const generation = loadGenerationRef.current + 1;
    loadGenerationRef.current = generation;
    staleRefreshRef.current++;
    staleRefreshControllerRef.current?.abort();
    staleRefreshControllerRef.current = null;
    const submissionRequest = ++submissionRequestRef.current;
    const previousPending = pendingRef.current;
    pendingRef.current = null;
    cfApi.clearCache(); // Clear cache to ensure fresh data
    // A selected search result already carries the profile response's freshness.
    if (!knownUser) cfApi.clearProfileFreshness(handle);
    await Promise.resolve();
    if (loadGenerationRef.current !== generation) return false;
    setIsLoading(true);
    setNotice(null);
    setIsSubmissionHistoryLoading(true);
    setSubmissionError(false);
    setRatingStatus('loading');
    setNextSubmissionOffset(null);
    setIsLoadingOlder(false);
    setOlderHistoryError(null);
    setProfileDataStale(false);
    setRefreshingStale(false);
    olderRequestRef.current = null;
    try {
      const userRequest = knownUser ? Promise.resolve(knownUser) : cfApi.getUserInfo(handle);
      // Handle both background requests immediately, even if the profile fails.
      const ratingRequest = Promise.allSettled([cfApi.getUserRatingHistory(handle)] as const);
      const submissionsRequest = Promise.allSettled([cfApi.getUserSubmissions(handle)] as const);
      const user = await userRequest;
      if (loadGenerationRef.current !== generation) return false;
      setCurrentUser(user);
      setRatingHistory([]);
      setProfileDataStale(cfApi.hasStaleProfileData(handle));
      setSubmissions([]);
      setSubmissionsAvailable(false);
      setStats(null);
      setIsLoading(false);

      void ratingRequest.then(([result]) => {
        if (loadGenerationRef.current !== generation) return;
        setRatingHistory(result.status === 'fulfilled' ? result.value : []);
        setRatingStatus(result.status === 'fulfilled' ? 'ready' : 'error');
      });
      void submissionsRequest.then(([result]) => {
        if (loadGenerationRef.current !== generation || submissionRequestRef.current !== submissionRequest) return;
        const data = result.status === 'fulfilled' ? result.value : [];
        setSubmissions(data);
        setSubmissionsAvailable(result.status === 'fulfilled');
        setSubmissionError(result.status === 'rejected');
        setProfileDataStale(cfApi.hasStaleProfileData(handle));
        setStats(result.status === 'fulfilled' ? calculateProblemStats(data) : null);
        setNextSubmissionOffset(data.length === SUBMISSION_FETCH_LIMIT ? data.length + 1 : null);
        setIsSubmissionHistoryLoading(false);
      });
      void Promise.all([submissionsRequest, ratingRequest]).then(([[submissionsResult], [ratingResult]]) => {
        if (loadGenerationRef.current !== generation) return;
        const submissionsSuccess = submissionRequestRef.current !== submissionRequest || submissionsResult.status === 'fulfilled';
        const ratingSuccess = ratingResult.status === 'fulfilled';

        if (!submissionsSuccess) {
          console.warn('Submissions API failed:', submissionsResult.status === 'rejected' ? submissionsResult.reason : 'Unknown error');
        }
        if (!ratingSuccess) {
          console.warn('Rating history API failed:', ratingResult.status === 'rejected' ? ratingResult.reason : 'Unknown error');
        }

        if (!submissionsSuccess || !ratingSuccess) {
          const unavailable: string[] = [];
          const partialFailures: ApiError[] = [];
          if (!submissionsSuccess && submissionsResult.status === 'rejected') {
            unavailable.push('submissions');
            partialFailures.push(toApiError(submissionsResult.reason));
          }
          if (ratingResult.status === 'rejected') {
            unavailable.push('rating history');
            partialFailures.push(toApiError(ratingResult.reason));
          }
          const throttledFailure = partialFailures.find(
            (apiError) =>
              apiError.kind === 'rate-limited' || apiError.kind === 'unreachable' || apiError.kind === 'timeout'
          );
          setNotice(
            throttledFailure
              ? { tone: 'warning', message: throttledFailure.message }
              : { tone: 'info', message: `Partial data loaded (${unavailable.join(', ')} unavailable). Stats may be incomplete.` }
          );
        }

      });
      return true;
    } catch (err) {
      if (loadGenerationRef.current !== generation) return false;
      const apiError = toApiError(err);
      const retryable = apiError.kind === 'unreachable' || apiError.kind === 'timeout';
      setProfileDataStale(cfApi.hasStaleProfileData(handle));
      setNotice({ tone: retryable ? 'warning' : 'error', message: apiError.kind === 'not-found' ? USER_NOT_FOUND_MESSAGE : apiError.message });
      pendingRef.current = retryable
        ? (previousPending?.handle === handle
          ? { ...previousPending, navigateTo: navigateTo ?? previousPending.navigateTo }
          : { handle, navigateTo, attempts: 0, lastEpoch: -1 })
        : null;
      setIsLoading(false);
      setIsSubmissionHistoryLoading(false);
      setCurrentUser(null);
      setSubmissions([]);
      setRatingHistory([]);
      setRatingStatus('error');
      setSubmissionsAvailable(false);
      setStats(null);
      return false;
    }
  }, []);

  const retryRatingHistory = useCallback(async () => {
    if (!currentUser) return;
    const generation = loadGenerationRef.current;
    setRatingStatus('loading');
    try {
      const history = await cfApi.getUserRatingHistory(currentUser.handle);
      if (loadGenerationRef.current !== generation) return;
      setRatingHistory(history);
      setRatingStatus('ready');
      setNotice(null);
    } catch {
      if (loadGenerationRef.current === generation) setRatingStatus('error');
    }
  }, [currentUser]);

  const retrySubmissionHistory = useCallback(async (fresh = false): Promise<boolean> => {
    if (!currentUser) return false;
    const generation = loadGenerationRef.current;
    const submissionRequest = ++submissionRequestRef.current;
    setIsSubmissionHistoryLoading(true);
    setSubmissionError(false);
    try {
      const data = fresh ? await cfApi.getUserSubmissions(currentUser.handle, SUBMISSION_FETCH_LIMIT, 1, true)
        : await cfApi.getUserSubmissions(currentUser.handle);
      if (loadGenerationRef.current !== generation || submissionRequestRef.current !== submissionRequest) return false;
      cfApi.clearOlderSubmissionFreshness(currentUser.handle);
      setSubmissions(data);
      setSubmissionsAvailable(true);
      setStats(calculateProblemStats(data));
      setNextSubmissionOffset(data.length === SUBMISSION_FETCH_LIMIT ? data.length + 1 : null);
      setProfileDataStale(cfApi.hasStaleProfileData(currentUser.handle));
      setNotice(null);
      return !fresh || !cfApi.hasStaleProfileData(currentUser.handle);
    } catch {
      if (loadGenerationRef.current === generation && submissionRequestRef.current === submissionRequest) setSubmissionError(true);
      return false;
    } finally {
      if (loadGenerationRef.current === generation && submissionRequestRef.current === submissionRequest) setIsSubmissionHistoryLoading(false);
    }
  }, [currentUser]);

  const refreshStaleProfile = useCallback(async () => {
    if (!currentUser || refreshingStale || isLoadingOlder || isSubmissionHistoryLoading || ratingStatus === 'loading') return;
    const generation = loadGenerationRef.current;
    const refresh = ++staleRefreshRef.current;
    const controller = new AbortController();
    staleRefreshControllerRef.current = controller;
    const submissionRequest = ++submissionRequestRef.current;
    setRefreshingStale(true);
    const [profile, rating, history] = await Promise.allSettled([
      cfApi.getUserInfo(currentUser.handle, controller.signal),
      cfApi.getUserRatingHistory(currentUser.handle, controller.signal),
      cfApi.getUserSubmissions(currentUser.handle, SUBMISSION_FETCH_LIMIT, 1, true, controller.signal),
    ]);
    if (generation !== loadGenerationRef.current || refresh !== staleRefreshRef.current) return;
    staleRefreshControllerRef.current = null;
    if (profile.status === 'fulfilled' && !cfApi.isStaleProfileResource(currentUser.handle, 'profile')) setCurrentUser(profile.value);
    if (rating.status === 'fulfilled' && !cfApi.isStaleProfileResource(currentUser.handle, 'rating')) {
      setRatingHistory(rating.value);
      setRatingStatus('ready');
    }
    if (history.status === 'fulfilled' && !cfApi.isStaleProfileResource(currentUser.handle, 'submissions')
      && submissionRequest === submissionRequestRef.current) {
      if (history.value.length < SUBMISSION_FETCH_LIMIT) cfApi.clearOlderSubmissionFreshness(currentUser.handle);
      const seen = new Set(history.value.map(item => item.id));
      const older = history.value.length === SUBMISSION_FETCH_LIMIT
        ? submissions.slice(SUBMISSION_FETCH_LIMIT).filter(item => !seen.has(item.id)) : [];
      const combined = [...history.value, ...older];
      setSubmissions(combined);
      setSubmissionsAvailable(true);
      setStats(calculateProblemStats(combined));
      // Revisit older pages after a refresh so shifting offsets cannot silently skip rows.
      setNextSubmissionOffset(history.value.length === SUBMISSION_FETCH_LIMIT ? SUBMISSION_FETCH_LIMIT + 1 : null);
    }
    const stale = cfApi.hasStaleProfileData(currentUser.handle);
    setProfileDataStale(stale);
    setRefreshingStale(false);
    setNotice(profile.status === 'rejected' || rating.status === 'rejected' || history.status === 'rejected' || stale
      ? { tone: 'warning', message: 'Some profile data could not be refreshed. Your available data is still shown. Try again later.' }
      : null);
  }, [currentUser, refreshingStale, isLoadingOlder, isSubmissionHistoryLoading, ratingStatus, submissions]);

  const handleLoadOlderSubmissions = async () => {
    if (!currentUser || isLoading || refreshingStale || nextSubmissionOffset === null || olderRequestRef.current !== null) return;
    const generation = loadGenerationRef.current;
    const submissionRequest = submissionRequestRef.current;
    olderRequestRef.current = generation;
    setIsLoadingOlder(true);
    setOlderHistoryError(null);
    try {
      const page = await cfApi.getUserSubmissions(currentUser.handle, OLDER_SUBMISSION_PAGE_SIZE, nextSubmissionOffset);
      if (loadGenerationRef.current !== generation || submissionRequestRef.current !== submissionRequest) return;

      const seen = new Set(submissions.map(({ id }) => id));
      const olderSubmissions = page.filter(({ id }) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      setProfileDataStale(cfApi.hasStaleProfileData(currentUser.handle));
      if (olderSubmissions.length > 0) {
        const combined = [...submissions, ...olderSubmissions];
        setSubmissions(combined);
        setStats(calculateProblemStats(combined));
      }
      setNextSubmissionOffset(
        page.length === OLDER_SUBMISSION_PAGE_SIZE ? nextSubmissionOffset + page.length : null
      );
    } catch (error) {
      if (loadGenerationRef.current === generation && submissionRequestRef.current === submissionRequest) {
        setOlderHistoryError(toApiError(error).message);
      }
    } finally {
      if (olderRequestRef.current === generation) {
        olderRequestRef.current = null;
        setIsLoadingOlder(false);
      }
    }
  };

  const handlePostSubmitRefresh = useCallback(async () => {
    if (!currentUser) return;
    const generation = loadGenerationRef.current;
    const submissionRequest = ++submissionRequestRef.current;
    try {
      const updated = await cfApi.getUserSubmissions(currentUser.handle, SUBMISSION_FETCH_LIMIT, 1, true);
      if (loadGenerationRef.current !== generation || submissionRequestRef.current !== submissionRequest) return;
      setSubmissions(updated);
      setSubmissionsAvailable(true);
      setSubmissionError(false);
      setIsSubmissionHistoryLoading(false);
      setStats(calculateProblemStats(updated));
      setNextSubmissionOffset(updated.length === SUBMISSION_FETCH_LIMIT ? updated.length + 1 : null);
      setOlderHistoryError(null);
      setProfileDataStale(cfApi.hasStaleProfileData(currentUser.handle));
    } catch (error) {
      if (loadGenerationRef.current !== generation || submissionRequestRef.current !== submissionRequest) return;
      setIsSubmissionHistoryLoading(false);
      if (!submissionsAvailable) setSubmissionError(true);
      const apiError = toApiError(error);
      setNotice({ tone: 'warning', message: 'The submission was sent, but the latest submissions could not be refreshed: ' + apiError.message });
    }
  }, [currentUser, submissionsAvailable]);

  const handleOpenFriendProfile = useCallback(async (ownerHandle: string, friendHandle: string) => {
    setFriendProfileContext({ ownerHandle, friendHandle });
    const request = loadUserData(friendHandle, 'overview');
    const generation = loadGenerationRef.current;
    const loaded = await request;
    if (loadGenerationRef.current !== generation) return;
    if (!loaded) {
      setFriendProfileContext(null);
      return;
    }
    navigate('overview');
  }, [loadUserData, navigate]);

  const handleReturnToOwnerFriends = useCallback(async () => {
    if (!friendProfileContext) return;
    const loaded = await loadUserData(friendProfileContext.ownerHandle, 'friends');
    if (!loaded) return;
    setFriendProfileContext(null);
    navigate('friends');
  }, [friendProfileContext, loadUserData, navigate]);

  const handleSearch = useCallback(async (handle: string, user?: CFUser) => {
    setFriendProfileContext(null);
    const loaded = await loadUserData(handle, 'overview', user);
    if (loaded) navigate('overview');
    return loaded;
  }, [loadUserData, navigate]);

  const handleBackendUnavailable = useCallback((handle: string) => {
    setNotice({ tone: 'warning', message: BACKEND_UNAVAILABLE_MESSAGE });
    const current = pendingRef.current;
    if (!current || current.handle !== handle) {
      pendingRef.current = { handle, navigateTo: 'overview', attempts: 0, lastEpoch: -1 };
    }
  }, []);

  const handleRetry = useCallback(() => {
    const pending = pendingRef.current;
    const handle = pending?.handle ?? currentUser?.handle ?? localStorage.getItem('cf-last-handle');
    if (!handle) return;
    const request = loadUserData(handle, pending?.navigateTo);
    const generation = loadGenerationRef.current;
    void request.then(loaded => {
      if (loaded && pending?.navigateTo && loadGenerationRef.current === generation) navigate(pending.navigateTo);
    });
  }, [currentUser, loadUserData, navigate]);

  const handleNavigate = useCallback((page: string) => {
    if (isPage(page)) navigate(page);
  }, [navigate]);

  const clearWorkspace = useCallback(() => {
    loadGenerationRef.current += 1;
    staleRefreshRef.current++;
    staleRefreshControllerRef.current?.abort();
    staleRefreshControllerRef.current = null;
    pendingRef.current = null;
    setIsLoading(false);
    setFriendProfileContext(null);
    setIsSubmissionHistoryLoading(false);
    setNextSubmissionOffset(null);
    olderRequestRef.current = null;
    setIsLoadingOlder(false);
    setOlderHistoryError(null);
    setProfileDataStale(false);
    setRefreshingStale(false);
    setCurrentUser(null);
    setSubmissions([]);
    setRatingHistory([]);
    setSubmissionsAvailable(false);
    setStats(null);
    try {
      localStorage.removeItem('cf-last-handle');
      localStorage.removeItem('cf-recent-searches');
    } catch { /* Browser storage may be unavailable. */ }
    useCacheStore.getState().clear();
    cfApi.clearCache();
  }, []);

  const handleLogout = useCallback(() => {
    if (logoutInFlightRef.current) return;
    logoutInFlightRef.current = true;
    const signingOutAccount = useAccountStore.getState().account;
    setLogoutError(false);
    void (async () => {
      try {
        await signOutAccount();
      } catch {
        if (useAccountStore.getState().account === signingOutAccount) setLogoutError(true);
        return;
      } finally {
        logoutInFlightRef.current = false;
      }
      if (useAccountStore.getState().account) return;
      loadGenerationRef.current += 1;
      pendingRef.current = null;
      setIsLoading(false);
      clearWorkspace();
      navigate('search', true);
    })();
  }, [clearWorkspace, navigate, signOutAccount]);

  const handleClearCache = useCallback(() => {
    cfApi.clearCache();
    if (currentUser) {
      loadUserData(currentUser.handle);
    }
  }, [currentUser, loadUserData]);

  // A failed session read (a 401 for a guest) must not block the guest boot.
  useEffect(() => {
    void bootstrapAccount();
  }, [bootstrapAccount]);

  // Load last searched handle on startup
  useEffect(() => {
    const restoreLastHandle = async () => {
      await Promise.resolve();
      try {
        const savedHandle = localStorage.getItem('cf-last-handle');
        if (savedHandle) {
          const loaded = await loadUserData(savedHandle, initialPathRef.current === '/' ? 'overview' : null);
          if (loaded && initialPathRef.current === '/') navigate('overview');
        }
      } finally {
        setInitialHandleRestoreComplete(true);
      }
    };
    void restoreLastHandle();
  }, [loadUserData, navigate]);

  // Retry a pending lookup as soon as the backend reports itself healthy again.
  // The health store is read through a subscription instead of component state so that a
  // health transition never re-renders this tree: an interrupted render can strand the
  // pending retry behind a stale tree.
  useEffect(() => {
    const unsubscribe = subscribeBackendHealth(() => {
      const snapshot = getBackendHealthSnapshot();
      if (snapshot.status !== 'healthy') return;
      const current = pendingRef.current;
      if (!current || current.attempts >= MAX_AUTO_RETRIES) return;
      if (current.attempts > 0 && current.lastEpoch === snapshot.healthyEpoch) return;
      if (retryInFlightRef.current) return;

      const attempt = { ...current, attempts: current.attempts + 1, lastEpoch: snapshot.healthyEpoch };
      pendingRef.current = attempt;
      retryInFlightRef.current = true;
      const generation = loadGenerationRef.current + 1;
      void loadUserData(attempt.handle, attempt.navigateTo).then((loaded) => {
        if (loaded && attempt.navigateTo && loadGenerationRef.current === generation) {
          navigate(attempt.navigateTo);
        }
        retryInFlightRef.current = false;
      });
    });
    return unsubscribe;
  }, [loadUserData, navigate]);

  useEffect(() => {
    if (AUTHENTICATED_PAGES.has(currentPage) && !currentUser && !initialHandleRestoreComplete
      && Boolean(localStorage.getItem('cf-last-handle'))) return;
    // Navigation updates the URL before React commits the next page. A pending
    // effect from the previous page must not replace a newly opened problem URL.
    if (!isKnownAppPath(window.location.pathname) || activePage === 'solve' || parseSolveTarget(window.location.pathname)) return;
    const path = pageToPath(activePage);
    if (window.location.pathname !== path) {
      window.history.replaceState({ page: activePage }, '', path);
    }
  }, [activePage, currentPage, currentUser, initialHandleRestoreComplete]);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPage(pathToPage(window.location.pathname));
      setSolveTarget(parseSolveTarget(window.location.pathname, window.location.search));
      setNavigationRevision(revision => revision + 1);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const handleNavigateEvent = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const detail = event.detail;
      if (typeof detail !== 'string' || !isPage(detail)) return;
      navigate(detail);
    };
    window.addEventListener('cf-tracker:navigate', handleNavigateEvent);
    return () => window.removeEventListener('cf-tracker:navigate', handleNavigateEvent);
  }, [navigate]);

  useEffect(() => {
    const handlePracticeTopic = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const selection = parsePracticeSelection(typeof event.detail === 'string' ? { topicId: event.detail } : event.detail);
      if (!selection) return;
      const path = '/practice?topic=' + encodeURIComponent(selection.topicId) + (selection.level ? '&level=' + selection.level : '');
      setCurrentPage('practice');
      setSolveTarget(null);
      setNavigationRevision(revision => revision + 1);
      if (window.location.pathname + window.location.search + window.location.hash !== path) {
        window.history.pushState({ page: 'practice' }, '', path);
      }
      document.scrollingElement?.scrollTo?.(0, 0);
    };
    window.addEventListener('cf-tracker:practice-topic', handlePracticeTopic);
    return () => window.removeEventListener('cf-tracker:practice-topic', handlePracticeTopic);
  }, []);

  useEffect(() => {
    const handleSolveEvent = (event: Event) => {
      if (!(event instanceof CustomEvent) || !event.detail || typeof event.detail !== 'object') return;
      const detail = event.detail as Partial<SolveTarget>;
      if (!Number.isSafeInteger(detail.contestId) || (detail.contestId ?? 0) <= 0 || typeof detail.index !== 'string' || !/^[A-Z][0-9]{0,2}$/.test(detail.index)) return;
      const topicId = isPracticeTopicId(detail.topicId) ? detail.topicId : null;
      const returnTo = detail.returnTo === 'home' || detail.returnTo === 'plan' || detail.returnTo === 'review'
        || detail.returnTo === 'queue' || detail.returnTo === 'problems' ? detail.returnTo : undefined;
      navigateToSolve({ contestId: detail.contestId as number, index: detail.index,
        ...(topicId ? { topicId } : {}), ...(returnTo ? { returnTo } : {}),
        ...(topicId && isSolveLevel(detail.level) ? { level: detail.level } : {}) });
    };
    window.addEventListener('cf-tracker:solve', handleSolveEvent);
    return () => window.removeEventListener('cf-tracker:solve', handleSolveEvent);
  }, [navigateToSolve]);

  // Save the resume handle: the owner while a friend profile is open, otherwise the tracked user
  useEffect(() => {
    const resumeHandle = friendProfileContext?.ownerHandle ?? currentUser?.handle;
    if (resumeHandle) {
      localStorage.setItem('cf-last-handle', resumeHandle);
    }
  }, [currentUser, friendProfileContext]);

  // Handle logout event from keyboard shortcuts
  useEffect(() => {
    const handleLogoutEvent = () => handleLogout();
    window.addEventListener('cf-tracker:logout', handleLogoutEvent);
    return () => window.removeEventListener('cf-tracker:logout', handleLogoutEvent);
  }, [handleLogout]);

  useEffect(() => {
    const handleDeletion = () => clearWorkspace();
    window.addEventListener('cf-tracker:account-deleted', handleDeletion);
    return () => window.removeEventListener('cf-tracker:account-deleted', handleDeletion);
  }, [clearWorkspace]);

  // Handle refresh event from keyboard shortcuts
  useEffect(() => {
    const handleRefresh = () => {
      if (currentUser) {
        loadUserData(currentUser.handle);
      }
    };
    window.addEventListener('cf-tracker:refresh', handleRefresh);
    return () => window.removeEventListener('cf-tracker:refresh', handleRefresh);
  }, [currentUser, loadUserData]);

  const activeFriendContext = friendProfileContext !== null && currentUser?.handle === friendProfileContext.friendHandle
    ? friendProfileContext
    : null;

  const renderPage = () => {
    if (unknownPath) return (
      <section className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5">
        <h1 className="text-2xl font-semibold">Page not found</h1>
        <p>The requested page does not exist.</p>
        <a href="/" className="text-[rgb(var(--primary))] underline" onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigate('search');
        }}>Return to search</a>
      </section>
    );
    const isProfileLoading = isLoading && activePage !== 'search';
    const isDataLoading = isProfileLoading || isSubmissionHistoryLoading;
    const searchPage = (
      <SearchPage onUserFound={handleSearch} onNavigate={handleNavigate} onBackendUnavailable={handleBackendUnavailable} />
    );

    const familyLoadingState = (
      <div className="space-y-6" role="status" aria-busy="true">
        <span className="sr-only">Loading statistics</span>
        <Skeleton variant="card" />
        <Skeleton variant="chart" />
      </div>
    );
    const submissionFailureState = (
      <div role="alert" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5">
        <p className="text-sm text-[rgb(var(--destructive-text))]">Submission history could not be loaded. Statistics are unavailable.</p>
        <button type="button" className="mt-3 rounded-md px-2 py-2 text-sm font-semibold text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => void retrySubmissionHistory()}>Retry loading history</button>
      </div>
    );

    if (restoringProfile) return familyLoadingState;

    switch (activePage) {
      case 'overview':
        if (!currentUser) return searchPage;
        return (
          <Overview user={isProfileLoading ? null : currentUser} stats={isDataLoading ? null : stats}
            ratingHistory={ratingHistory} ratingStatus={isProfileLoading ? 'loading' : ratingStatus}
            onRetryRatingHistory={() => void retryRatingHistory()} onViewProblems={() => navigate('problems')}
            onViewContests={() => navigate('contests')} />
        );
      case 'solving':
        if (!currentUser) return searchPage;
        if (submissionError) return submissionFailureState;
        if (isDataLoading || stats === null) return familyLoadingState;
        return <Solving stats={stats} submissions={submissions} />;
      case 'consistency':
        if (!currentUser) return searchPage;
        if (submissionError) return submissionFailureState;
        if (ratingStatus === 'error') return <div role="alert">Rating history could not be loaded. <button className="underline" onClick={() => void retryRatingHistory()}>Retry</button></div>;
        if (ratingStatus === 'loading') return familyLoadingState;
        if (isDataLoading || stats === null) return familyLoadingState;
        return <Consistency stats={stats} submissions={submissions} ratingHistory={ratingHistory} />;
      case 'practice':
        return (<>
          {targetStorageError && <div role="alert" className="mb-4 space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
            <p>{targetStorageError}</p>
            <button type="button" className="min-h-11 text-[rgb(var(--primary))] underline" onClick={retryTargetStorage}>Retry difficulty storage</button>
          </div>}
          <Suspense fallback={<div role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Opening Practice…</div>}>
            <Practice
              key={currentUser?.handle ?? 'guest'}
              accountId={currentUser ? accountId : null}
              handle={currentUser?.handle ?? ''}
              rating={currentUser?.rating ?? 0}
              selectedTarget={practiceTargets.get(practiceTargetScope(accountId, currentUser?.handle ?? ''))
                ?? (currentUser ? practiceTargets.get(currentUser.handle) : undefined) ?? null}
              onTargetChange={target => setTarget(accountId, currentUser?.handle ?? '', target)}
              submissions={currentUser && submissionsAvailable ? submissions : null}
              submissionsLoading={isSubmissionHistoryLoading}
              onRetryHistory={() => void retrySubmissionHistory()}
              onRefreshHistory={() => retrySubmissionHistory(true)}
              historyStale={profileDataStale}
              canLoadOlder={nextSubmissionOffset !== null}
            />
          </Suspense>
        </>);
      case 'problems':
        if (!currentUser) return searchPage;
        if (submissionError) return submissionFailureState;
        return <Problems submissions={isDataLoading ? null : submissions} stats={isDataLoading ? null : stats} />;
      case 'solve':
        if (!solveTarget) return <p className="rounded-2xl border border-[rgb(var(--card-border))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Choose a problem from Practice or Problems to open the solver.</p>;
        return (
          <Suspense fallback={<div role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Opening the problem editor…</div>}>
            <Solve
              key={solveTarget.contestId + '-' + solveTarget.index}
              target={solveTarget}
              accountId={accountId}
              handle={currentUser?.handle ?? ''}
              onBack={reflection => {
                const returnPath = practiceReturnPath(solveTarget, window.history.state);
                if (!reflection && solveTarget.returnTo === 'problems') {
                  const state = problemsReturnState(solveTarget, window.history.state);
                  navigate('problems');
                  window.history.replaceState(state, '', returnPath);
                  return;
                }
                navigate('practice');
                if (!reflection) window.history.replaceState({ page: 'practice' }, '', returnPath);
              }}
              onRefreshSubmissions={handlePostSubmitRefresh}
            />
          </Suspense>
        );
      case 'contests':
        if (!currentUser) return searchPage;
        if (ratingStatus === 'error') return <div role="alert">Rating history could not be loaded. <button className="underline" onClick={() => void retryRatingHistory()}>Retry</button></div>;
        return <>
          {contestCatalog.isError || contestCatalog.data?.stale ? <p role="status" className="mb-4 text-sm">
            {contestCatalog.isError ? 'Contest details could not be loaded.' : 'Contest details may be out of date.'}{' '}
            <button type="button" className="underline" onClick={() => void contestCatalog.refetch()}>Retry contest details</button>
          </p> : null}
          <Contests ratingHistory={isProfileLoading || ratingStatus === 'loading' ? null : ratingHistory} contests={isProfileLoading ? null : contests} />
        </>;
      case 'heatmap':
        if (!currentUser) return searchPage;
        if (submissionError) return submissionFailureState;
        return <HeatmapPage submissions={isDataLoading ? null : submissions} />;
      case 'friends':
        if (!currentUser) return searchPage;
        return <Friends ownerHandle={friendProfileContext?.ownerHandle ?? currentUser.handle} onOpenProfile={handleOpenFriendProfile} />;
      case 'settings':
        return <Settings user={currentUser} onLogout={handleLogout} onClearCache={handleClearCache} />;
      case 'pricing':
        return <PricingPage onNavigate={handleNavigate} accountAvailable={accountAvailable} workspaceAvailable={Boolean(currentUser)}
          offer={<Suspense fallback={null}><ReportOffer /></Suspense>} />;
      case 'support':
        return <SupportPage onNavigate={handleNavigate} />;
      case 'privacy':
        return <DataPrivacyPage onNavigate={handleNavigate} signedIn={accountAvailable} />;
      case 'search':
      default:
        return searchPage;
    }
  };

  return (
    <div className="min-h-screen bg-[rgb(var(--background))] relative">
      <Atmosphere atmosphere={atmosphere} motion={effectiveMotion} />

      <div className="relative z-10">
        <SciFiHeader
          user={currentUser}
          onSearch={handleSearch}
          onNavigate={handleNavigate}
          currentPage={activePage}
          isLoading={isLoading}
        />

        {logoutError && <div role="alert" className="mb-4 space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
          <p>Sign-out could not be confirmed. Retry before leaving this device.</p>
          <button type="button" className="min-h-11 text-[rgb(var(--primary))] underline" onClick={handleLogout}>Retry sign-out</button>
        </div>}
        {notice && <AppNotice tone={notice.tone} message={notice.message} onRetry={handleRetry} />}

        <main className={activePage === 'search' || activePage === 'pricing' ? 'workspace-content' : 'workspace-content workspace-content--inside'}>
          {pageTitle && activePage !== 'solve' && activePage !== 'overview' ? (
            <div className="workspace-page-heading">
              <h1 className="font-display text-3xl font-semibold tracking-tight text-[rgb(var(--foreground))] sm:text-4xl">
                {pageTitle.title}
              </h1>
              <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{pageTitle.description}</p>
            </div>
          ) : null}
          {activeFriendContext && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgb(var(--card-border))]/60 bg-[rgb(var(--card))]/60 px-4 py-3">
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                {activePage === 'friends'
                  ? `Showing ${activeFriendContext.ownerHandle}'s friends while you track ${activeFriendContext.friendHandle}`
                  : `Tracking ${activeFriendContext.friendHandle} from ${activeFriendContext.ownerHandle}'s friends`}
              </p>
              <Button
                type="button"
                variant="outline"
                size="md"
                leftIcon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}
                onClick={() => void handleReturnToOwnerFriends()}
              >
                {activePage === 'friends'
                  ? `Track ${activeFriendContext.ownerHandle}`
                  : `Back to ${activeFriendContext.ownerHandle}'s friends`}
              </Button>
            </div>
          )}
          <ErrorBoundary>
            {currentUser && !isLoading && SUBMISSION_PAGES.has(activePage) && (
              <SubmissionCoverage
                submissions={submissionsAvailable ? submissions : null}
                loading={isSubmissionHistoryLoading}
                onLoadOlder={nextSubmissionOffset === null ? undefined : () => void handleLoadOlderSubmissions()}
                loadingOlder={isLoadingOlder}
                olderError={olderHistoryError}
                stale={profileDataStale}
                staleExpiredAt={profileDataStale ? cfApi.getStaleProfileExpiredAt(currentUser.handle) : null}
                onRefreshStale={() => void refreshStaleProfile()}
                refreshingStale={refreshingStale || isLoadingOlder || isSubmissionHistoryLoading || ratingStatus === 'loading'}
              />
            )}
            <RouteLoadBoundary key={activePage === 'solve' ? `solve-${solveTarget?.contestId}-${solveTarget?.index}` : activePage}>
              <div className="motion-page">
                <Suspense fallback={<div role="status" className="rounded-2xl border border-[rgb(var(--card-border))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Opening view…</div>}>
                  {renderPage()}
                </Suspense>
              </div>
            </RouteLoadBoundary>
            {activePage === 'overview' && currentUser && !isLoading && !isSubmissionHistoryLoading && ratingStatus === 'ready' && (
              <RouteLoadBoundary>
                <Suspense fallback={<div role="status" className="text-sm text-[rgb(var(--muted-foreground))]">Opening contest practice…</div>}>
                  <ContestPractice
                    key={currentUser.handle}
                    accountId={accountId}
                    handle={currentUser.handle}
                    selectedTarget={practiceTargets.get(practiceTargetScope(accountId, currentUser.handle))
                      ?? practiceTargets.get(currentUser.handle) ?? null}
                    historyIncomplete={nextSubmissionOffset !== null || !submissionsAvailable}
                    onRefresh={() => void loadUserData(currentUser.handle)}
                    currentStreak={submissionsAvailable ? stats?.streakData.currentStreak : undefined}
                    ratingHistory={ratingHistory}
                    contests={contests}
                    submissions={submissionsAvailable ? submissions : null}
                  />
                </Suspense>
              </RouteLoadBoundary>
            )}
          </ErrorBoundary>
        </main>

          <footer className="border-t border-[rgb(var(--card-border))]/50 py-6 px-4 relative">
            <div className="relative mx-auto max-w-7xl text-center text-[rgb(var(--muted-foreground))]">
              {!currentUser && activePage === 'search' && <p className="text-sm">
                Data provided by <a href="https://codeforces.com/api" target="_blank" rel="noopener noreferrer" className="text-[rgb(var(--primary))] underline underline-offset-2">Codeforces API</a>
              </p>}
              <nav aria-label="Information" className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-2">
                <PublicLink href="/pricing" destination="pricing" onNavigate={handleNavigate} className="public-back-link">Pricing</PublicLink>
                <PublicLink href="/privacy" destination="privacy" onNavigate={handleNavigate} className="public-back-link">Data and privacy</PublicLink>
                <PublicLink href="/support" destination="support" onNavigate={handleNavigate} className="public-back-link">Help and support</PublicLink>
              </nav>
              {!currentUser && activePage === 'search' && <p className="text-xs mt-4 text-[rgb(var(--muted-foreground))]">
                Press <kbd className="px-2 py-1 bg-[rgb(var(--secondary))] rounded text-[rgb(var(--foreground))] font-mono">Ctrl/⌘ + K</kbd> to focus search
              </p>}
            </div>
          </footer>
      </div>

      {/* Global keyboard shortcuts */}
      <GlobalShortcuts />
      <DeferredCommandPalette />
      {/* Keyboard shortcuts help modal */}
      <KeyboardShortcutsHelp />
      <DeferredAuthDialog />
    </div>
  );
}

export default function App() {
  if (window.location.pathname.replace(/\/+$/, '') === '/reset-password') return <ResetPassword />;
  if (window.location.pathname === '/topics' || window.location.pathname.startsWith('/topics/')) {
    return <Suspense fallback={<p role="status">Opening topics…</p>}><PublicTopicClient pathname={window.location.pathname} /></Suspense>;
  }
  return (
    <QueryClientProvider client={queryClient}>
      <KeyboardShortcutsProvider>
        <AppContent />
      </KeyboardShortcutsProvider>
    </QueryClientProvider>
  );
}
