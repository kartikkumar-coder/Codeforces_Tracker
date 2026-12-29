import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from '@/app/App';
import { SearchPage } from '@/features/search/Search';
import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import {
  configureBackendHealthInterval,
  getBackendHealthSnapshot,
  resetBackendHealthForTests,
  subscribeBackendHealth,
} from '@/shared/api/backendHealthStore';
import type { CFUser } from '@/shared/types';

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
  Overview: () => <div data-testid="overview-page" />,
}));

vi.mock('@/features/problems/Problems', () => ({
  Problems: () => null,
}));

vi.mock('@/features/contests/Contests', () => ({
  Contests: () => null,
}));

vi.mock('@/features/analytics/Heatmap', () => ({
  HeatmapPage: () => null,
}));

vi.mock('@/features/account/Friends', () => ({
  Friends: () => null,
}));

vi.mock('@/features/settings/Settings', () => ({
  Settings: () => null,
}));

const HEALTHY_RESPONSE = { status: 'healthy', version: '1.0.0', timestamp: 0, uptime_seconds: 0 };

const UNREACHABLE_ERROR = new ApiError({ kind: 'unreachable', message: 'Backend is unreachable. It may be starting up.' });
const NOT_FOUND_ERROR = new ApiError({ kind: 'not-found', message: 'User not found. Please check the handle.' });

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

async function flushTimers(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  resetBackendHealthForTests();
  window.history.replaceState({}, '', '/');
  vi.mocked(localStorage.getItem).mockReturnValue(null);
  vi.mocked(cfApi.clearCache).mockImplementation(() => undefined);
  vi.mocked(cfApi.getContestCatalog).mockResolvedValue({ contests: [], stale: false });
  vi.mocked(cfApi.getHealth).mockResolvedValue(HEALTHY_RESPONSE);
  vi.mocked(cfApi.getUserInfo).mockResolvedValue(TEST_USER);
  vi.mocked(cfApi.getUserRatingHistory).mockResolvedValue([]);
  vi.mocked(cfApi.getUserSubmissions).mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('backend health store', () => {
  it('reports healthy when the probe resolves', async () => {
    vi.mocked(cfApi.getHealth).mockResolvedValue(HEALTHY_RESPONSE);
    const unsubscribe = subscribeBackendHealth(() => undefined);
    configureBackendHealthInterval(1000);

    expect(getBackendHealthSnapshot().status).toBe('unknown');

    await flushTimers();

    expect(getBackendHealthSnapshot().status).toBe('healthy');
    unsubscribe();
  });

  it('reports unreachable when the probe rejects', async () => {
    vi.mocked(cfApi.getHealth).mockRejectedValue(UNREACHABLE_ERROR);
    const unsubscribe = subscribeBackendHealth(() => undefined);
    configureBackendHealthInterval(1000);

    await flushTimers();

    expect(getBackendHealthSnapshot().status).toBe('unreachable');
    unsubscribe();
  });

  it('increments healthyEpoch once per transition into healthy', async () => {
    vi.mocked(cfApi.getHealth).mockResolvedValue(HEALTHY_RESPONSE);
    const unsubscribe = subscribeBackendHealth(() => undefined);
    configureBackendHealthInterval(1000);

    await flushTimers();
    expect(getBackendHealthSnapshot().healthyEpoch).toBe(1);

    await flushTimers(1000);

    expect(getBackendHealthSnapshot().status).toBe('healthy');
    expect(getBackendHealthSnapshot().healthyEpoch).toBe(1);
    unsubscribe();
  });

  it('stops polling once the last subscriber leaves', async () => {
    vi.mocked(cfApi.getHealth).mockResolvedValue(HEALTHY_RESPONSE);
    const unsubscribe = subscribeBackendHealth(() => undefined);
    configureBackendHealthInterval(1000);

    await flushTimers();
    const callsWhileSubscribed = vi.mocked(cfApi.getHealth).mock.calls.length;

    unsubscribe();
    await flushTimers(5000);

    expect(vi.mocked(cfApi.getHealth).mock.calls.length).toBe(callsWhileSubscribed);
  });
});

describe('App backend health', () => {
  it('shows a backend-unavailable notice and retries the pending handle when the backend recovers', async () => {
    vi.mocked(localStorage.getItem).mockImplementation(key => key === 'cf-last-handle' ? 'tourist' : null);
    vi.mocked(cfApi.getHealth).mockRejectedValueOnce(UNREACHABLE_ERROR).mockResolvedValue(HEALTHY_RESPONSE);
    vi.mocked(cfApi.getUserInfo).mockRejectedValueOnce(UNREACHABLE_ERROR).mockResolvedValue(TEST_USER);

    render(<App />);

    await flushTimers();

    const notice = screen.getByText(/unreachable/i);
    expect(notice.textContent).not.toMatch(/not found/i);

    await flushTimers(60000);
    await flushTimers();

    expect(vi.mocked(cfApi.getUserInfo)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(cfApi.getUserInfo)).toHaveBeenCalledWith('tourist');
    expect(window.location.pathname).toBe('/overview');
    expect(screen.getByTestId('overview-page')).toBeInTheDocument();
  });

  it('shows the user-not-found notice for a genuine missing handle', async () => {
    vi.mocked(localStorage.getItem).mockImplementation(key => key === 'cf-last-handle' ? 'ghost' : null);
    vi.mocked(cfApi.getUserInfo).mockRejectedValue(NOT_FOUND_ERROR);

    render(<App />);

    await flushTimers();

    expect(screen.getByText(/not found/i)).toBeInTheDocument();
    expect(vi.mocked(cfApi.getUserInfo)).toHaveBeenCalledTimes(1);
  });

  it('drops a stale pending handle once a different lookup succeeds', async () => {
    vi.mocked(localStorage.getItem).mockImplementation(key => key === 'cf-last-handle' ? 'pending-user' : null);
    vi.mocked(cfApi.getHealth).mockRejectedValueOnce(UNREACHABLE_ERROR).mockResolvedValue(HEALTHY_RESPONSE);
    vi.mocked(cfApi.getUserInfo).mockRejectedValueOnce(UNREACHABLE_ERROR).mockResolvedValue(TEST_USER);

    render(<App />);

    await flushTimers();
    expect(screen.getByText(/unreachable/i)).toBeInTheDocument();

    vi.mocked(cfApi.getUserInfo).mockClear();
    vi.mocked(cfApi.getUserInfo).mockResolvedValue({ ...TEST_USER, handle: 'other-user' });
    fireEvent.change(screen.getByLabelText('Codeforces handle'), { target: { value: 'other-user' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    });
    await flushTimers();

    await flushTimers(60000);
    await flushTimers();

    const requested = vi.mocked(cfApi.getUserInfo).mock.calls.map(([handle]) => handle);
    expect(requested).not.toContain('pending-user');
  });
});

describe('SearchPage backend classification', () => {
  it('shows the not-found message for a genuine 404 lookup', async () => {
    vi.mocked(cfApi.getUserInfo).mockRejectedValue(NOT_FOUND_ERROR);
    render(<SearchPage onUserFound={vi.fn()} onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Codeforces handle'), { target: { value: 'ghostuser' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    });

    expect(screen.getByText(/not found/i)).toBeInTheDocument();
  });

  it('shows a backend-unavailable message instead of claiming the user is missing', async () => {
    const onUserFound = vi.fn();
    const onBackendUnavailable = vi.fn();
    vi.mocked(cfApi.getUserInfo).mockRejectedValue(UNREACHABLE_ERROR);
    render(
      <SearchPage
        onUserFound={onUserFound}
        onNavigate={vi.fn()}
        onBackendUnavailable={onBackendUnavailable}
      />
    );

    fireEvent.change(screen.getByLabelText('Codeforces handle'), { target: { value: 'tourist' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    });

    expect(screen.getByText(/unreachable/i)).toBeInTheDocument();
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();
    expect(onBackendUnavailable).toHaveBeenCalledWith('tourist');
    expect(onUserFound).not.toHaveBeenCalled();
  });
});
