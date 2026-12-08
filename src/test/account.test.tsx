import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from '@/App';
import { createAxiosMock } from '@/test/axiosMock';
import { resetAccountStoreForTests } from '@/stores/accountStore';

const axiosMocks = vi.hoisted(() => ({ current: null as ReturnType<typeof createAxiosMock> | null }));

vi.mock('axios', async () => {
  const { createAxiosMock: create } = await import('@/test/axiosMock');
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
