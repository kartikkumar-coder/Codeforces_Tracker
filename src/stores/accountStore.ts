import { create } from 'zustand';
import { cfApi } from '@/lib/api';
import { isApiError } from '@/lib/apiError';
import { subscribeUnauthorized } from '@/lib/unauthorized';
import type { AccountUser } from '@/types/account';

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
    bootstrapPromise = (async () => {
      set({ status: 'loading', error: null });
      try {
        const account = await cfApi.getAccountUser();
        set({ account, status: 'authenticated', error: null });
      } catch {
        set({ account: null, status: 'anonymous', error: null });
      }
    })();
    return bootstrapPromise;
  },

  registerAccount: async (email, password) => {
    set({ error: null });
    try {
      const account = await cfApi.registerAccount(email, password);
      set({ account, status: 'authenticated', error: null });
      return account;
    } catch (error) {
      const message = describeError(error);
      set({ error: message });
      throw error;
    }
  },

  loginAccount: async (email, password) => {
    set({ error: null });
    try {
      const account = await cfApi.loginAccount(email, password);
      set({ account, status: 'authenticated', error: null });
      return account;
    } catch (error) {
      const message = describeError(error);
      set({ error: message });
      throw error;
    }
  },

  signOut: async () => {
    try {
      await cfApi.logoutAccount();
    } finally {
      set({ account: null, status: 'anonymous', error: null });
    }
  },

  clearAccount: () => {
    if (get().account === null && get().status === 'anonymous') return;
    set({ account: null, status: 'anonymous', error: null });
  },

  setError: (message) => set({ error: message }),
}));

subscribeUnauthorized(() => {
  useAccountStore.getState().clearAccount();
});

export function resetAccountStoreForTests(): void {
  bootstrapPromise = null;
  useAccountStore.setState({ account: null, status: 'loading', error: null });
}
