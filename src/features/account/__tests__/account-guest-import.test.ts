import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAxiosMock } from '@/testing/mocks/axiosMock';
import { cfApi } from '@/shared/api/api';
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

const GUEST_LAST_HANDLE_KEY = 'cf-last-handle';
const GUEST_RECENT_SEARCHES_KEY = 'cf-recent-searches';

const storage = new Map<string, string>();
let savedHandlesFail = false;

function mock() {
  const current = axiosMocks.current;
  if (!current) throw new Error('The axios mock was not installed');
  return current;
}

function respondWithAccount(): void {
  mock().state.handle = (request) => {
    if (request.url === '/auth/register' || request.url === '/auth/login') {
      return { status: 200, data: { user: ACCOUNT_USER } };
    }
    if (request.url === '/auth/saved-handles' && request.method === 'get') {
      if (savedHandlesFail) {
        return { status: 500, data: { detail: 'The saved handles are unavailable.' } };
      }
      return { status: 200, data: { success: true, data: { handles: [] } } };
    }
    if (request.url === '/auth/saved-handles' && request.method === 'post') {
      return { status: 200, data: { success: true, data: { handles: [] } } };
    }
    return { status: 200, data: { success: true, data: [] } };
  };
}

function setGuestState(lastHandle: string, recentSearches: string[]): void {
  storage.set(GUEST_LAST_HANDLE_KEY, lastHandle);
  storage.set(GUEST_RECENT_SEARCHES_KEY, JSON.stringify(recentSearches));
}

beforeEach(() => {
  vi.restoreAllMocks();
  resetAccountStoreForTests();
  mock().state.reset();
  savedHandlesFail = false;
  respondWithAccount();
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    storage.set(key, value);
  });
  vi.mocked(localStorage.removeItem).mockImplementation((key) => {
    storage.delete(key);
  });
});

describe('the guest state adoption on sign-up', () => {
  it('adopts the guest handles into the account when an account is registered', async () => {
    const addSavedHandle = vi.spyOn(cfApi, 'addSavedHandle');
    setGuestState('tourist', ['petr', 'tourist']);

    const account = await useAccountStore.getState().registerAccount('tracked@example.com', 'correct horse');

    expect(account.email).toBe('tracked@example.com');
    expect(addSavedHandle).toHaveBeenCalledWith('u-1', 'tourist');
    expect(addSavedHandle).toHaveBeenCalledWith('u-1', 'petr');
    const touristCalls = addSavedHandle.mock.calls.filter(([, handle]) => handle === 'tourist');
    expect(touristCalls).toHaveLength(1);
    expect(addSavedHandle).toHaveBeenCalledTimes(2);
  });

  it('never imports the guest state on a sign-in', async () => {
    const addSavedHandle = vi.spyOn(cfApi, 'addSavedHandle');
    setGuestState('tourist', ['petr', 'tourist']);

    await useAccountStore.getState().loginAccount('tracked@example.com', 'correct horse');

    expect(useAccountStore.getState().status).toBe('authenticated');
    expect(addSavedHandle).not.toHaveBeenCalled();
  });

  it('does not import the guest state a second time on the same device', async () => {
    const addSavedHandle = vi.spyOn(cfApi, 'addSavedHandle');
    setGuestState('tourist', ['tourist']);

    await useAccountStore.getState().registerAccount('first@example.com', 'correct horse');

    expect(addSavedHandle).toHaveBeenCalledWith('u-1', 'tourist');

    setGuestState('petr', ['petr']);
    addSavedHandle.mockClear();

    await useAccountStore.getState().registerAccount('second@example.com', 'correct horse');

    expect(addSavedHandle).not.toHaveBeenCalled();
    expect(addSavedHandle).not.toHaveBeenCalledWith('u-1', 'petr');
  });

  it('leaves the sign-up working when the import fails', async () => {
    const addSavedHandle = vi.spyOn(cfApi, 'addSavedHandle');
    savedHandlesFail = true;
    setGuestState('tourist', ['petr']);

    const account = await useAccountStore.getState().registerAccount('tracked@example.com', 'correct horse');

    expect(account.email).toBe('tracked@example.com');
    expect(useAccountStore.getState().status).toBe('authenticated');
    expect(useAccountStore.getState().account?.email).toBe('tracked@example.com');
    expect(useAccountStore.getState().error).toBeNull();
    expect(addSavedHandle).not.toHaveBeenCalled();
  });

  it('stops a delayed guest import after the account changes', async () => {
    let finish!: (value: { handles: string[] }) => void;
    vi.spyOn(cfApi, 'listSavedHandles').mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const add = vi.spyOn(cfApi, 'addSavedHandle');
    setGuestState('tourist', ['petr']);
    const registering = useAccountStore.getState().registerAccount('tracked@example.com', 'correct horse');
    await vi.waitFor(() => expect(cfApi.listSavedHandles).toHaveBeenCalledWith('u-1'));
    const current = useAccountStore.getState().account!;
    useAccountStore.setState({ account: { ...current, id: 'u-2' }, status: 'authenticated' });
    finish({ handles: [] });
    await registering;
    expect(add).not.toHaveBeenCalled();
    expect(cfApi.listSavedHandles).toHaveBeenCalledWith('u-1');
  });
});
