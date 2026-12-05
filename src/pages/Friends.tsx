import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, RefreshCw, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { FriendRow } from '@/components/FriendRow';
import type { FriendStatsState } from '@/components/FriendDetails';
import { Input } from '@/components/ui/Input';
import { cfApi } from '@/lib/api';
import type { FriendListEntry } from '@/types';

interface FriendsPageProps {
  ownerHandle: string;
  onOpenProfile: (ownerHandle: string, friendHandle: string) => void | Promise<void>;
}

interface LoadedListState {
  status: 'loaded';
  ownerHandle: string;
  friends: FriendListEntry[];
  count: number;
  limit: number;
}

interface FailedListState {
  status: 'error';
  ownerHandle: string;
  message: string;
}

type ListState = LoadedListState | FailedListState | { status: 'loading'; ownerHandle: string };

type FeedbackKind = 'add' | 'remove' | 'stats';

type FeedbackState = {
  ownerHandle: string;
  kind: FeedbackKind;
  error: string | null;
  success: string | null;
};

type MutationState = { ownerHandle: string; adding: boolean; removingHandle: string | null };

type ScopedHandleState = { ownerHandle: string; handle: string | null };

type ScopedStatsState = { ownerHandle: string; states: Record<string, FriendStatsState> };

const FRIEND_LIMIT_MESSAGE = 'Friend list limit reached (50). Remove a friend before adding another.';
const STATS_COOLDOWN_MS = 6000;
const STATS_LOADING_BLOCKED_REASON = "Another friend's statistics are loading.";
const STATS_COOLDOWN_REASON = 'Statistics can be loaded once every few seconds.';
const IDLE_STATS: FriendStatsState = { status: 'idle' };
const EMPTY_FRIENDS: FriendListEntry[] = [];
const EMPTY_STATS: Record<string, FriendStatsState> = {};

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function Friends({ ownerHandle, onOpenProfile }: FriendsPageProps) {
  const [listState, setListState] = useState<ListState>({ status: 'loading', ownerHandle });
  const [feedback, setFeedback] = useState<FeedbackState>({ ownerHandle, kind: 'add', error: null, success: null });
  const [mutationState, setMutationState] = useState<MutationState>({ ownerHandle, adding: false, removingHandle: null });
  const [handleState, setHandleState] = useState<{ ownerHandle: string; value: string }>({ ownerHandle, value: '' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [expandedState, setExpandedState] = useState<ScopedHandleState>({ ownerHandle, handle: null });
  const [statsState, setStatsState] = useState<ScopedStatsState>({ ownerHandle, states: {} });
  const [statsLoadingState, setStatsLoadingState] = useState<ScopedHandleState>({ ownerHandle, handle: null });
  const [statsCooldownActive, setStatsCooldownActive] = useState(false);
  const activeOwnerRef = useRef(ownerHandle);
  const mutationInFlightRef = useRef(false);
  const mutationIdRef = useRef(0);
  const statsRequestIdRef = useRef(0);
  const statsCooldownTimerRef = useRef<number | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const friendsRef = useRef<FriendListEntry[]>([]);
  const listRef = useRef<HTMLUListElement | null>(null);
  const handleInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFocusRef = useRef<{ ownerHandle: string; handle: string | null } | null>(null);

  const currentListState: ListState = listState.ownerHandle === ownerHandle
    ? listState
    : { status: 'loading', ownerHandle };
  const currentFeedback: FeedbackState = feedback.ownerHandle === ownerHandle
    ? feedback
    : { ownerHandle, kind: 'add', error: null, success: null };
  const currentMutation: MutationState = mutationState.ownerHandle === ownerHandle
    ? mutationState
    : { ownerHandle, adding: false, removingHandle: null };
  const handle = handleState.ownerHandle === ownerHandle ? handleState.value : '';
  const friends = currentListState.status === 'loaded' ? currentListState.friends : EMPTY_FRIENDS;
  const expandedHandle = expandedState.ownerHandle === ownerHandle ? expandedState.handle : null;
  const statsStates = statsState.ownerHandle === ownerHandle ? statsState.states : EMPTY_STATS;
  const statsLoadingHandle = statsLoadingState.ownerHandle === ownerHandle ? statsLoadingState.handle : null;
  const count = currentListState.status === 'loaded' ? currentListState.count : 0;
  const limit = currentListState.status === 'loaded' ? currentListState.limit : 50;
  const loadError = currentListState.status === 'error' ? currentListState.message : null;
  const isLoading = currentListState.status === 'loading';
  const isAdding = currentMutation.adding;
  const removingHandle = currentMutation.removingHandle;
  const isMutating = isAdding || removingHandle !== null;
  const isAtLimit = count === limit;

  useEffect(() => {
    let cancelled = false;
    activeOwnerRef.current = ownerHandle;
    mutationIdRef.current += 1;
    mutationInFlightRef.current = false;

    void cfApi.getUserFriends(ownerHandle)
      .then(response => {
        if (cancelled) return;
        setListState({
          status: 'loaded',
          ownerHandle,
          friends: response.friends,
          count: response.count,
          limit: response.limit,
        });
      })
      .catch(error => {
        if (cancelled) return;
        setListState({
          status: 'error',
          ownerHandle,
          message: getErrorMessage(error, 'Failed to load friend list.'),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [ownerHandle, reloadNonce]);

  useEffect(() => {
    statsRequestIdRef.current += 1;
    statsAbortRef.current?.abort();
    statsAbortRef.current = null;
  }, [ownerHandle]);

  useEffect(() => {
    friendsRef.current = friends;
  }, [friends]);

  useEffect(() => () => {
    statsRequestIdRef.current += 1;
    statsAbortRef.current?.abort();
    statsAbortRef.current = null;
    if (statsCooldownTimerRef.current !== null) {
      window.clearTimeout(statsCooldownTimerRef.current);
      statsCooldownTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    if (pending.ownerHandle !== ownerHandle) return;
    if (pending.handle === null) {
      handleInputRef.current?.focus();
      return;
    }
    const targetIndex = friends.findIndex(entry => entry.handle === pending.handle);
    if (targetIndex < 0) return;
    const row = listRef.current?.querySelectorAll('li')[targetIndex];
    row?.querySelector<HTMLButtonElement>('button[aria-controls]')?.focus();
  }, [friends, ownerHandle]);

  const updateStatsStates = (
    updater: (current: Record<string, FriendStatsState>) => Record<string, FriendStatsState>
  ) => {
    setStatsState(current => ({
      ownerHandle,
      states: updater(current.ownerHandle === ownerHandle ? current.states : EMPTY_STATS),
    }));
  };

  const handleLoadStats = (handleToLoad: string) => {
    if (statsLoadingHandle !== null || statsCooldownActive) return;

    const requestId = ++statsRequestIdRef.current;
    const controller = new AbortController();
    statsAbortRef.current = controller;
    setStatsLoadingState({ ownerHandle, handle: handleToLoad });
    updateStatsStates(current => ({ ...current, [handleToLoad]: { status: 'loading' } }));
    setStatsCooldownActive(true);
    if (statsCooldownTimerRef.current !== null) window.clearTimeout(statsCooldownTimerRef.current);
    statsCooldownTimerRef.current = window.setTimeout(() => {
      statsCooldownTimerRef.current = null;
      setStatsCooldownActive(false);
    }, STATS_COOLDOWN_MS);
    setFeedback(current =>
      current.kind === 'stats' ? { ownerHandle, kind: 'stats', error: null, success: null } : current
    );

    const isCurrentRequest = () => requestId === statsRequestIdRef.current;
    const isStillListed = () => friendsRef.current.some(entry => entry.handle === handleToLoad);

    void cfApi.getUserStats(handleToLoad, controller.signal)
      .then(data => {
        if (!isCurrentRequest() || !isStillListed()) return;
        updateStatsStates(current => ({ ...current, [handleToLoad]: { status: 'loaded', data } }));
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (!isCurrentRequest() || !isStillListed()) return;
        updateStatsStates(current => ({
          ...current,
          [handleToLoad]: {
            status: 'error',
            error: getErrorMessage(error, 'Failed to load tracker statistics.'),
          },
        }));
      })
      .finally(() => {
        if (statsAbortRef.current === controller) statsAbortRef.current = null;
        if (!isCurrentRequest()) return;
        setStatsLoadingState({ ownerHandle, handle: null });
      });
  };

  const handleCancelStats = () => {
    const controller = statsAbortRef.current;
    if (!controller) return;
    const cancelledHandle = statsLoadingHandle;
    controller.abort();
    statsAbortRef.current = null;
    statsRequestIdRef.current += 1;
    setStatsLoadingState({ ownerHandle, handle: null });
    if (cancelledHandle !== null) {
      updateStatsStates(current => ({ ...current, [cancelledHandle]: { status: 'idle' } }));
    }
    setFeedback({ ownerHandle, kind: 'stats', error: null, success: 'Statistics loading cancelled.' });
  };

  const statsDisabledReasonFor = (handleToCheck: string): string | null => {
    const status = statsStates[handleToCheck]?.status;
    if (status === 'loaded') return null;
    if (status === 'loading') return STATS_COOLDOWN_REASON;
    if (statsLoadingHandle !== null && statsLoadingHandle !== handleToCheck) {
      return STATS_LOADING_BLOCKED_REASON;
    }
    if (statsCooldownActive) return STATS_COOLDOWN_REASON;
    return null;
  };

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const friendHandle = handle.trim();
    if (!friendHandle || loadError !== null || isAtLimit || mutationInFlightRef.current) return;

    const mutationId = ++mutationIdRef.current;
    mutationInFlightRef.current = true;
    setMutationState({ ownerHandle, adding: true, removingHandle: null });
    setFeedback({ ownerHandle, kind: 'add', error: null, success: null });

    try {
      const response = await cfApi.addUserFriend(ownerHandle, friendHandle);
      if (activeOwnerRef.current !== ownerHandle || mutationId !== mutationIdRef.current) return;

      setListState(current => {
        if (current.status !== 'loaded' || current.ownerHandle !== ownerHandle) return current;
        const alreadyPresent = current.friends.some(friend => friend.handle.toLowerCase() === response.friend.handle.toLowerCase());
        return {
          status: 'loaded',
          ownerHandle,
          friends: alreadyPresent ? current.friends : [...current.friends, response.friend],
          count: response.count,
          limit: response.limit,
        };
      });
      setHandleState({ ownerHandle, value: '' });
      setFeedback({ ownerHandle, kind: 'add', error: null, success: 'Friend added.' });
    } catch (error) {
      if (activeOwnerRef.current !== ownerHandle || mutationId !== mutationIdRef.current) return;
      setFeedback({ ownerHandle, kind: 'add', error: getErrorMessage(error, 'Failed to add friend.'), success: null });
    } finally {
      if (mutationId === mutationIdRef.current) {
        mutationInFlightRef.current = false;
        setMutationState({ ownerHandle, adding: false, removingHandle: null });
      }
    }
  };

  const handleRemove = async (friend: FriendListEntry) => {
    if (mutationInFlightRef.current) return;

    const mutationId = ++mutationIdRef.current;
    mutationInFlightRef.current = true;
    setMutationState({ ownerHandle, adding: false, removingHandle: friend.handle });
    setFeedback({ ownerHandle, kind: 'remove', error: null, success: null });

    try {
      const response = await cfApi.removeUserFriend(ownerHandle, friend.handle);
      if (activeOwnerRef.current !== ownerHandle || mutationId !== mutationIdRef.current) return;

      const listedFriends = friendsRef.current;
      const removedIndex = listedFriends.findIndex(entry => entry.handle === friend.handle);
      const remainingFriends = listedFriends.filter(entry => entry.handle !== friend.handle);
      const focusIndex = remainingFriends.length === 0 ? -1 : Math.min(removedIndex, remainingFriends.length - 1);
      pendingFocusRef.current = {
        ownerHandle,
        handle: focusIndex < 0 ? null : remainingFriends[focusIndex].handle,
      };

      setListState(current => {
        if (current.status !== 'loaded' || current.ownerHandle !== ownerHandle) return current;
        return {
          status: 'loaded',
          ownerHandle,
          friends: current.friends.filter(entry => entry.handle !== friend.handle),
          count: response.count,
          limit: response.limit,
        };
      });
      setHandleState({ ownerHandle, value: '' });
      setFeedback({ ownerHandle, kind: 'remove', error: null, success: 'Friend removed.' });
    } catch (error) {
      if (activeOwnerRef.current !== ownerHandle || mutationId !== mutationIdRef.current) return;
      setFeedback({ ownerHandle, kind: 'remove', error: getErrorMessage(error, 'Failed to remove friend.'), success: null });
    } finally {
      if (mutationId === mutationIdRef.current) {
        mutationInFlightRef.current = false;
        setMutationState({ ownerHandle, adding: false, removingHandle: null });
      }
    }
  };

  const retryLoad = () => {
    setListState({ status: 'loading', ownerHandle });
    setFeedback({ ownerHandle, kind: 'add', error: null, success: null });
    setReloadNonce(current => current + 1);
  };

  const addDisabled = isLoading || loadError !== null || isMutating || isAtLimit || handle.trim().length === 0;

  return (
    <div className="relative max-w-3xl mx-auto space-y-6">
      <header className="relative z-10 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-[rgb(var(--foreground))]">Friends for {ownerHandle}</h1>
          <p className="mt-1 text-[rgb(var(--muted-foreground))]">Manage the application-level friend list for {ownerHandle}</p>
        </div>
        {!isLoading && !loadError && (
          <Badge variant="outline" className="font-mono tabular-nums">{count} / {limit}</Badge>
        )}
      </header>

      <Card padding="lg" className="relative z-10">
        <CardHeader>
          <CardTitle>Add a friend</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAdd} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Input
                ref={handleInputRef}
                id="friend-handle"
                name="cf-friend-handle"
                label="Friend handle"
                aria-label="Friend handle"
                inputMode="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={handle}
                onChange={event => setHandleState({ ownerHandle, value: event.target.value })}
                placeholder="Codeforces handle"
                autoComplete="off"
                className="border-[rgb(var(--outline-border))] focus:border-[rgb(var(--primary-action))] focus:ring-[rgb(var(--primary-action))]"
                disabled={isLoading || loadError !== null || isMutating || isAtLimit}
              />
            </div>
            <Button type="submit" loading={isAdding} disabled={addDisabled} leftIcon={<UserPlus className="w-4 h-4" />}>
              Add friend
            </Button>
          </form>

          {isAtLimit && (
            <p role="alert" className="mt-4 text-sm text-[rgb(var(--warning-text))]">{FRIEND_LIMIT_MESSAGE}</p>
          )}
          {currentFeedback.kind === 'add' && currentFeedback.error && (
            <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-[rgb(var(--destructive-text))]">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              {currentFeedback.error}
            </p>
          )}
          {currentFeedback.kind === 'add' && currentFeedback.success && (
            <p role="status" className="mt-4 text-sm text-[rgb(var(--success-text))]">{currentFeedback.success}</p>
          )}
        </CardContent>
      </Card>

      <Card padding="lg" className="relative z-10">
        <CardHeader>
          <CardTitle>Application-level friend list</CardTitle>
        </CardHeader>
        <CardContent>
          <section aria-label="Application-level friend list" aria-busy={isLoading}>
            {isLoading && <p className="py-6 text-center text-[rgb(var(--muted-foreground))]">Loading friend list...</p>}

            {!isLoading && loadError && (
              <div role="alert" className="rounded-xl bg-[rgb(var(--destructive))]/10 p-4">
                <p className="flex items-start gap-2 text-[rgb(var(--destructive-text))]">
                  <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
                  {loadError}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  className="mt-3"
                  onClick={retryLoad}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Retry
                </Button>
              </div>
            )}

            {!isLoading && !loadError && friends.length === 0 && (
              <p className="py-6 text-center text-[rgb(var(--muted-foreground))]">No friends in this application-level list.</p>
            )}

            {!isLoading && !loadError && friends.length > 0 && (
              <ul ref={listRef} className="space-y-3" role="list">
                {friends.map(friend => (
                  <FriendRow
                    key={friend.handle}
                    friend={friend}
                    disabled={isMutating}
                    expanded={expandedHandle === friend.handle}
                    onExpandedChange={nextExpanded =>
                      setExpandedState({ ownerHandle, handle: nextExpanded ? friend.handle : null })
                    }
                    onRemove={selectedFriend => void handleRemove(selectedFriend)}
                    onOpenProfile={selectedFriend =>
                      void onOpenProfile(ownerHandle, selectedFriend.user?.handle ?? selectedFriend.handle)
                    }
                    stats={statsStates[friend.handle] ?? IDLE_STATS}
                    onLoadStats={() => handleLoadStats(friend.handle)}
                    onRetryStats={() => handleLoadStats(friend.handle)}
                    onCancelStats={handleCancelStats}
                    statsDisabledReason={statsDisabledReasonFor(friend.handle)}
                  />
                ))}
              </ul>
            )}

            {currentFeedback.kind === 'remove' && currentFeedback.error && (
              <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-[rgb(var(--destructive-text))]">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                {currentFeedback.error}
              </p>
            )}
            {currentFeedback.kind === 'remove' && currentFeedback.success && (
              <p role="status" className="mt-4 text-sm text-[rgb(var(--success-text))]">{currentFeedback.success}</p>
            )}
            {currentFeedback.kind === 'stats' && currentFeedback.success && (
              <p role="status" className="mt-4 text-sm text-[rgb(var(--muted-foreground))]">{currentFeedback.success}</p>
            )}
          </section>
        </CardContent>
      </Card>
    </div>
  );
}
