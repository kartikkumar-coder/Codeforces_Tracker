import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from '@/app/App';
import { createAxiosMock, type MockResponse } from '@/testing/mocks/axiosMock';
import { SUBMISSION_FETCH_LIMIT } from '@/shared/api/limits';
import { resetAccountStoreForTests, useAccountStore } from '@/shared/state/accountStore';

const axiosMocks = vi.hoisted(() => ({ current: null as ReturnType<typeof createAxiosMock> | null }));

vi.mock('axios', async () => {
  const { createAxiosMock: create } = await import('@/testing/mocks/axiosMock');
  const mock = create();
  axiosMocks.current = mock;
  return { default: mock.axios };
});

const ACCOUNT_USER = {
  id: 'u-1',
  email: 'tracked@example.com',
  is_admin: false,
  created_at: '2026-01-01T00:00:00Z',
  last_login_at: null,
};

const CF_USER_WIRE = {
  handle: 'tourist',
  contribution: 0,
  rank: 'specialist',
  rating: 1500,
  max_rank: 'specialist',
  max_rating: 1500,
  last_online_time_seconds: 0,
  registration_time_seconds: 0,
  friend_of_count: 0,
  avatar: '',
};

function mock() {
  const current = axiosMocks.current;
  if (!current) throw new Error('The axios mock was not installed');
  return current;
}

function accountCalls(): Array<{ method: string; url: string }> {
  return mock().state.requests
    .filter((request) => request.url.startsWith('/auth/'))
    .map((request) => ({ method: request.method, url: request.url }));
}

function respondWith(session: 'signed-in' | 'anonymous'): void {
  mock().state.handle = (request) => {
    if (request.url === '/auth/me') {
      return session === 'signed-in'
        ? { status: 200, data: { user: ACCOUNT_USER } }
        : { status: 401, data: { detail: 'Not authenticated' } };
    }
    if (request.url === '/auth/logout') {
      return { status: 200, data: { success: true } };
    }
    if (request.url === '/general/health') {
      return { status: 200, data: { status: 'healthy', version: '1.0.0', timestamp: 0, uptime_seconds: 0 } };
    }
    if (request.url === '/general/contests') {
      return { status: 200, data: { success: true, data: [] } };
    }
    if (request.url === '/notifications/inbox') {
      return { status: 200, data: { items: [], unread: 0 } };
    }
    if (request.url.endsWith('/submissions') || request.url.endsWith('/rating')) {
      return { status: 200, data: { success: true, data: [] } };
    }
    if (request.url.startsWith('/user/')) {
      return { status: 200, data: { success: true, data: CF_USER_WIRE } };
    }
    return { status: 200, data: { success: true, data: [] } };
  };
}

beforeEach(() => {
  resetAccountStoreForTests();
  mock().state.reset();
  respondWith('anonymous');
  vi.mocked(localStorage.getItem).mockReturnValue(null);
  vi.mocked(localStorage.removeItem).mockImplementation(() => undefined);
  window.history.replaceState({}, '', '/');
});

describe('the account surface', () => {
  it('keeps the workspace until sign-out is confirmed and offers a retry', async () => {
    respondWith('signed-in');
    const normal = mock().state.handle;
    let fail = true;
    mock().state.handle = request => request.url === '/auth/logout' && fail
      ? { status: 503, data: { detail: 'Unavailable' } } : normal(request);
    render(<App />);
    const accountButton = await screen.findByRole('button', { name: /account menu for tracked@example\.com/i });
    fireEvent.click(accountButton);
    fireEvent.click(screen.getByRole('menuitem', { name: /sign out/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-out could not be confirmed');
    expect(screen.getByRole('button', { name: /account menu for tracked@example\.com/i })).toBeVisible();
    expect(localStorage.removeItem).not.toHaveBeenCalledWith('cf-last-handle');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry sign-out' }));
    await waitFor(() => expect(useAccountStore.getState().account).toBeNull());
    expect(localStorage.removeItem).toHaveBeenCalledWith('cf-last-handle');
  });

  it('does not clear a newer sign-in when an older sign-out finishes', async () => {
    respondWith('signed-in');
    const normal = mock().state.handle;
    let finish!: (response: MockResponse) => void;
    mock().state.handle = request => request.url === '/auth/logout'
      ? new Promise(resolve => { finish = resolve; }) : normal(request);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /account menu for tracked@example\.com/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /sign out/i }));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    const current = useAccountStore.getState().account!;
    act(() => useAccountStore.setState({ account: { ...current, id: 'u-2', email: 'new@example.com' } }));
    await act(async () => finish({ status: 200, data: { success: true } }));
    expect(useAccountStore.getState().account?.id).toBe('u-2');
    expect(screen.getByRole('button', { name: /account menu for new@example\.com/i })).toBeVisible();
    expect(localStorage.removeItem).not.toHaveBeenCalledWith('cf-last-handle');
  });

  it('renders the profile and submissions while rating history is still loading', async () => {
    vi.mocked(localStorage.getItem).mockImplementation(key => key === 'cf-last-handle' ? 'tourist' : null);
    let resolveRating!: (response: MockResponse) => void;
    const rating = new Promise<MockResponse>(resolve => { resolveRating = resolve; });
    const fallback = mock().state.handle;
    mock().state.handle = request => request.url === '/user/tourist/rating' ? rating : fallback(request);
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'tourist' }, { timeout: 10000 })).toBeInTheDocument();
    expect(screen.getByText('Loading rating history…')).toBeInTheDocument();
    expect(screen.queryByText('No rated contests yet.')).toBeNull();
    await act(async () => resolveRating({ status: 200, data: { success: true, data: [] } }));
    expect(await screen.findByText('No rated contests yet.')).toBeInTheDocument();
  }, 15000);

  it('shows an error instead of zero statistics when submission history fails', async () => {
    vi.mocked(localStorage.getItem).mockImplementation(key => key === 'cf-last-handle' ? 'tourist' : null);
    const fallback = mock().state.handle;
    mock().state.handle = request => request.url === '/user/tourist/submissions'
      ? { status: 503, data: { detail: 'Unavailable' } } : fallback(request);
    render(<App />);
    const solving = await screen.findByRole('button', { name: 'Solving' });
    fireEvent.click(solving);
    expect(await screen.findByText('Submission history could not be loaded. Statistics are unavailable.')).toBeInTheDocument();
    expect(screen.queryByText('Problems solved')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry loading history' })).toBeInTheDocument();
  });

  it('shows the account control when GET /api/auth/me returns a user', async () => {
    respondWith('signed-in');

    render(<App />);

      expect(await screen.findByRole('button', { name: /account menu for tracked@example\.com/i })).toBeInTheDocument();
      expect(accountCalls().filter((call) => call.url === '/auth/me')).toEqual([
        { method: 'get', url: '/auth/me' },
      ]);
  });

  it('signs out for real: it calls the logout endpoint, drops the saved handle and does not restore it on a remount', async () => {
    const storage = new Map<string, string>();
    vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
      storage.set(key, value);
    });
    vi.mocked(localStorage.removeItem).mockImplementation((key) => {
      storage.delete(key);
    });
    storage.set('cf-last-handle', 'tourist');
    respondWith('signed-in');

    const first = render(<App />);

    const accountButton = await screen.findByRole('button', { name: /account menu for tracked@example\.com/i });
    await act(async () => {
      fireEvent.click(accountButton);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /sign out/i }));
    });

    await waitFor(() => {
      expect(accountCalls()).toContainEqual({ method: 'post', url: '/auth/logout' });
    });
    expect(mock().state.requests.find(request => request.url === '/auth/logout')?.config.headers)
      .toMatchObject({ 'X-Requested-With': 'XMLHttpRequest' });
    expect(localStorage.getItem('cf-last-handle')).toBeNull();
    expect(localStorage.removeItem).toHaveBeenCalledWith('cf-last-handle');
    expect(localStorage.removeItem).toHaveBeenCalledWith('cf-recent-searches');

    first.unmount();
    mock().state.requests.length = 0;

    render(<App />);

    await waitFor(() => {
      expect(mock().state.requests.some((request) => request.url.startsWith('/user/tourist'))).toBe(false);
    });
    expect(screen.getByLabelText('Codeforces handle')).toBeInTheDocument();
  });

  it('renders the guest search page on an unauthenticated boot and still loads a profile', async () => {
    render(<App />);

    const handleInput = await screen.findByLabelText('Codeforces handle');
    const searchForm = handleInput.closest('form');
    if (!searchForm) throw new Error('The search form was not rendered');

    fireEvent.change(handleInput, { target: { value: 'tourist' } });
    await act(async () => {
      fireEvent.click(within(searchForm).getByRole('button', { name: 'Search' }));
    });

    await waitFor(() => {
      expect(mock().state.requests.some((request) => request.url === '/user/tourist')).toBe(true);
    });
  });

  it('shows rating before submissions and appends older history without duplicates', async () => {
    vi.mocked(localStorage.getItem).mockImplementation(key => key === 'cf-last-handle' ? 'tourist' : null);
    let resolveInitial!: (response: MockResponse) => void;
    const initial = new Promise<MockResponse>(resolve => { resolveInitial = resolve; });
    const recent = Array.from({ length: SUBMISSION_FETCH_LIMIT }, (_, index) => ({
      id: SUBMISSION_FETCH_LIMIT - index,
      creation_time_seconds: 1_700_000_000,
      contest_id: 1,
      verdict: 'OK',
      problem: { contestId: 1, index: 'A', name: 'Recent problem' },
    }));
    const older = { ...recent[0], id: 0, creation_time_seconds: 1_600_000_000 };
    const fallback = mock().state.handle;
    mock().state.handle = (request) => {
      if (request.url !== '/user/tourist/submissions') return fallback(request);
      return request.config.params?.from
        ? { status: 200, data: { success: true, data: [recent.at(-1), older] } }
        : initial;
    };

    render(<App />);

    expect(await screen.findByText('Rating trajectory', {}, { timeout: 10000 })).toBeInTheDocument();
    expect(screen.getByText('Loading submission history…')).toBeInTheDocument();
    await act(async () => resolveInitial({ status: 200, data: { success: true, data: recent } }));
    const loadOlder = await screen.findByRole('button', { name: 'Load older submissions' });
    expect(screen.getByText(/older submissions may be missing/i)).toBeInTheDocument();
    fireEvent.click(loadOlder);

    const total = (SUBMISSION_FETCH_LIMIT + 1).toLocaleString();
    expect(await screen.findByText(new RegExp('Showing ' + total + ' loaded submissions'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load older submissions' })).toBeNull();
    expect(screen.queryByText(/older submissions may be missing/i)).toBeNull();
    expect(mock().state.requests.filter(request => request.url === '/user/tourist/submissions').map(request => request.config.params))
      .toEqual([{ count: SUBMISSION_FETCH_LIMIT }, { count: 1000, from: SUBMISSION_FETCH_LIMIT + 1 }]);
  }, 15000);

  it('issues exactly one GET /api/auth/me call when the session read is rejected with a 401', async () => {
    render(<App />);

    await waitFor(() => {
      expect(accountCalls()).toEqual([{ method: 'get', url: '/auth/me' }]);
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(accountCalls()).toEqual([{ method: 'get', url: '/auth/me' }]);
    expect(screen.getByLabelText('Codeforces handle')).toBeInTheDocument();
  });
});
