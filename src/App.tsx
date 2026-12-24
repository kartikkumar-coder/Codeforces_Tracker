import { Suspense, lazy, useState, useCallback, useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { SciFiHeader } from '@/components/SciFiHeader';
import { useTheme } from '@/hooks/useTheme';
import { useMotionVisibility } from '@/hooks/useMotionPolicy';
import { cfApi } from '@/lib/api';
import { ResetPassword } from '@/pages/ResetPassword';
import { calculateProblemStats, SUBMISSION_FETCH_LIMIT } from '@/lib/stats';
import { isPage, pageToPath, parseSolveTarget, pathToPage, solvePath, type Page, type SolveTarget } from '@/lib/navigation';
import type { CFUser, CFSubmission, CFRatingChange, CFContest, CFProblemStats } from '@/types';
import { AppNotice } from '@/components/AppNotice';
import { SubmissionCoverage } from '@/components/SubmissionCoverage';
import { ContestPractice } from '@/components/overview/ContestPractice';
import {
  getBackendHealthSnapshot,
  subscribeBackendHealth,
} from '@/lib/backendHealthStore';
import { toApiError, BACKEND_UNAVAILABLE_MESSAGE, USER_NOT_FOUND_MESSAGE, type ApiError } from '@/lib/apiError';
import { Button } from '@/components/ui/Button';
import { Atmosphere } from '@/components/appearance/Atmosphere';
import { Skeleton } from '@/components/ui/Skeleton';
import { KeyboardShortcutsProvider } from '@/hooks/useKeyboardShortcuts';
import { ErrorBoundary } from '@/components/errors/ErrorBoundary';
import { CommandPalette } from '@/components/CommandPalette';
import { GlobalShortcuts } from '@/components/GlobalShortcuts';
import { KeyboardShortcutsHelp } from '@/components/KeyboardShortcutsHelp';
import { Contests } from '@/pages/Contests';
import { Consistency } from '@/pages/Consistency';
import { Friends } from '@/pages/Friends';
import { HeatmapPage } from '@/pages/Heatmap';
import { Overview } from '@/pages/Overview';
import { Problems } from '@/pages/Problems';
import { SearchPage } from '@/pages/Search';
import { Settings } from '@/pages/Settings';
import { Solving } from '@/pages/Solving';
import { AuthDialog } from '@/components/account/AuthDialog';
import { useAccountStore } from '@/stores/accountStore';
import { useCacheStore } from '@/stores/cacheStore';

const Practice = lazy(() => import('@/pages/Practice').then(({ Practice: page }) => ({ default: page })));
const Solve = lazy(() => import('@/pages/Solve').then(({ Solve: page }) => ({ default: page })));


const AUTHENTICATED_PAGES: ReadonlySet<Page> = new Set(['overview', 'solving', 'consistency', 'practice', 'problems', 'solve', 'contests', 'heatmap', 'friends']);
const MAX_AUTO_RETRIES = 5;
const OLDER_SUBMISSION_PAGE_SIZE = 1000;
const SUBMISSION_PAGES: ReadonlySet<Page> = new Set(['overview', 'solving', 'consistency', 'practice', 'problems', 'heatmap']);

const PAGE_TITLES: Readonly<Record<Page, { readonly title: string; readonly description: string }>> = {
  overview: { title: 'Standing', description: 'Where this account sits in the Codeforces ladder.' },
  solving: { title: 'Solving', description: 'What gets solved, how hard, and how it ends.' },
  consistency: { title: 'Consistency', description: 'How regularly the work happens.' },
  practice: { title: 'Practice', description: 'Work on weaker topics with problems near your target rating.' },
  problems: { title: 'Problems', description: 'The solved set, filterable by tag, rating and verdict.' },
  solve: { title: 'Solve', description: 'Practice locally or optionally submit through Codeforces.' },
  contests: { title: 'Contests', description: 'Rated contest history and the rating it moved.' },
  heatmap: { title: 'Activity', description: 'Every day with submissions, across the year.' },
  friends: { title: 'Friends', description: 'Manage the friend list saved to your account.' },
  settings: { title: 'Settings', description: 'Account, appearance and cached data.' },
  search: { title: '', description: '' },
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
  const signOutAccount = useAccountStore((state) => state.signOut);
  const [currentUser, setCurrentUser] = useState<CFUser | null>(null);
  const [submissions, setSubmissions] = useState<CFSubmission[]>([]);
  const [submissionsAvailable, setSubmissionsAvailable] = useState(false);
  const [isSubmissionHistoryLoading, setIsSubmissionHistoryLoading] = useState(false);
  const [profileDataStale, setProfileDataStale] = useState(false);
  const [nextSubmissionOffset, setNextSubmissionOffset] = useState<number | null>(null);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [olderHistoryError, setOlderHistoryError] = useState<string | null>(null);
  const olderRequestRef = useRef<number | null>(null);
  const [ratingHistory, setRatingHistory] = useState<CFRatingChange[]>([]);
  const [contests, setContests] = useState<CFContest[]>([]);
  const [currentPage, setCurrentPage] = useState<Page>(() => pathToPage(window.location.pathname));
  const [solveTarget, setSolveTarget] = useState<SolveTarget | null>(() => parseSolveTarget(window.location.pathname));
  const [initialHandleRestoreComplete, setInitialHandleRestoreComplete] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'warning' | 'info'; message: string } | null>(null);
  const pendingRef = useRef<{ handle: string; navigateTo: Page | null; attempts: number; lastEpoch: number } | null>(null);
  const loadGenerationRef = useRef(0);
  const [stats, setStats] = useState<CFProblemStats | null>(null);
  const initialPathRef = useRef(window.location.pathname);
  const retryInFlightRef = useRef(false);
  const [friendProfileContext, setFriendProfileContext] = useState<{ ownerHandle: string; friendHandle: string } | null>(null);

  const navigate = useCallback((page: Page, replace = false) => {
    setCurrentPage(page);
    setSolveTarget(null);
    const path = pageToPath(page);
    if (window.location.pathname === path) return;
    if (replace) {
      window.history.replaceState({ page }, '', path);
    } else {
      window.history.pushState({ page }, '', path);
    }
    document.scrollingElement?.scrollTo?.(0, 0);
  }, []);

  const navigateToSolve = useCallback((target: SolveTarget, replace = false) => {
    const path = solvePath(target.contestId, target.index);
    setCurrentPage('solve');
    setSolveTarget(target);
    if (window.location.pathname !== path) {
      if (replace) window.history.replaceState({ page: 'solve', ...target }, '', path);
      else window.history.pushState({ page: 'solve', ...target }, '', path);
    }
    document.scrollingElement?.scrollTo?.(0, 0);
  }, []);

  const activePage = AUTHENTICATED_PAGES.has(currentPage) && !currentUser ? 'search' : currentPage;
  const pageTitle = activePage === 'search' ? null : PAGE_TITLES[activePage];

  const loadUserData = useCallback(async (handle: string, navigateTo: Page | null = null): Promise<boolean> => {
    const generation = loadGenerationRef.current + 1;
    loadGenerationRef.current = generation;
    const previousPending = pendingRef.current;
    pendingRef.current = null;
    cfApi.clearCache(); // Clear cache to ensure fresh data
    cfApi.clearProfileFreshness(handle);
    await Promise.resolve();
    if (loadGenerationRef.current !== generation) return false;
    setIsLoading(true);
    setNotice(null);
    setIsSubmissionHistoryLoading(true);
    setNextSubmissionOffset(null);
    setIsLoadingOlder(false);
    setOlderHistoryError(null);
    setProfileDataStale(false);
    olderRequestRef.current = null;
    try {
      const profileRequest = Promise.allSettled([
        cfApi.getUserInfo(handle),
        cfApi.getUserRatingHistory(handle),
      ]);
      // Attach a rejection handler immediately while the profile and rating load.
      const submissionsRequest = Promise.allSettled([cfApi.getUserSubmissions(handle)] as const);
      const [userResult, ratingResult] = await profileRequest;
      if (loadGenerationRef.current !== generation) return false;

      const user = userResult.status === 'fulfilled' ? userResult.value : null;
      const userRatingHistory = ratingResult.status === 'fulfilled' ? ratingResult.value : [];

      if (!user) {
        throw userResult.status === 'rejected' ? userResult.reason : new Error('The user profile could not be loaded.');
      }

      setCurrentUser(user);
      setRatingHistory(userRatingHistory);
      setProfileDataStale(cfApi.hasStaleProfileData(handle));
      setSubmissions([]);
      setSubmissionsAvailable(false);
      setStats(null);
      setIsLoading(false);

      void submissionsRequest.then(([submissionsResult]) => {
        if (loadGenerationRef.current !== generation) return;
        const userSubmissions = submissionsResult.status === 'fulfilled' ? submissionsResult.value : [];
        const submissionsSuccess = submissionsResult.status === 'fulfilled';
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
          if (submissionsResult.status === 'rejected') {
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

        setSubmissions(userSubmissions);
        setSubmissionsAvailable(submissionsSuccess);
        setProfileDataStale(cfApi.hasStaleProfileData(handle));
        setStats(calculateProblemStats(userSubmissions));
        setNextSubmissionOffset(
          userSubmissions.length === SUBMISSION_FETCH_LIMIT ? userSubmissions.length + 1 : null
        );
        setIsSubmissionHistoryLoading(false);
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
      setSubmissionsAvailable(false);
      setStats(null);
      return false;
    }
  }, []);

  const handleLoadOlderSubmissions = async () => {
    if (!currentUser || isLoading || nextSubmissionOffset === null || olderRequestRef.current !== null) return;
    const generation = loadGenerationRef.current;
    olderRequestRef.current = generation;
    setIsLoadingOlder(true);
    setOlderHistoryError(null);
    try {
      const page = await cfApi.getUserSubmissions(currentUser.handle, OLDER_SUBMISSION_PAGE_SIZE, nextSubmissionOffset);
      if (loadGenerationRef.current !== generation) return;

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
      if (loadGenerationRef.current === generation) {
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
    try {
      const updated = await cfApi.getUserSubmissions(currentUser.handle, SUBMISSION_FETCH_LIMIT, 1, true);
      setSubmissions(updated);
      setSubmissionsAvailable(true);
      setStats(calculateProblemStats(updated));
      setNextSubmissionOffset(updated.length === SUBMISSION_FETCH_LIMIT ? updated.length + 1 : null);
      setOlderHistoryError(null);
      setProfileDataStale(cfApi.hasStaleProfileData(currentUser.handle));
    } catch (error) {
      const apiError = toApiError(error);
      setNotice({ tone: 'warning', message: 'The submission was sent, but the latest submissions could not be refreshed: ' + apiError.message });
    }
  }, [currentUser]);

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

  const handleSearch = useCallback(async (handle: string) => {
    setFriendProfileContext(null);
    const loaded = await loadUserData(handle, 'overview');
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

  const handleLogout = useCallback(() => {
    loadGenerationRef.current += 1;
    pendingRef.current = null;
    setIsLoading(false);
    void (async () => {
      try {
        await signOutAccount();
      } catch (error) {
        console.warn('Sign-out request failed', error);
      }
      loadGenerationRef.current += 1;
      pendingRef.current = null;
      setIsLoading(false);
      setFriendProfileContext(null);
      setIsSubmissionHistoryLoading(false);
      setNextSubmissionOffset(null);
      olderRequestRef.current = null;
      setIsLoadingOlder(false);
      setOlderHistoryError(null);
      setProfileDataStale(false);
      setCurrentUser(null);
      setSubmissions([]);
      setRatingHistory([]);
      setSubmissionsAvailable(false);
      setStats(null);
      localStorage.removeItem('cf-last-handle');
      localStorage.removeItem('cf-recent-searches');
      useCacheStore.getState().clear();
      cfApi.clearCache();
      navigate('search', true);
    })();
  }, [navigate, signOutAccount]);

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
    if (activePage === 'solve' && parseSolveTarget(window.location.pathname)) return;
    const path = pageToPath(activePage);
    if (window.location.pathname !== path) {
      window.history.replaceState({ page: activePage }, '', path);
    }
  }, [activePage, currentPage, currentUser, initialHandleRestoreComplete]);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPage(pathToPage(window.location.pathname));
      setSolveTarget(parseSolveTarget(window.location.pathname));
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
    const handleSolveEvent = (event: Event) => {
      if (!(event instanceof CustomEvent) || !event.detail || typeof event.detail !== 'object') return;
      const detail = event.detail as Partial<SolveTarget>;
      if (!Number.isSafeInteger(detail.contestId) || (detail.contestId ?? 0) <= 0 || typeof detail.index !== 'string' || !/^[A-Z][0-9]{0,2}$/.test(detail.index)) return;
      navigateToSolve({ contestId: detail.contestId as number, index: detail.index });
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

  // Load contests once at startup
  useEffect(() => {
    cfApi.getContests()
      .then(setContests)
      .catch(() => {});
  }, []);

  // Handle logout event from keyboard shortcuts
  useEffect(() => {
    const handleLogoutEvent = () => handleLogout();
    window.addEventListener('cf-tracker:logout', handleLogoutEvent);
    return () => window.removeEventListener('cf-tracker:logout', handleLogoutEvent);
  }, [handleLogout]);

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

    switch (activePage) {
      case 'overview':
        if (!currentUser) return searchPage;
        return (
          <Overview user={isProfileLoading ? null : currentUser} stats={isDataLoading ? null : stats}
            ratingHistory={isProfileLoading ? [] : ratingHistory} onViewProblems={() => navigate('problems')}
            onViewContests={() => navigate('contests')} />
        );
      case 'solving':
        if (!currentUser) return searchPage;
        if (isDataLoading || stats === null) return familyLoadingState;
        return <Solving stats={stats} submissions={submissions} />;
      case 'consistency':
        if (!currentUser) return searchPage;
        if (isDataLoading || stats === null) return familyLoadingState;
        return <Consistency stats={stats} submissions={submissions} ratingHistory={ratingHistory} />;
      case 'practice':
        if (!currentUser) return searchPage;
        return (
          <Suspense fallback={<div role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Opening Practice…</div>}>
            <Practice
              key={currentUser.handle}
              accountId={accountId}
              handle={currentUser.handle}
              rating={currentUser.rating}
              submissions={submissionsAvailable ? submissions : null}
              canLoadOlder={nextSubmissionOffset !== null}
            />
          </Suspense>
        );
      case 'problems':
        if (!currentUser) return searchPage;
        return <Problems submissions={isDataLoading ? null : submissions} stats={isDataLoading ? null : stats} />;
      case 'solve':
        if (!currentUser) return searchPage;
        if (!solveTarget) return <p className="rounded-2xl border border-[rgb(var(--card-border))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Choose a problem from Practice or Problems to open the solver.</p>;
        return (
          <Suspense fallback={<div role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Opening the problem editor…</div>}>
            <Solve
              key={solveTarget.contestId + '-' + solveTarget.index}
              target={solveTarget}
              handle={currentUser.handle}
              onBack={() => navigate('practice')}
              onRefreshSubmissions={handlePostSubmitRefresh}
            />
          </Suspense>
        );
      case 'contests':
        if (!currentUser) return searchPage;
        return <Contests ratingHistory={isProfileLoading ? null : ratingHistory} contests={isProfileLoading ? null : contests} />;
      case 'heatmap':
        if (!currentUser) return searchPage;
        return <HeatmapPage submissions={isDataLoading ? null : submissions} />;
      case 'friends':
        if (!currentUser) return searchPage;
        return <Friends ownerHandle={friendProfileContext?.ownerHandle ?? currentUser.handle} onOpenProfile={handleOpenFriendProfile} />;
      case 'settings':
        return <Settings user={currentUser} onLogout={handleLogout} onClearCache={handleClearCache} />;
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

        {notice && <AppNotice tone={notice.tone} message={notice.message} onRetry={handleRetry} />}

        <main className={activePage === 'search' ? 'workspace-content' : 'workspace-content workspace-content--inside'}>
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
          <ErrorBoundary
            onError={(error, errorInfo) => {
              console.error('App ErrorBoundary caught:', error, errorInfo);
            }}
          >
            {currentUser && !isLoading && SUBMISSION_PAGES.has(activePage) && (
              <SubmissionCoverage
                submissions={submissionsAvailable ? submissions : null}
                loading={isSubmissionHistoryLoading}
                onLoadOlder={nextSubmissionOffset === null ? undefined : () => void handleLoadOlderSubmissions()}
                loadingOlder={isLoadingOlder}
                olderError={olderHistoryError}
                stale={profileDataStale}
              />
            )}
            <div key={activePage === 'solve' ? `solve-${solveTarget?.contestId}-${solveTarget?.index}` : activePage} className="motion-page">
              {renderPage()}
            </div>
            {activePage === 'overview' && currentUser && !isLoading && !isSubmissionHistoryLoading && (
              <ContestPractice
                key={currentUser.handle}
                accountId={accountId}
                handle={currentUser.handle}
                historyIncomplete={nextSubmissionOffset !== null || !submissionsAvailable}
                onRefresh={() => void loadUserData(currentUser.handle)}
                currentStreak={submissionsAvailable ? stats?.streakData.currentStreak : undefined}
                ratingHistory={ratingHistory}
                contests={contests}
                submissions={submissionsAvailable ? submissions : null}
              />
            )}
          </ErrorBoundary>
        </main>

        {!currentUser && activePage === 'search' && (
          <footer className="border-t border-[rgb(var(--card-border))]/50 py-8 px-4 relative">
            <div className="relative mx-auto max-w-7xl text-center text-[rgb(var(--muted-foreground))]">
              <p className="text-sm">
                Data provided by <a href="https://codeforces.com/api" target="_blank" rel="noopener noreferrer" className="text-[rgb(var(--primary))] hover:underline">Codeforces API</a>
              </p>
              <p className="text-xs mt-4 text-[rgb(var(--muted-foreground))]/50">
                Press <kbd className="px-2 py-1 bg-[rgb(var(--secondary))] rounded text-[rgb(var(--foreground))] font-mono">Ctrl/⌘ + K</kbd> to focus search
              </p>
            </div>
          </footer>
        )}
      </div>

      {/* Global keyboard shortcuts */}
      <GlobalShortcuts />
      <CommandPalette />
      {/* Keyboard shortcuts help modal */}
      <KeyboardShortcutsHelp />
      <AuthDialog />
    </div>
  );
}

export default function App() {
  if (window.location.pathname.replace(/\/+$/, '') === '/reset-password') return <ResetPassword />;
  return (
    <QueryClientProvider client={queryClient}>
      <KeyboardShortcutsProvider>
        <AppContent />
      </KeyboardShortcutsProvider>
    </QueryClientProvider>
  );
}
