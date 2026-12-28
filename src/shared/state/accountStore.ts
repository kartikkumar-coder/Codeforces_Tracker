import { create } from 'zustand';
import { cfApi } from '@/shared/api/api';
import { isApiError } from '@/shared/api/apiError';
import { advanceSession, getSessionSnapshot, isCurrentSession, subscribeUnauthorized } from '@/shared/api/unauthorized';
import type { AccountUser } from '@/shared/types/account';

/** The browser-local key that holds the last handle the visitor looked up. */
const GUEST_LAST_HANDLE_KEY = 'cf-last-handle';

/** The browser-local key that holds the visitor's recent searches. */
const GUEST_RECENT_SEARCHES_KEY = 'cf-recent-searches';

/**
 * The marker that records that this device already donated its guest state.
 *
 * It is deliberately a device-level marker rather than an account-level one:
 * a second sign-up on the same device must not import the guest state again.
 */
const GUEST_STATE_ADOPTED_KEY = 'cf-guest-state-adopted';

export type AccountStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AccountState {
  account: AccountUser | null;
  status: AccountStatus;
  error: string | null;
  bootstrapAccount: () => Promise<void>;
  registerAccount: (email: string, password: string) => Promise<AccountUser>;
  loginAccount: (email: string, password: string) => Promise<AccountUser>;
  signOut: () => Promise<void>;
  clearAccount: () => void;
  setError: (message: string | null) => void;
}

function describeError(error: unknown): string {
  if (isApiError(error)) return error.message;
  return 'Something went wrong. Please try again.';
}

/**
 * Collect the handles this browser kept for the visitor.
 *
 * The guest state is best-effort: a corrupt value is ignored rather than
 * allowed to break the sign-up that reads it.
 */
function readGuestHandles(): string[] {
  const handles: string[] = [];

  const lastHandle = window.localStorage.getItem(GUEST_LAST_HANDLE_KEY);
  if (lastHandle) {
    handles.push(lastHandle);
  }

  const stored = window.localStorage.getItem(GUEST_RECENT_SEARCHES_KEY);
  if (stored) {
    try {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (typeof entry === 'string') {
            handles.push(entry);
          }
        }
      }
    } catch {
      // A corrupt value is simply ignored: the guest state is best-effort.
    }
  }

  return Array.from(new Set(handles.map(handle => handle.trim()).filter(handle => handle !== '')));
}

/**
 * Copy the guest handles into the account's saved handles, once per device.
 */
async function adoptGuestState(accountId: string): Promise<void> {
  if (window.localStorage.getItem(GUEST_STATE_ADOPTED_KEY) !== null) {
    return;
  }
  window.localStorage.setItem(GUEST_STATE_ADOPTED_KEY, '1');

  const handles = readGuestHandles();
  if (handles.length === 0) {
    return;
  }

  const stillCurrent = () => useAccountStore.getState().account?.id === accountId;
  if (!stillCurrent()) return;
  const saved = await cfApi.listSavedHandles(accountId);
  const existing = new Set(saved.handles.map(handle => handle.trim().toLowerCase()));
  for (const handle of handles) {
    if (!stillCurrent()) return;
    if (existing.has(handle.toLowerCase())) {
      continue;
    }
    await cfApi.addSavedHandle(accountId, handle);
  }
}

/**
 * The session lives in an HttpOnly cookie, so nothing about it is persisted
 * here: the account is read back from `GET /api/auth/me` on boot. The boot
 * read happens once per page load, so a remount never repeats it.
 */
let bootstrapPromise: Promise<void> | null = null;

export const useAccountStore = create<AccountState>()((set, get) => ({
  account: null,
  status: 'loading',
  error: null,

  bootstrapAccount: () => {
    if (bootstrapPromise) return bootstrapPromise;
    const session = getSessionSnapshot();
    bootstrapPromise = (async () => {
      set({ status: 'loading', error: null });
      try {
        const account = await cfApi.getAccountUser();
        if (!isCurrentSession(session)) return;
        advanceSession(account.id);
        set({ account, status: 'authenticated', error: null });
      } catch {
        if (!isCurrentSession(session)) return;
        advanceSession(null);
        set({ account: null, status: 'anonymous', error: null });
      }
    })();
    return bootstrapPromise;
  },

  registerAccount: async (email, password) => {
    const session = getSessionSnapshot();
    set({ error: null });
    try {
      const account = await cfApi.registerAccount(email, password);
      advanceSession(account.id);
      set({ account, status: 'authenticated', error: null });
      try {
        await adoptGuestState(account.id);
      } catch {
        // A failed import must never break the sign-up.
      }
      return account;
    } catch (error) {
      if (isCurrentSession(session)) set({ error: describeError(error) });
      throw error;
    }
  },

  loginAccount: async (email, password) => {
    const session = getSessionSnapshot();
    set({ error: null });
    try {
      const account = await cfApi.loginAccount(email, password);
      advanceSession(account.id);
      set({ account, status: 'authenticated', error: null });
      return account;
    } catch (error) {
      if (isCurrentSession(session)) set({ error: describeError(error) });
      throw error;
    }
  },

  signOut: async () => {
    const session = getSessionSnapshot();
    const account = get().account;
    await cfApi.logoutAccount();
    // A newer sign-in may have completed while the logout request was pending.
    if (isCurrentSession(session) && get().account === account) {
      advanceSession(null);
      set({ account: null, status: 'anonymous', error: null });
    }
  },

  clearAccount: () => {
    if (get().account === null && get().status === 'anonymous') return;
    advanceSession(null);
    set({ account: null, status: 'anonymous', error: null });
  },

  setError: (message) => set({ error: message }),
}));

subscribeUnauthorized(() => {
  useAccountStore.getState().clearAccount();
});

export function resetAccountStoreForTests(): void {
  bootstrapPromise = null;
  advanceSession(null);
  useAccountStore.setState({ account: null, status: 'loading', error: null });
}
