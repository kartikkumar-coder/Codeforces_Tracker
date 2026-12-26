import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { CFUser, CFSubmission, CFRatingChange, CFContest, ProblemStats } from '@cf-tracker/shared-types';

export interface UserState {
  currentUser: CFUser | null;
  submissions: CFSubmission[];
  ratingHistory: CFRatingChange[];
  contests: CFContest[];
  stats: ProblemStats | null;
  isLoading: boolean;
  error: string | null;
  dataQuality: { submissions: boolean; rating: boolean };
  lastAttemptedHandle: string;

  // Actions
  setUser: (user: CFUser | null) => void;
  setSubmissions: (submissions: CFSubmission[]) => void;
  setRatingHistory: (ratingHistory: CFRatingChange[]) => void;
  setContests: (contests: CFContest[]) => void;
  setStats: (stats: ProblemStats | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setDataQuality: (quality: { submissions: boolean; rating: boolean }) => void;
  setLastAttemptedHandle: (handle: string) => void;
  reset: () => void;
  logout: () => void;
}

const initialState = {
  currentUser: null,
  submissions: [],
  ratingHistory: [],
  contests: [],
  stats: null,
  isLoading: false,
  error: null,
  dataQuality: { submissions: true, rating: true },
  lastAttemptedHandle: '',
};

export const useUserStore = create<UserState>()(
  persist(
    (set) => ({
      ...initialState,

      setUser: (user) => set({ currentUser: user }),
      setSubmissions: (submissions) => set({ submissions }),
      setRatingHistory: (ratingHistory) => set({ ratingHistory }),
      setContests: (contests) => set({ contests }),
      setStats: (stats) => set({ stats }),
      setLoading: (isLoading) => set({ isLoading }),
      setError: (error) => set({ error }),
      setDataQuality: (dataQuality) => set({ dataQuality }),
      setLastAttemptedHandle: (lastAttemptedHandle) => set({ lastAttemptedHandle }),

      reset: () => set(initialState),

      logout: () =>
        set({
          ...initialState,
          lastAttemptedHandle: '',
        }),
    }),
    {
      name: 'cf-tracker-user',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        lastAttemptedHandle: state.lastAttemptedHandle,
      }),
    }
  )
);