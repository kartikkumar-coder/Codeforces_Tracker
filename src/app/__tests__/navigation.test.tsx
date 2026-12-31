import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '@/app/App';
import { KeyboardShortcutsProvider, useShortcut } from '@/shared/hooks/useKeyboardShortcuts';
import { cfApi } from '@/shared/api/api';
import { pageToPath, pathToPage } from '@/app/navigation';
import type { CFSubmission, CFRatingChange, CFUser } from '@/shared/types';

vi.mock('@/shared/api/api', () => ({
  cfApi: {
    clearCache: vi.fn(),
    clearProfileFreshness: vi.fn(),
    clearOlderSubmissionFreshness: vi.fn(),
    hasStaleProfileData: vi.fn(() => false),
    isStaleProfileResource: vi.fn(() => false),
    getStaleProfileExpiredAt: vi.fn(() => null),
    getContestCatalog: vi.fn(),
    getHealth: vi.fn(),
    getUserInfo: vi.fn(),
    getUserRatingHistory: vi.fn(),
    getUserSubmissions: vi.fn(),
  },
}));

vi.mock('@/app/components/SciFiHeader', () => ({
  SciFiHeader: () => null,
}));

vi.mock('@/features/appearance/components/Atmosphere', () => ({
  Atmosphere: () => null,
}));

vi.mock('@/features/analytics/Overview', () => ({
  Overview: ({
    user,
    ratingHistory,
    ratingStatus,
    onRetryRatingHistory,
  }: {
    user: CFUser | null;
    ratingHistory: CFRatingChange[];
    ratingStatus?: 'loading' | 'ready' | 'error';
    onRetryRatingHistory?: () => void;
  }) => (
    <div
      data-testid="overview-page"
      data-handle={user?.handle ?? ''}
      data-user-rating={user?.rating ?? ''}
      data-rating-handle={ratingHistory[0]?.handle ?? ''}
      data-rating-status={ratingStatus ?? ''}
    >
      {ratingStatus === 'error' && <button type="button" onClick={onRetryRatingHistory}>Retry rating history</button>}
    </div>
  ),
}));

vi.mock('@/features/analytics/Solving', () => ({
  Solving: ({ submissions }: { submissions: readonly CFSubmission[] }) => (
    <div data-testid="solving-page" data-submission-handle={submissions[0]?.author.members[0]?.handle ?? ''} data-submission-id={submissions[0]?.id ?? ''}>
      Solving family page
    </div>
  ),
}));

vi.mock('@/features/analytics/Consistency', () => ({
  Consistency: ({ ratingHistory }: { ratingHistory: readonly CFRatingChange[] }) => (
    <div data-testid="consistency-page" data-rating-handle={ratingHistory[0]?.handle ?? ''}>
      Consistency family page
    </div>
  ),
}));

vi.mock('@/features/problems/Problems', () => ({
  Problems: ({ submissions }: { submissions: CFSubmission[] | null }) => (
    <div
      data-testid="problems-page"
      data-submission-handle={submissions?.[0]?.author.members[0]?.handle ?? ''}
    />
  ),
}));

vi.mock('@/features/solve/Solve', () => ({
  Solve: ({ target, onRefreshSubmissions, onBack }: { target: { contestId: number; index: string; topicId?: string; returnTo?: string }; onRefreshSubmissions?: () => void; onBack?: () => void }) => (
    <div data-testid="solve-page" data-problem={`${target.contestId}${target.index}`} data-return={target.returnTo}>
      <button type="button" onClick={onRefreshSubmissions}>Refresh submissions</button>
      <button type="button" onClick={() => onBack?.()}>{target.returnTo === 'problems' ? 'Back to Problems' : 'Back to Practice'}</button>
    </div>
  ),
}));

vi.mock('@/features/practice/Practice', () => ({
  Practice: ({ handle, selectedTarget, onTargetChange, onRefreshHistory }: {
    handle: string; selectedTarget: number | null; onTargetChange: (target: number) => void; onRefreshHistory?: () => Promise<boolean>;
  }) => (
    <div data-testid="practice-page" data-handle={handle} data-target={selectedTarget ?? ''}>
      <button type="button" onClick={() => onTargetChange(1800)}>Choose 1800</button>
      {onRefreshHistory && <button type="button" onClick={() => void onRefreshHistory()}>Refresh contest history</button>}
    </div>
  ),
}));

vi.mock('@/features/contests/Contests', () => ({
  Contests: () => <div data-testid="contests-page" />,
}));

vi.mock('@/features/analytics/Heatmap', () => ({
  HeatmapPage: () => <div data-testid="heatmap-page" />,
}));

vi.mock('@/features/account/Friends', () => ({
  Friends: ({
    ownerHandle,
    onOpenProfile,
  }: {
    ownerHandle: string;
    onOpenProfile?: (ownerHandle: string, friendHandle: string) => void | Promise<void>;
  }) => (
    <div data-testid="friends-page" data-owner-handle={ownerHandle}>
      <button type="button" onClick={() => void onOpenProfile?.(ownerHandle, 'petr')}>
        Open tracker profile for petr
      </button>
    </div>
  ),
}));

vi.mock('@/features/settings/Settings', () => ({
  Settings: () => <div data-testid="settings-page" />,
}));

vi.mock('@/features/search/Search', () => ({
  SearchPage: ({ onUserFound }: { onUserFound: (handle: string) => void | Promise<void> }) => (
    <div data-testid="search-page">
      <button type="button" onClick={() => void onUserFound('independent-user')}>
        Search independent-user
      </button>
    </div>
  ),
}));

const TEST_USER: CFUser = {
  handle: 'tourist',
  contribution: 0,
  rank: 'specialist',
  rating: 1500,
  maxRank: 'specialist',
  maxRating: 1500,
  lastOnlineTimeSeconds: 0,
  registrationTimeSeconds: 0,
  friendOfCount: 0,
  avatar: '',
};

const FRIEND_HANDLE = 'petr';
const INDEPENDENT_HANDLE = 'independent-user';

function makeUser(handle: string): CFUser {
  return { ...TEST_USER, handle };
}

function makeSubmission(handle: string): CFSubmission {
  return {
    id: 1,
    contestId: 2,
    creationTimeSeconds: 3,
    relativeTimeSeconds: 4,
    problem: { index: 'A', name: 'Sample problem', type: 'PROGRAMMING', tags: [] },
    author: { contestId: 2, members: [{ handle }] },
    programmingLanguage: 'C++20',
    verdict: 'OK',
    testset: 'TESTS',
    passedTestCount: 1,
    timeConsumedMillis: 10,
    memoryConsumedBytes: 1024,
  };
}

function makeRatingChange(handle: string): CFRatingChange {
  return {
    contestId: 2,
    contestName: 'Sample round',
    handle,
    rank: 1,
    ratingUpdateTimeSeconds: 5,
    oldRating: 1400,
    newRating: 1500,
  };
}

const pushStateSpy = vi.spyOn(window.history, 'pushState');

function setNavigatorPlatform(platform: string) {
  Object.defineProperty(window.navigator, 'platform', {
    configurable: true,
    value: platform,
  });
}

function restoreSavedHandle() {
  vi.mocked(localStorage.getItem).mockImplementation(key => key === 'cf-last-handle' ? 'tourist' : null);
}

function renderApp() {
  return render(<App />);
}

describe('saved profile restoration', () => {
  it('keeps the requested workspace open while the saved profile is pending', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    let finish!: (user: CFUser) => void;
    vi.mocked(cfApi.getUserInfo).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    renderApp();
    expect(screen.queryByTestId('search-page')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading statistics');
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(window.location.pathname).toBe('/overview');
    await act(async () => finish(TEST_USER));
    expect(await screen.findByTestId('overview-page')).toHaveAttribute('data-handle', 'tourist');
  });

  it('returns to search after a saved profile fails to load', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    vi.mocked(cfApi.getUserInfo).mockRejectedValueOnce(new Error('Profile unavailable'));
    renderApp();
    expect(await screen.findByTestId('search-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });
});

function ShortcutProbe({ shortcut, action }: { shortcut: string; action: () => void }) {
  useShortcut({
    key: shortcut,
    description: 'Test shortcut',
    action,
  });
  return null;
}

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  pushStateSpy.mockClear();
  setNavigatorPlatform('Win32');
  vi.mocked(localStorage.getItem).mockReturnValue(null);
  vi.mocked(cfApi.clearCache).mockImplementation(() => undefined);
  vi.mocked(cfApi.hasStaleProfileData).mockReturnValue(false);
  vi.mocked(cfApi.isStaleProfileResource).mockReturnValue(false);
  vi.mocked(cfApi.getStaleProfileExpiredAt).mockReturnValue(null);
  vi.mocked(cfApi.getContestCatalog).mockResolvedValue({ contests: [], stale: false });
  vi.mocked(cfApi.getHealth).mockResolvedValue({ status: 'healthy', version: '1.0.0', timestamp: 0, uptime_seconds: 0 });
  vi.mocked(cfApi.getUserInfo).mockResolvedValue(TEST_USER);
  vi.mocked(cfApi.getUserRatingHistory).mockResolvedValue([]);
  vi.mocked(cfApi.getUserSubmissions).mockResolvedValue([]);
});

describe('history routing', () => {
  it('keeps an unknown URL visible and provides a route back to search', async () => {
    window.history.replaceState({}, '', '/solve/invalid?source=bookmark');
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible();
    expect(window.location.pathname + window.location.search).toBe('/solve/invalid?source=bookmark');
    fireEvent.click(screen.getByRole('link', { name: 'Return to search' }));
    expect(await screen.findByTestId('search-page')).toBeVisible();
    expect(window.location.pathname).toBe('/');
    act(() => {
      window.history.replaceState({}, '', '/missing');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible();
    expect(window.location.pathname).toBe('/missing');
  });

  it('opens public pricing without a profile and returns to the home search', async () => {
    window.history.replaceState({}, '', '/pricing');
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Simple pricing' })).toBeVisible();
    expect(window.location.pathname).toBe('/pricing');
    fireEvent.click(screen.getByRole('link', { name: 'Back to home' }));
    expect(await screen.findByTestId('search-page')).toBeVisible();
    expect(window.location.pathname).toBe('/');
    expect(cfApi.getUserInfo).not.toHaveBeenCalled();
  });

  it('opens privacy directly and restores home navigation without a profile', async () => {
    window.history.replaceState({}, '', '/privacy');
    renderApp();
    const title = await screen.findByRole('heading', { name: 'Data and privacy' });
    expect(title).toHaveFocus();
    expect(document.title).toBe('Data and privacy | CF Tracker');
    fireEvent.click(screen.getByRole('link', { name: 'Back to home' }));
    expect(await screen.findByTestId('search-page')).toBeVisible();
    expect(window.location.pathname).toBe('/');
    expect(cfApi.getUserInfo).not.toHaveBeenCalled();
  });

  it('opens public support directly and returns home without a profile', async () => {
    window.history.replaceState({}, '', '/support');
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Help and support' })).toBeVisible();
    expect(document.title).toBe('Help and support | CF Tracker');
    fireEvent.click(screen.getByRole('link', { name: 'Back to home' }));
    expect(await screen.findByTestId('search-page')).toBeVisible();
    expect(window.location.pathname).toBe('/');
    expect(cfApi.getUserInfo).not.toHaveBeenCalled();
  });

  it('opens Practice and the local solver without a tracked profile', async () => {
    window.history.replaceState({}, '', '/practice');
    renderApp();
    expect(await screen.findByTestId('practice-page')).toHaveAttribute('data-handle', '');
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:solve', { detail: { contestId: 1801, index: 'A' } })));
    expect(await screen.findByTestId('solve-page')).toHaveAttribute('data-problem', '1801A');
    expect(window.location.pathname).toBe('/solve/1801/A');
    expect(cfApi.getUserInfo).not.toHaveBeenCalled();
  });

  it('returns a topic-linked solver to the same Practice problem section', async () => {
    window.history.replaceState({}, '', '/practice');
    renderApp();
    expect(await screen.findByTestId('practice-page')).toBeInTheDocument();
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:solve', {
      detail: { contestId: 1801, index: 'A', topicId: 'binary-search' },
    })));
    expect(await screen.findByTestId('solve-page')).toBeInTheDocument();
    expect(window.location.search).toBe('?topic=binary-search');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Practice' }));
    expect(await screen.findByTestId('practice-page')).toBeInTheDocument();
    expect(window.location.pathname + window.location.search + window.location.hash)
      .toBe('/practice?topic=binary-search#practice-topic-problems');
  });

  it('returns to the exact linked level after solving', async () => {
    window.history.replaceState({}, '', '/solve/1801/A?topic=binary-search&level=foundation');
    renderApp();
    expect(await screen.findByTestId('solve-page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Practice' }));
    expect(await screen.findByTestId('practice-page')).toBeInTheDocument();
    expect(window.location.pathname + window.location.search + window.location.hash)
      .toBe('/practice?topic=binary-search&level=foundation#practice-topic-problems');
  });

  it('returns to the Problems explorer with its history snapshot after a solver reload', async () => {
    window.history.replaceState({ page: 'problems' }, '', '/problems');
    restoreSavedHandle();
    const app = renderApp();
    expect(await screen.findByTestId('problems-page')).toBeInTheDocument();
    const snapshot = { searchQuery: 'graph', selectedStatus: 'solved', preferredView: 'cards' };
    window.history.replaceState({ page: 'problems', problemExplorer: snapshot }, '', '/problems');
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:solve', {
      detail: { contestId: 1801, index: 'A', returnTo: 'problems' },
    })));
    expect(await screen.findByTestId('solve-page')).toHaveAttribute('data-return', 'problems');
    expect(window.location.search).toBe('?from=problems');
    expect(window.history.state.problemExplorer).toEqual(snapshot);
    app.unmount();
    renderApp();
    expect(await screen.findByTestId('solve-page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Problems' }));
    expect(await screen.findByTestId('problems-page')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/problems');
    expect(window.history.state.problemExplorer).toEqual({ ...snapshot, selectedProblemId: '1801-A' });
  });

  it('returns a direct Problems solver link without a saved explorer snapshot', async () => {
    window.history.replaceState({}, '', '/solve/1801/A?from=problems');
    restoreSavedHandle();
    renderApp();
    expect(await screen.findByTestId('solve-page')).toHaveAttribute('data-return', 'problems');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Problems' }));
    expect(await screen.findByTestId('problems-page')).toBeInTheDocument();
    expect(window.history.state.problemExplorer.selectedProblemId).toBe('1801-A');
  });

  it('restores the selected lesson after a different plan problem and a solver reload', async () => {
    window.history.replaceState({ page: 'practice' }, '', '/practice?topic=prefix-sums&level=foundation');
    const app = renderApp();
    expect(await screen.findByTestId('practice-page')).toBeInTheDocument();
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:solve', {
      detail: { contestId: 1801, index: 'A', topicId: 'binary-search', level: 'advanced', returnTo: 'plan' },
    })));
    expect(await screen.findByTestId('solve-page')).toBeInTheDocument();
    expect(window.location.search).toBe('?topic=binary-search&from=plan&level=advanced');
    expect(window.history.state.practiceSelection).toEqual({ topicId: 'prefix-sums', level: 'foundation' });
    app.unmount();
    renderApp();
    expect(await screen.findByTestId('solve-page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Practice' }));
    expect(await screen.findByTestId('practice-page')).toBeInTheDocument();
    expect(window.location.pathname + window.location.search + window.location.hash)
      .toBe('/practice?topic=prefix-sums&level=foundation#daily-training-title');
  });

  it('returns a planned problem to the training checklist', async () => {
    window.history.replaceState({}, '', '/solve/1801/A?topic=binary-search&from=plan');
    restoreSavedHandle();
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    renderApp();
    expect(await screen.findByTestId('solve-page')).toHaveAttribute('data-return', 'plan');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Practice' }));
    expect(await screen.findByTestId('practice-page')).toBeInTheDocument();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/practice#daily-training-title');
  });

  it('keeps newer histories when both older profile histories resolve after a switch', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    let finishOldRating!: (history: CFRatingChange[]) => void;
    let finishOldSubmissions!: (submissions: CFSubmission[]) => void;
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.getUserRatingHistory).mockImplementation(handle => handle === 'tourist'
      ? new Promise(resolve => { finishOldRating = resolve; })
      : Promise.resolve([makeRatingChange(handle)]));
    vi.mocked(cfApi.getUserSubmissions).mockImplementation(handle => handle === 'tourist'
      ? new Promise(resolve => { finishOldSubmissions = resolve; })
      : Promise.resolve([makeSubmission(handle)]));

    renderApp();
    expect(await screen.findByTestId('overview-page')).toHaveAttribute('data-handle', 'tourist');
    await waitFor(() => {
      expect(finishOldRating).toBeTypeOf('function');
      expect(finishOldSubmissions).toBeTypeOf('function');
    });
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'search' })));
    fireEvent.click(await screen.findByRole('button', { name: 'Search independent-user' }));
    await waitFor(() => expect(screen.getByTestId('overview-page')).toHaveAttribute('data-handle', INDEPENDENT_HANDLE));
    await waitFor(() => expect(screen.getByTestId('overview-page')).toHaveAttribute('data-rating-handle', INDEPENDENT_HANDLE));

    await act(async () => {
      finishOldRating([makeRatingChange('tourist')]);
      finishOldSubmissions([makeSubmission('tourist')]);
    });
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'solving' })));

    expect(await screen.findByTestId('solving-page')).toHaveAttribute('data-submission-handle', INDEPENDENT_HANDLE);
  });

  it('keeps the new profile when a stale-data retry resolves after a switch', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.hasStaleProfileData).mockImplementation(handle => handle === 'tourist');
    vi.mocked(cfApi.getStaleProfileExpiredAt).mockReturnValue(1700000000250);
    renderApp();
    expect(await screen.findByTestId('overview-page')).toHaveAttribute('data-handle', 'tourist');
    const retry = await screen.findByRole('button', { name: 'Retry fresh profile data' });
    await waitFor(() => expect(retry).toBeEnabled());
    expect(document.querySelector('time[datetime="2023-11-14T22:13:20.250Z"]')).toBeInTheDocument();
    let finishRetry!: (user: CFUser) => void;
    let retrySignal: AbortSignal | undefined;
    vi.mocked(cfApi.getUserInfo).mockImplementation((handle, signal) => handle === 'tourist'
      ? new Promise(resolve => { finishRetry = resolve; retrySignal = signal; }) : Promise.resolve(makeUser(handle)));
    fireEvent.click(retry);
    await waitFor(() => expect(finishRetry).toBeTypeOf('function'));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'search' })));
    fireEvent.click(await screen.findByRole('button', { name: 'Search independent-user' }));
    await waitFor(() => expect(screen.getByTestId('overview-page')).toHaveAttribute('data-handle', INDEPENDENT_HANDLE));
    expect(retrySignal?.aborted).toBe(true);
    await act(async () => finishRetry(makeUser('tourist')));
    expect(screen.getByTestId('overview-page')).toHaveAttribute('data-handle', INDEPENDENT_HANDLE);
    vi.mocked(cfApi.hasStaleProfileData).mockReturnValue(false);
  });

  it('keeps the selected Practice target and existing data when a stale retry fails', async () => {
    window.history.replaceState({}, '', '/practice');
    restoreSavedHandle();
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.hasStaleProfileData).mockReturnValue(true);
    renderApp();
    const retry = await screen.findByRole('button', { name: 'Retry fresh profile data' });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Choose 1800' }));
    expect(screen.getByTestId('practice-page')).toHaveAttribute('data-target', '1800');
    vi.mocked(cfApi.getUserInfo).mockRejectedValue(new Error('offline'));
    vi.mocked(cfApi.getUserRatingHistory).mockRejectedValue(new Error('offline'));
    vi.mocked(cfApi.getUserSubmissions).mockRejectedValue(new Error('offline'));
    fireEvent.click(retry);
    expect(await screen.findByText(/Your available data is still shown/)).toBeInTheDocument();
    expect(screen.getByTestId('practice-page')).toHaveAttribute('data-target', '1800');
  });

  it('does not replace a displayed profile with a stale fallback during retry', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    vi.mocked(cfApi.hasStaleProfileData).mockReturnValue(true);
    vi.mocked(cfApi.isStaleProfileResource).mockReturnValue(true);
    renderApp();
    const page = await screen.findByTestId('overview-page');
    const retry = await screen.findByRole('button', { name: 'Retry fresh profile data' });
    await waitFor(() => expect(retry).toBeEnabled());
    vi.mocked(cfApi.getUserInfo).mockResolvedValue({ ...TEST_USER, rating: 1000 });
    fireEvent.click(retry);
    expect(await screen.findByText(/Your available data is still shown/)).toBeInTheDocument();
    expect(page).toHaveAttribute('data-user-rating', String(TEST_USER.rating));
    vi.mocked(cfApi.isStaleProfileResource).mockReturnValue(false);
  });

  it('preserves the selected Practice target across navigation and scopes it to the profile', async () => {
    window.history.replaceState({}, '', '/practice');
    restoreSavedHandle();
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    renderApp();

    expect(await screen.findByTestId('practice-page')).toHaveAttribute('data-target', '');
    fireEvent.click(screen.getByRole('button', { name: 'Choose 1800' }));
    expect(screen.getByTestId('practice-page')).toHaveAttribute('data-target', '1800');
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'overview' })));
    await screen.findByTestId('overview-page');
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'practice' })));
    expect(await screen.findByTestId('practice-page')).toHaveAttribute('data-target', '1800');

    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'search' })));
    fireEvent.click(await screen.findByRole('button', { name: 'Search independent-user' }));
    await waitFor(() => expect(screen.getByTestId('overview-page')).toHaveAttribute('data-handle', INDEPENDENT_HANDLE));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'practice' })));
    const practice = await screen.findByTestId('practice-page');
    expect(practice).toHaveAttribute('data-handle', INDEPENDENT_HANDLE);
    expect(practice).toHaveAttribute('data-target', '');
  });

  it('requests fresh contest history and ignores the response after a profile switch', async () => {
    window.history.replaceState({}, '', '/practice');
    restoreSavedHandle();
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    let finishRefresh!: (submissions: CFSubmission[]) => void;
    vi.mocked(cfApi.getUserSubmissions).mockImplementation((handle, _count, _from, fresh) => fresh
      ? new Promise(resolve => { finishRefresh = resolve; }) : Promise.resolve([makeSubmission(handle)]));
    renderApp();
    await waitFor(() => expect(screen.getByTestId('practice-page')).toHaveAttribute('data-handle', 'tourist'));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh contest history' }));
    expect(cfApi.getUserSubmissions).toHaveBeenLastCalledWith('tourist', 10000, 1, true);
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'search' })));
    fireEvent.click(await screen.findByRole('button', { name: 'Search independent-user' }));
    await waitFor(() => expect(screen.getByTestId('overview-page')).toHaveAttribute('data-handle', INDEPENDENT_HANDLE));
    await act(async () => finishRefresh([makeSubmission('tourist')]));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'solving' })));
    expect(await screen.findByTestId('solving-page')).toHaveAttribute('data-submission-handle', INDEPENDENT_HANDLE);
  });

  it('retries rating history without refetching or dropping the visible profile', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    let finishRetry!: (history: CFRatingChange[]) => void;
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.getUserRatingHistory)
      .mockRejectedValueOnce(new Error('Rating history unavailable'))
      .mockImplementationOnce(() => new Promise(resolve => { finishRetry = resolve; }));

    renderApp();
    const overview = await screen.findByTestId('overview-page');
    expect(await screen.findByRole('button', { name: 'Retry rating history' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry rating history' }));
    await waitFor(() => expect(finishRetry).toBeTypeOf('function'));
    expect(cfApi.getUserInfo).toHaveBeenCalledTimes(1);
    expect(overview).toHaveAttribute('data-handle', 'tourist');

    await act(async () => finishRetry([makeRatingChange('tourist')]));
    await waitFor(() => expect(overview).toHaveAttribute('data-rating-status', 'ready'));
    expect(overview).toHaveAttribute('data-rating-handle', 'tourist');
    expect(cfApi.getUserInfo).toHaveBeenCalledTimes(1);
  });

  it('retries failed submission history without refetching the visible profile', async () => {
    window.history.replaceState({}, '', '/solving');
    restoreSavedHandle();
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.getUserSubmissions)
      .mockRejectedValueOnce(new Error('Submission history unavailable'))
      .mockResolvedValueOnce([makeSubmission('tourist')]);

    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry loading history' }));
    const solving = await screen.findByTestId('solving-page');

    expect(solving).toHaveAttribute('data-submission-handle', 'tourist');
    expect(cfApi.getUserInfo).toHaveBeenCalledTimes(1);
    expect(cfApi.getUserSubmissions).toHaveBeenCalledTimes(2);
  });

  it('ignores a delayed post-submit refresh from a profile that was replaced', async () => {
    window.history.replaceState({}, '', '/solve/1801/A');
    restoreSavedHandle();
    let finishRefresh!: (submissions: CFSubmission[]) => void;
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.getUserSubmissions).mockImplementation((handle, _count, _from, fresh) => fresh
      ? new Promise(resolve => { finishRefresh = resolve; })
      : Promise.resolve([makeSubmission(handle)]));

    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Refresh submissions' }));
    await waitFor(() => expect(finishRefresh).toBeTypeOf('function'));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'search' })));
    fireEvent.click(await screen.findByRole('button', { name: 'Search independent-user' }));
    await waitFor(() => expect(screen.getByTestId('overview-page')).toHaveAttribute('data-handle', INDEPENDENT_HANDLE));

    await act(async () => finishRefresh([makeSubmission('tourist')]));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'solving' })));

    expect(await screen.findByTestId('solving-page')).toHaveAttribute('data-submission-handle', INDEPENDENT_HANDLE);
  });

  it('keeps the newest submission refresh when responses for the same profile arrive out of order', async () => {
    window.history.replaceState({}, '', '/solve/1801/A');
    restoreSavedHandle();
    const refreshes: Array<(data: CFSubmission[]) => void> = [];
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.getUserSubmissions).mockImplementation((handle, _count, _from, fresh) => fresh
      ? new Promise(resolve => { refreshes.push(resolve); })
      : Promise.resolve([makeSubmission(handle)]));

    renderApp();
    const refresh = await screen.findByRole('button', { name: 'Refresh submissions' });
    fireEvent.click(refresh);
    fireEvent.click(refresh);
    await waitFor(() => expect(refreshes).toHaveLength(2));
    await act(async () => refreshes[1]([{ ...makeSubmission('tourist'), id: 3 }]));
    await act(async () => refreshes[0]([{ ...makeSubmission('tourist'), id: 2 }]));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'solving' })));
    expect(await screen.findByTestId('solving-page')).toHaveAttribute('data-submission-id', '3');
  });

  it('does not let an initial delayed history overwrite a newer post-submit refresh', async () => {
    window.history.replaceState({}, '', '/solve/1801/A');
    restoreSavedHandle();
    let finishInitial!: (data: CFSubmission[]) => void;
    vi.mocked(cfApi.getUserInfo).mockImplementation(async handle => makeUser(handle));
    vi.mocked(cfApi.getUserSubmissions).mockImplementation((handle, _count, _from, fresh) => fresh
      ? Promise.resolve([{ ...makeSubmission(handle), id: 3 }])
      : new Promise(resolve => { finishInitial = resolve; }));

    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Refresh submissions' }));
    await act(async () => finishInitial([makeSubmission('tourist')]));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'solving' })));
    expect(await screen.findByTestId('solving-page')).toHaveAttribute('data-submission-id', '3');
  });

  it.each(['resolves', 'rejects'] as const)(
    'keeps the newer profile when the old lookup %s late',
    async (result) => {
      restoreSavedHandle();
      let finishOldLookup!: () => void;
      vi.mocked(cfApi.getUserInfo).mockImplementation(handle => {
        if (handle !== 'tourist') return Promise.resolve(makeUser(handle));
        return new Promise((resolve, reject) => {
          finishOldLookup = result === 'resolves'
            ? () => resolve(makeUser(handle))
            : () => reject(new Error('Late lookup error'));
        });
      });
      vi.mocked(cfApi.getUserRatingHistory).mockImplementation(async handle => [makeRatingChange(handle)]);

      renderApp();
      await waitFor(() => expect(finishOldLookup).toBeTypeOf('function'));
      fireEvent.click(screen.getByRole('button', { name: 'Search independent-user' }));

      const overview = await screen.findByTestId('overview-page');
      expect(overview).toHaveAttribute('data-handle', INDEPENDENT_HANDLE);

      await act(async () => finishOldLookup());

      expect(overview).toHaveAttribute('data-handle', INDEPENDENT_HANDLE);
      expect(overview).toHaveAttribute('data-rating-handle', INDEPENDENT_HANDLE);
      expect(screen.queryByText('Late lookup error')).not.toBeInTheDocument();
    }
  );

  it('renders the Heatmap page for a /heatmap deep link', async () => {
    window.history.replaceState({}, '', '/heatmap');
    restoreSavedHandle();

    renderApp();

    expect(await screen.findByTestId('heatmap-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/heatmap'));
  });

  it('renders the Friends page for a /friends deep link', async () => {
    window.history.replaceState({}, '', '/friends');
    restoreSavedHandle();

    renderApp();

    const friendsPage = await screen.findByTestId('friends-page');
    expect(friendsPage).toHaveAttribute('data-owner-handle', 'tourist');
    await waitFor(() => expect(window.location.pathname).toBe('/friends'));
  });

  it('keeps the Friends page on a /friends deep link when effects run twice', async () => {
    window.history.replaceState({}, '', '/friends');
    restoreSavedHandle();

    render(
      <StrictMode>
        <App />
      </StrictMode>
    );

    expect(await screen.findByTestId('friends-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/friends'));
  });

  it('switches pages through cf-tracker:navigate without a document reload', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    renderApp();
    await screen.findByTestId('overview-page');

    act(() => {
      window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'problems' }));
    });

    expect(await screen.findByTestId('problems-page')).toBeInTheDocument();
    expect(pushStateSpy).toHaveBeenCalledWith({ page: 'problems' }, '', '/problems');
    expect(window.location.pathname).toBe('/problems');
  });

  it('navigates to the Friends page through cf-tracker:navigate', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    renderApp();
    await screen.findByTestId('overview-page');

    act(() => {
      window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'friends' }));
    });

    expect(await screen.findByTestId('friends-page')).toBeInTheDocument();
    expect(pushStateSpy).toHaveBeenCalledWith({ page: 'friends' }, '', '/friends');
    expect(window.location.pathname).toBe('/friends');
  });

  it('keeps the URL and rendered page synchronized across popstate', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    renderApp();
    await screen.findByTestId('overview-page');

    act(() => {
      window.history.pushState({ page: 'contests' }, '', '/contests');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(await screen.findByTestId('contests-page')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/contests');
  });

  it('preserves an unknown path and shows a not found page', async () => {
    window.history.replaceState({}, '', '/not-a-page');

    renderApp();

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/not-a-page');
  });

  it('falls back to Search for a protected route without a current user', async () => {
    window.history.replaceState({}, '', '/heatmap');

    renderApp();

    expect(await screen.findByTestId('search-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });

  it('falls back to Search for the protected Friends route without a current user', async () => {
    window.history.replaceState({}, '', '/friends');

    renderApp();

    expect(await screen.findByTestId('search-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });

  it('renders the Solving page for a /solving deep link', async () => {
    window.history.replaceState({}, '', '/solving');
    restoreSavedHandle();

    renderApp();

    expect(await screen.findByTestId('solving-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/solving'));
  });

  it('renders the Consistency page for a /consistency deep link', async () => {
    window.history.replaceState({}, '', '/consistency');
    restoreSavedHandle();

    renderApp();

    expect(await screen.findByTestId('consistency-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/consistency'));
  });

  it('preserves an in-site solver deep link while restoring the saved Codeforces profile', async () => {
    window.history.replaceState({}, '', '/solve/1801/A');
    restoreSavedHandle();

    renderApp();

    expect(await screen.findByTestId('solve-page')).toHaveAttribute('data-problem', '1801A');
    expect(window.location.pathname).toBe('/solve/1801/A');
  });

  it('falls back to Search for a protected family route without a current user', async () => {
    window.history.replaceState({}, '', '/solving');

    renderApp();

    expect(await screen.findByTestId('search-page')).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });
});

describe('family route paths', () => {
  it('opens a validated Practice lesson without changing the saved difficulty target', async () => {
    window.history.replaceState({}, '', '/practice');
    renderApp();
    expect(await screen.findByTestId('practice-page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Choose 1800' }));
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:practice-topic', { detail: 'binary-search' })));
    expect(window.location.pathname + window.location.search).toBe('/practice?topic=binary-search');
    expect(screen.getByTestId('practice-page')).toHaveAttribute('data-target', '1800');
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:practice-topic', { detail: '../invalid' })));
    expect(window.location.pathname + window.location.search).toBe('/practice?topic=binary-search');
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:practice-topic', {
      detail: { topicId: 'prefix-sums', level: 'advanced' },
    })));
    expect(window.location.pathname + window.location.search).toBe('/practice?topic=prefix-sums&level=advanced');
    expect(screen.getByTestId('practice-page')).toHaveAttribute('data-target', '1800');
  });

  it('maps the family routes to their pages and paths', () => {
    expect(pathToPage('/solving')).toBe('solving');
    expect(pathToPage('/consistency')).toBe('consistency');
    expect(pageToPath('solving')).toBe('/solving');
  });
});

describe('keyboard shortcut matching', () => {
  it.each([
    { platform: 'Win32', modifier: { ctrlKey: true } },
    { platform: 'MacIntel', modifier: { metaKey: true } },
  ])('fires a registered ⌘+K shortcut on $platform', ({ platform, modifier }) => {
    setNavigatorPlatform(platform);
    const action = vi.fn();
    render(
      <KeyboardShortcutsProvider>
        <ShortcutProbe shortcut="⌘+K" action={action} />
      </KeyboardShortcutsProvider>
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ...modifier }));
    });

    expect(action).toHaveBeenCalledTimes(1);
  });

  it('fires a G G chord action exactly once', () => {
    const action = vi.fn();
    render(
      <KeyboardShortcutsProvider>
        <ShortcutProbe shortcut="G G" action={action} />
      </KeyboardShortcutsProvider>
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g' }));
    });

    expect(action).toHaveBeenCalledTimes(1);
  });

  it('fires the Alt+6 friends shortcut exactly once', async () => {
    window.history.replaceState({}, '', '/overview');
    restoreSavedHandle();
    const navigationEvents: Event[] = [];
    const navigationListener = (event: Event) => {
      navigationEvents.push(event);
    };
    window.addEventListener('cf-tracker:navigate', navigationListener);
    renderApp();
    await screen.findByTestId('overview-page');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '6', altKey: true }));
    });

    await waitFor(() => expect(navigationEvents).toHaveLength(1));
    expect(navigationEvents[0]).toHaveProperty('detail', 'friends');
    expect(await screen.findByTestId('friends-page')).toBeInTheDocument();
    window.removeEventListener('cf-tracker:navigate', navigationListener);
  });

  it('opens the command palette with Ctrl+Shift+K', async () => {
    renderApp();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', ctrlKey: true, shiftKey: true }));
    });

    expect(await screen.findByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
  });
});

describe('friend profile context', () => {
  beforeEach(() => {
    vi.mocked(cfApi.getUserInfo).mockImplementation(async (handle: string) => makeUser(handle));
    vi.mocked(cfApi.getUserSubmissions).mockImplementation(async (handle: string) => [makeSubmission(handle)]);
    vi.mocked(cfApi.getUserRatingHistory).mockImplementation(async (handle: string) => [makeRatingChange(handle)]);
  });

  async function renderOwnerFriendsPage() {
    window.history.replaceState({}, '', '/friends');
    restoreSavedHandle();
    renderApp();
    await screen.findByTestId('friends-page');
    await waitFor(() => expect(window.location.pathname).toBe('/friends'));
  }

  async function openFriendProfile() {
    const openProfileButton = await screen.findByRole('button', {
      name: `Open tracker profile for ${FRIEND_HANDLE}`,
    });
    await act(async () => {
      fireEvent.click(openProfileButton);
    });
    const overview = await screen.findByTestId('overview-page');
    await waitFor(() => expect(overview).toHaveAttribute('data-handle', FRIEND_HANDLE));
  }

  async function clickButton(name: string) {
    const button = await screen.findByRole('button', { name });
    await act(async () => {
      fireEvent.click(button);
    });
  }

  function clearUserApiCalls() {
    vi.mocked(cfApi.getUserInfo).mockClear();
    vi.mocked(cfApi.getUserSubmissions).mockClear();
    vi.mocked(cfApi.getUserRatingHistory).mockClear();
  }

  it('loads the friend tracker data and renders the friend overview from the friends page', async () => {
    await renderOwnerFriendsPage();

    await openFriendProfile();

    expect(cfApi.getUserInfo).toHaveBeenCalledWith(FRIEND_HANDLE);
    expect(cfApi.getUserSubmissions).toHaveBeenCalledWith(FRIEND_HANDLE);
    expect(cfApi.getUserRatingHistory).toHaveBeenCalledWith(FRIEND_HANDLE);
    const overview = await screen.findByTestId('overview-page');
    expect(overview).toHaveAttribute('data-handle', FRIEND_HANDLE);
    expect(overview).toHaveAttribute('data-rating-handle', FRIEND_HANDLE);
    expect(window.location.pathname).toBe('/overview');
  });

  it('shows the app-level back control while the friend data is shown', async () => {
    await renderOwnerFriendsPage();

    await openFriendProfile();

    expect(screen.getByText(`Tracking ${FRIEND_HANDLE} from tourist's friends`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Back to tourist's friends" })).toBeInTheDocument();
  });

  it('restores the owner and the owner friend list in one activation of the back control', async () => {
    await renderOwnerFriendsPage();
    await openFriendProfile();
    clearUserApiCalls();

    await clickButton("Back to tourist's friends");

    expect(cfApi.getUserInfo).toHaveBeenCalledWith('tourist');
    expect(cfApi.getUserSubmissions).toHaveBeenCalledWith('tourist');
    expect(cfApi.getUserRatingHistory).toHaveBeenCalledWith('tourist');
    expect(cfApi.getUserInfo).not.toHaveBeenCalledWith(FRIEND_HANDLE);
    const friendsPage = await screen.findByTestId('friends-page');
    expect(friendsPage).toHaveAttribute('data-owner-handle', 'tourist');
    expect(window.location.pathname).toBe('/friends');
    expect(screen.queryByRole('button', { name: "Back to tourist's friends" })).not.toBeInTheDocument();
  });

  it('keeps cf-last-handle pointing at the owner while the friend is viewed and after returning', async () => {
    await renderOwnerFriendsPage();

    await openFriendProfile();

    expect(localStorage.setItem).toHaveBeenLastCalledWith('cf-last-handle', 'tourist');
    expect(localStorage.setItem).not.toHaveBeenCalledWith('cf-last-handle', FRIEND_HANDLE);

    await clickButton("Back to tourist's friends");

    expect(localStorage.setItem).toHaveBeenLastCalledWith('cf-last-handle', 'tourist');
    expect(localStorage.setItem).not.toHaveBeenCalledWith('cf-last-handle', FRIEND_HANDLE);
  });

  it('keeps the friend context available after navigating to another page', async () => {
    await renderOwnerFriendsPage();
    await openFriendProfile();

    act(() => {
      window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'problems' }));
    });

    const problemsPage = await screen.findByTestId('problems-page');
    expect(problemsPage).toHaveAttribute('data-submission-handle', FRIEND_HANDLE);
    expect(screen.getByRole('button', { name: "Back to tourist's friends" })).toBeInTheDocument();
  });

  it('clears the friend context when an independent handle is searched', async () => {
    await renderOwnerFriendsPage();
    await openFriendProfile();

    act(() => {
      window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: 'search' }));
    });
    await clickButton(`Search ${INDEPENDENT_HANDLE}`);

    expect(screen.queryByRole('button', { name: "Back to tourist's friends" })).not.toBeInTheDocument();
    const overview = await screen.findByTestId('overview-page');
    expect(overview).toHaveAttribute('data-handle', INDEPENDENT_HANDLE);
    expect(localStorage.setItem).toHaveBeenLastCalledWith('cf-last-handle', INDEPENDENT_HANDLE);
  });

  it('renders the owner friend list when the browser returns to the friends route', async () => {
    await renderOwnerFriendsPage();
    await openFriendProfile();

    act(() => {
      window.history.pushState({ page: 'friends' }, '', '/friends');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    const friendsPage = await screen.findByTestId('friends-page');
    expect(friendsPage).toHaveAttribute('data-owner-handle', 'tourist');
    expect(screen.getByText(`Showing tourist's friends while you track ${FRIEND_HANDLE}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Track tourist' })).toBeInTheDocument();
  });

  it('tracks the owner again without leaving the friends page', async () => {
    await renderOwnerFriendsPage();
    await openFriendProfile();

    act(() => {
      window.history.pushState({ page: 'friends' }, '', '/friends');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await screen.findByTestId('friends-page');
    clearUserApiCalls();
    pushStateSpy.mockClear();

    await clickButton('Track tourist');

    expect(cfApi.getUserInfo).toHaveBeenCalledWith('tourist');
    expect(window.location.pathname).toBe('/friends');
    expect(pushStateSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Track tourist' })).not.toBeInTheDocument();
    const friendsPage = await screen.findByTestId('friends-page');
    expect(friendsPage).toHaveAttribute('data-owner-handle', 'tourist');
  });
});
