import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, RefreshCw, UserPlus, UserRound } from 'lucide-react';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { FriendRow } from '@/features/account/components/FriendRow';
import { PeerStudyPanel } from '@/features/account/components/PeerStudyPanel';
import type { FriendStatsState } from '@/features/account/components/FriendDetails';
import { Input } from '@/shared/components/ui/Input';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { cfApi } from '@/shared/api/api';
import { useAccountStore } from '@/shared/state/accountStore';
import type { FriendListEntry } from '@/shared/types';

interface FriendsPageProps {
  /**
   * The handle the tracker is currently showing.
   *
   * The friend list belongs to the signed-in ACCOUNT, so this handle never travels
   * with a request and never identifies the list. It is only carried so the app can
   * keep its profile-navigation callback working.
   */
  ownerHandle?: string;
  onOpenProfile?: (ownerHandle: string, friendHandle: string) => void | Promise<void>;
}

interface LoadedListState {
  status: 'loaded';
  /** The account the list was read for; `null` while the session is still resolving. */
  scope: string | null;
  friends: FriendListEntry[];
  count: number;
  limit: number;
}

interface FailedListState {
  status: 'error';
  scope: string | null;
  message: string;
}

type ListState = LoadedListState | FailedListState | { status: 'loading' };

type FeedbackKind = 'add' | 'remove' | 'stats';

type FeedbackState = {
  scope: string | null;
  kind: FeedbackKind;
  error: string | null;
  success: string | null;
};

type MutationState = { scope: string | null; adding: boolean; removingHandle: string | null };

type ScopedHandleState = { scope: string | null; handle: string | null };

type ScopedStatsState = { scope: string | null; states: Record<string, FriendStatsState> };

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

/**
 * The scope of the on-screen data is the ACCOUNT, not a Codeforces handle: the friend
 * list belongs to the signed-in account, so a list, a feedback message or a statistics
 * panel from another account is never shown here.
 */
function currentScope(): string | null {
  return useAccountStore.getState().account?.id ?? null;
}

export function Friends({ ownerHandle, onOpenProfile }: FriendsPageProps) {
  const account = useAccountStore((state) => state.account);
  const accountStatus = useAccountStore((state) => state.status);
  /**
   * The friend list belongs to the signed-in account, so there is no owner handle to
   * send: the session cookie identifies the list.
   */
  const isSignedOut = accountStatus === 'anonymous';
  const isSignedIn = accountStatus === 'authenticated';
  const scope = account?.id ?? null;

  const [listState, setListState] = useState<ListState>({ status: 'loading' });
  const [feedback, setFeedback] = useState<FeedbackState>({ scope, kind: 'add', error: null, success: null });
  const [mutationState, setMutationState] = useState<MutationState>({ scope, adding: false, removingHandle: null });
  const [handleState, setHandleState] = useState<{ scope: string | null; value: string }>({ scope, value: '' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [expandedState, setExpandedState] = useState<ScopedHandleState>({ scope, handle: null });
  const [statsState, setStatsState] = useState<ScopedStatsState>({ scope, states: {} });
  const [statsLoadingState, setStatsLoadingState] = useState<ScopedHandleState>({ scope, handle: null });
  const [statsCooldownActive, setStatsCooldownActive] = useState(false);

  const mutationInFlightRef = useRef<{ scope: string } | null>(null);
  const statsRequestIdRef = useRef(0);
  const statsCooldownTimerRef = useRef<number | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const friendsRef = useRef<FriendListEntry[]>([]);
  const listRef = useRef<HTMLUListElement | null>(null);
  const handleInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFocusRef = useRef<{ scope: string | null; handle: string | null } | null>(null);

  const currentListState: ListState = listState.status === 'loading' || listState.scope === scope
    ? listState
    : { status: 'loading' };
  const currentFeedback: FeedbackState = feedback.scope === scope
    ? feedback
    : { scope, kind: 'add', error: null, success: null };
  const currentMutation: MutationState = mutationState.scope === scope
    ? mutationState
    : { scope, adding: false, removingHandle: null };
  const handle = handleState.scope === scope ? handleState.value : '';
  const friends = currentListState.status === 'loaded' ? currentListState.friends : EMPTY_FRIENDS;
  const expandedHandle = expandedState.scope === scope ? expandedState.handle : null;
  const statsStates = statsState.scope === scope ? statsState.states : EMPTY_STATS;
  const statsLoadingHandle = statsLoadingState.scope === scope ? statsLoadingState.handle : null;
  const count = currentListState.status === 'loaded' ? currentListState.count : 0;
  const limit = currentListState.status === 'loaded' ? currentListState.limit : 50;
  const loadError = currentListState.status === 'error' ? currentListState.message : null;
  const isLoading = currentListState.status === 'loading';
  const isAdding = currentMutation.adding;
  const removingHandle = currentMutation.removingHandle;
  const isMutating = isAdding || removingHandle !== null;
  const isAtLimit = count === limit;

  /**
   * The list belongs to the signed-in account, so it is read from the account-scoped
   * endpoint: no owner handle travels with the request, the session cookie identifies
   * the list. A visitor without a session is not sent a request at all.
   */
  useEffect(() => {
    let cancelled = false;

    if (!isSignedIn || !scope) {
      return () => {
        cancelled = true;
      };
    }

    void cfApi.listFriends(scope)
      .then(response => {
        if (cancelled) return;
        setListState({
          status: 'loaded',
          scope,
          friends: response.friends,
          count: response.count,
          limit: response.limit,
        });
      })
      .catch(error => {
        if (cancelled) return;
        setListState({
          status: 'error',
          scope,
          message: getErrorMessage(error, 'Failed to load friend list.'),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, scope, reloadNonce]);

  useEffect(() => {
    statsRequestIdRef.current += 1;
    statsAbortRef.current?.abort();
    statsAbortRef.current = null;
  }, [scope]);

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
    if (pending.scope !== scope) return;
    if (pending.handle === null) {
      handleInputRef.current?.focus();
      return;
    }
    const targetIndex = friends.findIndex(entry => entry.handle === pending.handle);
    if (targetIndex < 0) return;
    const row = listRef.current?.querySelectorAll('li')[targetIndex];
    row?.querySelector<HTMLButtonElement>('button[aria-controls]')?.focus();
  }, [friends, scope]);

  const updateStatsStates = (
    updater: (current: Record<string, FriendStatsState>) => Record<string, FriendStatsState>
  ) => {
    setStatsState(current => ({
      scope,
      states: updater(current.scope === scope ? current.states : EMPTY_STATS),
    }));
  };

  const handleLoadStats = (handleToLoad: string) => {
    if (statsLoadingHandle !== null || statsCooldownActive) return;

    const requestId = ++statsRequestIdRef.current;
    const controller = new AbortController();
    statsAbortRef.current = controller;
    setStatsLoadingState({ scope, handle: handleToLoad });
    updateStatsStates(current => ({ ...current, [handleToLoad]: { status: 'loading' } }));
    setStatsCooldownActive(true);
    if (statsCooldownTimerRef.current !== null) window.clearTimeout(statsCooldownTimerRef.current);
    statsCooldownTimerRef.current = window.setTimeout(() => {
      statsCooldownTimerRef.current = null;
      setStatsCooldownActive(false);
    }, STATS_COOLDOWN_MS);
    setFeedback(current =>
      current.kind === 'stats' ? { scope, kind: 'stats', error: null, success: null } : current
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
        setStatsLoadingState({ scope, handle: null });
      });
  };

  const handleCancelStats = () => {
    const controller = statsAbortRef.current;
    if (!controller) return;
    const cancelledHandle = statsLoadingHandle;
    controller.abort();
    statsAbortRef.current = null;
    statsRequestIdRef.current += 1;
    setStatsLoadingState({ scope, handle: null });
    if (cancelledHandle !== null) {
      updateStatsStates(current => ({ ...current, [cancelledHandle]: { status: 'idle' } }));
    }
    setFeedback({ scope, kind: 'stats', error: null, success: 'Statistics loading cancelled.' });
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
    if (!scope || currentScope() !== scope || !friendHandle || loadError !== null || isAtLimit
      || mutationInFlightRef.current?.scope === scope) return;

    const scopeAtStart = scope;
    const mutation = { scope };
    mutationInFlightRef.current = mutation;
    setMutationState({ scope, adding: true, removingHandle: null });
    setFeedback({ scope, kind: 'add', error: null, success: null });

    try {
      const response = await cfApi.addFriend(scopeAtStart, friendHandle);
      if (currentScope() !== scopeAtStart) return;

      setListState(current => {
        if (current.status !== 'loaded' || current.scope !== scope) return current;
        const alreadyPresent = current.friends.some(friend => friend.handle.toLowerCase() === response.friend.handle.toLowerCase());
        return {
          status: 'loaded',
          scope,
          friends: alreadyPresent ? current.friends : [...current.friends, response.friend],
          count: response.count,
          limit: response.limit,
        };
      });
      setHandleState({ scope, value: '' });
      setFeedback({ scope, kind: 'add', error: null, success: 'Friend added.' });
    } catch (error) {
      if (currentScope() !== scopeAtStart) return;
      setFeedback({ scope, kind: 'add', error: getErrorMessage(error, 'Failed to add friend.'), success: null });
    } finally {
      if (mutationInFlightRef.current === mutation) mutationInFlightRef.current = null;
      if (currentScope() === scopeAtStart) setMutationState({ scope, adding: false, removingHandle: null });
    }
  };

  const handleRemove = async (friend: FriendListEntry) => {
    if (!scope || currentScope() !== scope || mutationInFlightRef.current?.scope === scope) return;

    const scopeAtStart = scope;
    const mutation = { scope };
    mutationInFlightRef.current = mutation;
    setMutationState({ scope, adding: false, removingHandle: friend.handle });
    setFeedback({ scope, kind: 'remove', error: null, success: null });

    try {
      const response = await cfApi.removeFriend(scopeAtStart, friend.handle);
      if (currentScope() !== scopeAtStart) return;

      const listedFriends = friendsRef.current;
      const removedIndex = listedFriends.findIndex(entry => entry.handle === friend.handle);
      const remainingFriends = listedFriends.filter(entry => entry.handle !== friend.handle);
      const focusIndex = remainingFriends.length === 0 ? -1 : Math.min(removedIndex, remainingFriends.length - 1);
      pendingFocusRef.current = {
        scope,
        handle: focusIndex < 0 ? null : remainingFriends[focusIndex].handle,
      };

      setListState(current => {
        if (current.status !== 'loaded' || current.scope !== scope) return current;
        return {
          status: 'loaded',
          scope,
          friends: current.friends.filter(entry => entry.handle !== friend.handle),
          count: response.count,
          limit: response.limit,
        };
      });
      setHandleState({ scope, value: '' });
      setFeedback({ scope, kind: 'remove', error: null, success: 'Friend removed.' });
    } catch (error) {
      if (currentScope() !== scopeAtStart) return;
      setFeedback({ scope, kind: 'remove', error: getErrorMessage(error, 'Failed to remove friend.'), success: null });
    } finally {
      if (mutationInFlightRef.current === mutation) mutationInFlightRef.current = null;
      if (currentScope() === scopeAtStart) setMutationState({ scope, adding: false, removingHandle: null });
    }
  };

  const retryLoad = () => {
    setListState({ status: 'loading' });
    setFeedback({ scope, kind: 'add', error: null, success: null });
    setReloadNonce(current => current + 1);
  };

  const addDisabled = isLoading || loadError !== null || isMutating || isAtLimit || handle.trim().length === 0;

  const openFriendProfile = (friend: FriendListEntry) => {
    if (!onOpenProfile) return;
    void onOpenProfile(ownerHandle ?? '', friend.user?.handle ?? friend.handle);
  };

  return (
    <div className="relative max-w-3xl mx-auto space-y-6">
      {!isSignedOut && !isLoading && !loadError && (
        <Badge variant="outline" className="font-mono tabular-nums" title="Saved friends">{count} / {limit}</Badge>
      )}

      {isSignedOut ? (
        <Card padding="lg" className="relative z-10">
          <CardHeader>
            <CardTitle>Sign in to manage your friends</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-[rgb(var(--muted-foreground))]">
              Your friend list belongs to your account, so it follows you to every device you sign in on.
              You can still search Codeforces handles and view profiles without an account.
            </p>
            <Button
              type="button"
              variant="outline"
              size="md"
              className="mt-4"
              onClick={() => openAuthDialog()}
              leftIcon={<UserRound className="w-4 h-4" aria-hidden="true" />}
            >
              Sign in
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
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
                    onChange={event => setHandleState({ scope, value: event.target.value })}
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
                          setExpandedState({ scope, handle: nextExpanded ? friend.handle : null })
                        }
                        onRemove={selectedFriend => void handleRemove(selectedFriend)}
                        onOpenProfile={selectedFriend => openFriendProfile(selectedFriend)}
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
          {isSignedIn && scope && currentListState.status === 'loaded' && (
            <PeerStudyPanel key={scope} account={scope} friends={friends.map(friend => friend.handle)} />
          )}
        </>
      )}
    </div>
  );
}
