import { create } from 'zustand';

export interface CacheState {
  lastUpdated: Record<string, number>;
  pendingRequests: Record<string, boolean>;

  setLastUpdated: (key: string, timestamp: number) => void;
  getLastUpdated: (key: string) => number | undefined;
  setPending: (key: string, pending: boolean) => void;
  isPending: (key: string) => boolean;
  clear: () => void;
}

export const useCacheStore = create<CacheState>((set, get) => ({
  lastUpdated: {},
  pendingRequests: {},

  setLastUpdated: (key, timestamp) =>
    set((state) => ({
      lastUpdated: { ...state.lastUpdated, [key]: timestamp },
    })),

  getLastUpdated: (key) => get().lastUpdated[key],

  setPending: (key, pending) =>
    set((state) => ({
      pendingRequests: { ...state.pendingRequests, [key]: pending },
    })),

  isPending: (key) => get().pendingRequests[key] ?? false,

  clear: () => set({ lastUpdated: {}, pendingRequests: {} }),
}));