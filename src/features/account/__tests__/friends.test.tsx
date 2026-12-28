import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/testing/setup';
import { Friends } from '@/features/account/Friends';
import { cfApi } from '@/shared/api/api';
import { resetAccountStoreForTests, useAccountStore } from '@/shared/state/accountStore';
import type {
  BackendUserStatsResponse,
  CFUser,
  FriendListEntry,
  FriendListResponse,
  FriendMutationResponse,
  FriendRemovalResponse,
} from '@/shared/types';

vi.mock('@/shared/api/api', () => ({
  cfApi: {
    listFriends: vi.fn(),
    addFriend: vi.fn(),
    removeFriend: vi.fn(),
    getUserStats: vi.fn(),
  },
}));

vi.mock('@/features/account/components/PeerStudyPanel', () => ({
  PeerStudyPanel: () => null,
}));

const TOURIST: CFUser = {
  handle: 'tourist',
  contribution: 0,
  rank: 'specialist',
  rating: 1500,
  maxRank: 'specialist',
  maxRating: 1500,
  lastOnlineTimeSeconds: 0,
  registrationTimeSeconds: 0,
  friendOfCount: 0,
  avatar: 'https://example.com/tourist.png',
};

const PETYA: CFUser = {
  ...TOURIST,
  handle: 'petya',
  rank: 'expert',
  maxRank: 'expert',
  rating: 1800,
  maxRating: 1900,
  avatar: 'https://example.com/petya.png',
};

const STATS_RESPONSE: BackendUserStatsResponse = {
  handle: 'tourist',
  user: TOURIST,
  rating_history: [],
  stats: {
    total_submissions: 321,
    problems_solved: 210,
    problems_attempted: 275,
    current_rating: 1500,
    max_rating: 1500,
    current_rank: 'specialist',
    max_rank: 'specialist',
    verdict_distribution: [],
    top_tags: [['math', 7]],
    languages: [['C++', 9]],
  },
  heatmap: [],
};

function listResponse(friends: FriendListEntry[], count = friends.length, limit = 50): FriendListResponse {
  return { ownerHandle: 'tourist', friends, count, limit };
}

function renderFriends(
  ownerHandle?: string,
  onOpenProfile: (ownerHandle: string, friendHandle: string) => void | Promise<void> = vi.fn()
) {
  return renderWithProviders(<Friends ownerHandle={ownerHandle} onOpenProfile={onOpenProfile} />);
}

function closestCommonAncestor(first: Element, second: Element): HTMLElement {
  let ancestor = first.parentElement;
  while (ancestor && !ancestor.contains(second)) {
    ancestor = ancestor.parentElement;
  }
  if (!ancestor) throw new Error('Expected the two elements to share an ancestor');
  return ancestor;
}

beforeEach(() => {
  resetAccountStoreForTests();
  useAccountStore.setState({
    status: 'authenticated',
    account: {
      id: 'test-account',
      email: 'owner@example.com',
      isAdmin: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: null,
    },
    error: null,
  });
  vi.mocked(cfApi.listFriends).mockReset().mockResolvedValue(listResponse([]));
  vi.mocked(cfApi.addFriend).mockReset();
  vi.mocked(cfApi.removeFriend).mockReset();
  vi.mocked(cfApi.getUserStats).mockReset();
  vi.mocked(localStorage.getItem).mockReturnValue(null);
});

describe('Friends page', () => {
  it('ignores a delayed list and mutation after switching accounts', async () => {
    let finishList!: (value: FriendListResponse) => void;
    let finishAdd!: (value: FriendMutationResponse) => void;
    const oldList = new Promise<FriendListResponse>(resolve => { finishList = resolve; });
    const oldAdd = new Promise<FriendMutationResponse>(resolve => { finishAdd = resolve; });
    vi.mocked(cfApi.listFriends).mockImplementation(id => id === 'test-account'
      ? Promise.resolve(listResponse([{ handle: 'first', status: 'unresolved' }]))
      : Promise.resolve(listResponse([{ handle: 'second', status: 'unresolved' }])));
    vi.mocked(cfApi.addFriend).mockReturnValue(oldAdd);
    renderFriends();
    await screen.findByText('first');
    fireEvent.change(screen.getByLabelText('Friend handle'), { target: { value: 'late' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add friend' }));
    await waitFor(() => expect(cfApi.addFriend).toHaveBeenCalledWith('test-account', 'late'));
    vi.mocked(cfApi.listFriends).mockImplementationOnce(() => oldList);
    act(() => {
      const state = useAccountStore.getState();
      useAccountStore.setState({ account: { ...state.account!, id: 'account-c' } });
    });
    act(() => {
      const state = useAccountStore.getState();
      useAccountStore.setState({ account: { ...state.account!, id: 'account-b' } });
    });
    await screen.findByText('second');
    await act(async () => {
      finishList(listResponse([{ handle: 'private-c', status: 'unresolved' }]));
      finishAdd({ ownerHandle: 'test-account', friend: { handle: 'late', status: 'unresolved' }, count: 2, limit: 50 });
      await Promise.all([oldList, oldAdd]);
    });
    expect(screen.queryByText('private-c')).not.toBeInTheDocument();
    expect(screen.queryByText('late')).not.toBeInTheDocument();
    expect(screen.getByText('second')).toBeInTheDocument();
    expect(cfApi.listFriends).toHaveBeenCalledWith('account-b');
  });

  it('test_friends_page_renders_resolved_and_unresolved_entries', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'Tourist', status: 'resolved', user: TOURIST },
      { handle: 'missing_user', status: 'unresolved' },
    ]));

    renderFriends();

    expect(await screen.findByText('tourist')).toBeInTheDocument();
    expect(screen.getByAltText('tourist avatar')).toBeInTheDocument();
    expect(screen.getByText('specialist')).toBeInTheDocument();
    expect(screen.getByText('1,500')).toBeInTheDocument();
    expect(screen.getByText('2 / 50')).toBeInTheDocument();
    expect(screen.getByText('missing_user')).toBeInTheDocument();
    expect(screen.getByText('Profile unavailable on Codeforces')).toBeInTheDocument();

    const unresolvedRow = screen.getByText('missing_user').closest('li');
    expect(unresolvedRow).not.toBeNull();
    if (!unresolvedRow) throw new Error('Expected an unresolved friend row');
    expect(within(unresolvedRow).queryByText('0')).not.toBeInTheDocument();
    expect(within(unresolvedRow).queryByText('newbie')).not.toBeInTheDocument();
  });

  it('test_friends_page_shows_inline_duplicate_feedback_without_adding_a_row', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));
    vi.mocked(cfApi.addFriend).mockRejectedValue(
      new Error('This handle is already in the application-level friend list.')
    );

    renderFriends();
    await screen.findByText('tourist');

    const input = screen.getByLabelText('Friend handle');
    fireEvent.change(input, { target: { value: 'tourist' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add friend' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This handle is already in the application-level friend list.'
    );
    expect(input).toHaveValue('tourist');
    expect(screen.getByText('1 / 50')).toBeInTheDocument();
    expect(screen.getAllByText('tourist')).toHaveLength(1);
  });

  it('test_friends_page_updates_only_after_add_and_remove_settle', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));

    let resolveAdd: ((response: FriendMutationResponse) => void) | undefined;
    const addPromise = new Promise<FriendMutationResponse>(resolve => {
      resolveAdd = resolve;
    });
    vi.mocked(cfApi.addFriend).mockReturnValue(addPromise);

    renderFriends();
    await screen.findByText('tourist');

    const input = screen.getByLabelText('Friend handle');
    fireEvent.change(input, { target: { value: 'petya' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add friend' }));

    await waitFor(() => expect(cfApi.addFriend).toHaveBeenCalledWith('test-account', 'petya'));
    expect(screen.queryByText('petya')).not.toBeInTheDocument();
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add friend' })).toBeDisabled();

    await act(async () => {
      if (!resolveAdd) throw new Error('Expected the add request to be pending');
      resolveAdd({ ownerHandle: 'tourist', friend: { handle: 'petya', status: 'unresolved' }, count: 2, limit: 50 });
      await addPromise;
    });

    expect(await screen.findByText('petya')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Friend added.');

    let resolveRemove: ((response: FriendRemovalResponse) => void) | undefined;
    const removePromise = new Promise<FriendRemovalResponse>(resolve => {
      resolveRemove = resolve;
    });
    vi.mocked(cfApi.removeFriend).mockReturnValue(removePromise);

    fireEvent.click(screen.getByRole('button', { name: 'Remove petya' }));
    await waitFor(() => expect(cfApi.removeFriend).toHaveBeenCalledWith('test-account', 'petya'));
    expect(screen.getByText('petya')).toBeInTheDocument();

    await act(async () => {
      if (!resolveRemove) throw new Error('Expected the remove request to be pending');
      resolveRemove({ ownerHandle: 'tourist', friendHandle: 'petya', count: 1, limit: 50 });
      await removePromise;
    });

    await waitFor(() => expect(screen.queryByText('petya')).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Friend removed.');
  });

  it('test_friends_page_disables_add_at_the_limit_and_explains_how_to_recover', async () => {
    const friends: FriendListEntry[] = Array.from({ length: 50 }, (_, index) => ({
      handle: `friend_${index}`,
      status: 'unresolved',
    }));
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse(friends, 50, 50));

    renderFriends();
    await screen.findByText('friend_0');

    expect(screen.getByLabelText('Friend handle')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add friend' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Friend list limit reached (50). Remove a friend before adding another.'
    );
    expect(screen.getByRole('button', { name: 'Remove friend_0' })).toBeEnabled();
  });

  it('test_friends_page_shows_load_error_and_retries', async () => {
    vi.mocked(cfApi.listFriends)
      .mockRejectedValueOnce(new Error('Could not load the application-level friend list.'))
      .mockResolvedValueOnce(listResponse([{ handle: 'tourist', status: 'resolved', user: TOURIST }]));

    renderFriends();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load the application-level friend list.'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('tourist')).toBeInTheDocument();
    expect(cfApi.listFriends).toHaveBeenCalledTimes(2);
    expect(cfApi.listFriends).toHaveBeenLastCalledWith('test-account');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('test_friends_page_does_not_send_an_owner_handle_for_mutations', async () => {
    vi.mocked(localStorage.getItem).mockReturnValue('stale-handle');
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'existing_friend', status: 'unresolved' },
    ]));
    vi.mocked(cfApi.addFriend).mockResolvedValue({
      ownerHandle: 'owner-handle',
      friend: { handle: 'new_friend', status: 'unresolved' },
      count: 2,
      limit: 50,
    });
    vi.mocked(cfApi.removeFriend).mockResolvedValue({
      ownerHandle: 'owner-handle',
      friendHandle: 'existing_friend',
      count: 1,
      limit: 50,
    });

    renderFriends('owner-handle');
    await screen.findByText('existing_friend');

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Friend handle'), { target: { value: 'new_friend' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add friend' }));
      await Promise.resolve();
    });
    await screen.findByText('new_friend');
    expect(cfApi.addFriend).toHaveBeenCalledWith('test-account', 'new_friend');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove existing_friend' }));
      await Promise.resolve();
    });
    await waitFor(() => expect(cfApi.removeFriend).toHaveBeenCalledWith('test-account', 'existing_friend'));
    expect(localStorage.getItem).not.toHaveBeenCalled();
  });

  it('test_friends_page_discloses_friend_details_through_an_accessible_trigger', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));

    renderFriends();
    await screen.findByText('tourist');

    const trigger = screen.getByRole('button', { name: 'Show details for tourist' });
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const panelId = trigger.getAttribute('aria-controls');
    expect(panelId).toBeTruthy();

    fireEvent.click(trigger);

    const expandedTrigger = screen.getByRole('button', { name: 'Hide details for tourist' });
    expect(expandedTrigger).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByRole('region', { name: 'tourist' });
    expect(region.id).toBe(panelId);
    expect(expandedTrigger.nextElementSibling).toBe(region);
    expect(within(region).getByRole('heading', { name: 'tourist' })).toBeInTheDocument();
    expect(cfApi.getUserStats).not.toHaveBeenCalled();
  });

  it('test_friends_page_collapses_the_expanded_row_on_escape_and_restores_focus_to_the_trigger', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));

    const headerEscapeHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') (document.activeElement as HTMLElement | null)?.blur();
    };
    document.addEventListener('keydown', headerEscapeHandler);

    try {
      renderFriends();
      await screen.findByText('tourist');

      const trigger = screen.getByRole('button', { name: 'Show details for tourist' });
      fireEvent.click(trigger);
      const expandedTrigger = screen.getByRole('button', { name: 'Hide details for tourist' });
      expandedTrigger.focus();
      expect(expandedTrigger).toHaveFocus();

      fireEvent.keyDown(expandedTrigger, { key: 'Escape' });

      expect(expandedTrigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('region', { name: 'tourist' })).not.toBeInTheDocument();
      expect(expandedTrigger).toHaveFocus();
    } finally {
      document.removeEventListener('keydown', headerEscapeHandler);
    }
  });

  it('test_friends_page_exposes_the_collapsed_tracker_profile_action_only_for_resolved_friends', async () => {
    const onOpenProfile = vi.fn();
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
      { handle: 'missing_user', status: 'unresolved' },
    ]));

    renderFriends('owner-handle', onOpenProfile);
    await screen.findByText('tourist');

    const trigger = screen.getByRole('button', { name: 'Show details for tourist' });
    const profileAction = screen.getByRole('button', { name: 'Open tracker profile for tourist' });
    expect(profileAction.textContent).toBe('Open profile');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(profileAction);
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
    expect(onOpenProfile).toHaveBeenCalledWith('owner-handle', 'tourist');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    const unresolvedTrigger = screen.getByRole('button', { name: 'Show details for missing_user' });
    const unresolvedRow = unresolvedTrigger.closest('li');
    expect(unresolvedRow).not.toBeNull();
    if (!unresolvedRow) throw new Error('Expected an unresolved friend row');
    expect(
      within(unresolvedRow).queryByRole('button', { name: 'Open tracker profile for missing_user' })
    ).not.toBeInTheDocument();

    fireEvent.click(unresolvedTrigger);
    const unresolvedRegion = screen.getByRole('region', { name: 'missing_user' });
    expect(within(unresolvedRegion).queryByRole('button', { name: /Open tracker profile/ })).not.toBeInTheDocument();
    expect(within(unresolvedRegion).getByText('Profile unavailable on Codeforces')).toBeInTheDocument();
    expect(
      within(unresolvedRegion).getByText(
        'This handle no longer resolves on Codeforces. You can still remove it from your list.'
      )
    ).toBeInTheDocument();
  });

  it('test_friends_page_keeps_the_friend_row_free_of_nested_interactive_elements', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));

    renderFriends();
    await screen.findByText('tourist');

    const row = screen.getByRole('button', { name: 'Show details for tourist' }).closest('li');
    expect(row).not.toBeNull();
    if (!row) throw new Error('Expected a friend row');

    fireEvent.click(screen.getByRole('button', { name: 'Show details for tourist' }));

    const interactiveSelector = 'button, a[href], input, select, textarea';
    const interactiveElements = Array.from(row.querySelectorAll(interactiveSelector));
    expect(interactiveElements.length).toBeGreaterThan(1);
    for (const element of interactiveElements) {
      expect(element.querySelectorAll(interactiveSelector)).toHaveLength(0);
    }
  });

  it('test_friends_page_disables_other_statistics_controls_while_one_request_is_loading', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
      { handle: 'petya', status: 'resolved', user: PETYA },
    ]));

    let resolveStats: ((response: BackendUserStatsResponse) => void) | undefined;
    const statsPromise = new Promise<BackendUserStatsResponse>(resolve => {
      resolveStats = resolve;
    });
    vi.mocked(cfApi.getUserStats).mockReturnValue(statsPromise);

    renderFriends();
    await screen.findByText('tourist');
    await screen.findByText('petya');

    fireEvent.click(screen.getByRole('button', { name: 'Show details for tourist' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load tracker statistics' }));

    expect(cfApi.getUserStats).toHaveBeenCalledTimes(1);
    expect(cfApi.getUserStats).toHaveBeenCalledWith('tourist', expect.any(AbortSignal));
    expect(screen.getByRole('status')).toHaveTextContent('Loading tracker statistics...');

    fireEvent.click(screen.getByRole('button', { name: 'Show details for petya' }));
    const petyaLoadControl = screen.getByRole('button', { name: 'Load tracker statistics' });
    expect(petyaLoadControl).toBeDisabled();
    expect(screen.getByText("Another friend's statistics are loading.")).toBeInTheDocument();

    fireEvent.click(petyaLoadControl);
    expect(cfApi.getUserStats).toHaveBeenCalledTimes(1);

    await act(async () => {
      if (!resolveStats) throw new Error('Expected the statistics request to be pending');
      resolveStats(STATS_RESPONSE);
      await statsPromise;
    });
  });

  it('test_friends_page_blocks_a_new_statistics_target_for_the_cooldown_window', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
      { handle: 'petya', status: 'resolved', user: PETYA },
    ]));

    let rejectStats: ((error: Error) => void) | undefined;
    const statsPromise = new Promise<BackendUserStatsResponse>((_resolve, reject) => {
      rejectStats = reject;
    });
    const pendingStatsPromise = new Promise<BackendUserStatsResponse>(() => undefined);
    vi.mocked(cfApi.getUserStats)
      .mockReturnValueOnce(statsPromise)
      .mockReturnValue(pendingStatsPromise);

    renderFriends();
    await screen.findByText('tourist');
    await screen.findByText('petya');

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Show details for tourist' }));
      fireEvent.click(screen.getByRole('button', { name: 'Load tracker statistics' }));
      expect(cfApi.getUserStats).toHaveBeenCalledTimes(1);

      await act(async () => {
        if (!rejectStats) throw new Error('Expected the statistics request to be pending');
        rejectStats(new Error('Could not load tracker statistics.'));
        await statsPromise.catch(() => undefined);
        // Flushes the API client's then -> catch -> finally chain so its last state update lands inside this act scope.
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByRole('alert')).toHaveTextContent('Could not load tracker statistics.');
      const retryControl = screen.getByRole('button', { name: 'Retry tracker statistics' });
      expect(retryControl).toBeDisabled();
      expect(screen.getByText('Statistics can be loaded once every few seconds.')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Show details for petya' }));
      const petyaLoadControl = screen.getByRole('button', { name: 'Load tracker statistics' });
      expect(petyaLoadControl).toBeDisabled();
      expect(screen.getByText('Statistics can be loaded once every few seconds.')).toBeInTheDocument();
      expect(cfApi.getUserStats).toHaveBeenCalledTimes(1);

      await act(async () => {
        vi.advanceTimersByTime(6000);
      });

      expect(screen.getByRole('button', { name: 'Load tracker statistics' })).toBeEnabled();
      expect(screen.queryByText('Statistics can be loaded once every few seconds.')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Load tracker statistics' }));
      expect(cfApi.getUserStats).toHaveBeenCalledTimes(2);
      expect(cfApi.getUserStats).toHaveBeenLastCalledWith('petya', expect.any(AbortSignal));
    } finally {
      vi.useRealTimers();
    }
  });

  it('test_friends_page_applies_a_late_statistics_response_only_to_the_friend_that_requested_it', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
      { handle: 'petya', status: 'resolved', user: PETYA },
    ]));

    let resolveStats: ((response: BackendUserStatsResponse) => void) | undefined;
    const statsPromise = new Promise<BackendUserStatsResponse>(resolve => {
      resolveStats = resolve;
    });
    vi.mocked(cfApi.getUserStats).mockReturnValue(statsPromise);

    renderFriends();
    await screen.findByText('tourist');
    await screen.findByText('petya');

    fireEvent.click(screen.getByRole('button', { name: 'Show details for tourist' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load tracker statistics' }));

    fireEvent.click(screen.getByRole('button', { name: 'Show details for petya' }));

    await act(async () => {
      if (!resolveStats) throw new Error('Expected the statistics request to be pending');
      resolveStats(STATS_RESPONSE);
      await statsPromise;
      // Flushes the API client's then -> catch -> finally chain so its last state update lands inside this act scope.
      await Promise.resolve();
      await Promise.resolve();
    });

    const petyaRegion = screen.getByRole('region', { name: 'petya' });
    expect(within(petyaRegion).queryByText('Problems solved')).not.toBeInTheDocument();
    expect(within(petyaRegion).getByRole('button', { name: 'Load tracker statistics' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show details for tourist' }));
    const touristRegion = screen.getByRole('region', { name: 'tourist' });
    expect(within(touristRegion).getByText('Problems solved')).toBeInTheDocument();
  });

  it('test_friends_page_shows_a_failed_removal_inside_the_list_card', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
      { handle: 'petya', status: 'resolved', user: PETYA },
    ]));
    vi.mocked(cfApi.removeFriend).mockRejectedValue(
      new Error('This handle is not in the application-level friend list.')
    );

    renderFriends();
    await screen.findByText('petya');

    fireEvent.click(screen.getByRole('button', { name: 'Remove petya' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This handle is not in the application-level friend list.');

    const listSection = screen.getByRole('region', { name: 'Application-level friend list' });
    expect(listSection).toContainElement(alert);

    const addCard = closestCommonAncestor(
      screen.getByRole('button', { name: 'Add friend' }),
      screen.getByText('Add a friend')
    );
    expect(within(addCard).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('test_friends_page_hides_the_cooldown_notice_after_a_successful_statistics_load', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));

    let resolveStats: ((response: BackendUserStatsResponse) => void) | undefined;
    const statsPromise = new Promise<BackendUserStatsResponse>(resolve => {
      resolveStats = resolve;
    });
    vi.mocked(cfApi.getUserStats).mockReturnValue(statsPromise);

    renderFriends();
    await screen.findByText('tourist');

    fireEvent.click(screen.getByRole('button', { name: 'Show details for tourist' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load tracker statistics' }));

    expect(screen.getByText('Statistics can be loaded once every few seconds.')).toBeInTheDocument();

    await act(async () => {
      if (!resolveStats) throw new Error('Expected the statistics request to be pending');
      resolveStats(STATS_RESPONSE);
      await statsPromise;
      // Flushes the API client's then -> catch -> finally chain so its last state update lands inside this act scope.
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByText('Statistics can be loaded once every few seconds.')).not.toBeInTheDocument();
  });

  it('test_friends_page_moves_focus_to_the_next_row_after_removing_the_focused_row', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
      { handle: 'petya', status: 'resolved', user: PETYA },
      { handle: 'mike', status: 'unresolved' },
    ]));
    vi.mocked(cfApi.removeFriend).mockResolvedValue({
      ownerHandle: 'tourist',
      friendHandle: 'petya',
      count: 2,
      limit: 50,
    });

    renderFriends();
    await screen.findByText('petya');

    const removeButton = screen.getByRole('button', { name: 'Remove petya' });
    removeButton.focus();
    expect(removeButton).toHaveFocus();

    await act(async () => {
      fireEvent.click(removeButton);
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.queryByText('petya')).not.toBeInTheDocument());

    const remainingRows = screen.getAllByRole('listitem');
    expect(remainingRows).toHaveLength(2);
    const nextTrigger = remainingRows[1].querySelector<HTMLButtonElement>('button[aria-controls]');
    if (!nextTrigger) throw new Error('Expected the next row to expose a details trigger');
    expect(nextTrigger).toHaveFocus();
  });

  it('test_friends_page_moves_focus_to_the_handle_input_after_removing_the_last_friend', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));
    vi.mocked(cfApi.removeFriend).mockResolvedValue({
      ownerHandle: 'tourist',
      friendHandle: 'tourist',
      count: 0,
      limit: 50,
    });

    renderFriends();
    await screen.findByText('tourist');

    const removeButton = screen.getByRole('button', { name: 'Remove tourist' });
    removeButton.focus();

    await act(async () => {
      fireEvent.click(removeButton);
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.queryAllByRole('listitem')).toHaveLength(0));

    expect(screen.getByLabelText('Friend handle')).toHaveFocus();
  });

  it('test_friends_page_cancels_a_loading_statistics_request_without_showing_an_error', async () => {
    vi.mocked(cfApi.listFriends).mockResolvedValue(listResponse([
      { handle: 'tourist', status: 'resolved', user: TOURIST },
    ]));
    vi.mocked(cfApi.getUserStats).mockImplementation(
      (_handle: string, signal?: AbortSignal) =>
        new Promise<BackendUserStatsResponse>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        })
    );

    renderFriends();
    await screen.findByText('tourist');

    fireEvent.click(screen.getByRole('button', { name: 'Show details for tourist' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load tracker statistics' }));

    expect(cfApi.getUserStats).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel statistics loading for tourist' }));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Statistics loading cancelled.')
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel statistics loading for tourist' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load tracker statistics' })).toBeInTheDocument();
    expect(cfApi.getUserStats).toHaveBeenCalledTimes(1);
  });

  it('test_friends_page_hardens_the_friend_handle_input_for_mobile_keyboards', async () => {
    renderFriends();
    await screen.findByText('No friends in this application-level list.');

    const input = screen.getByLabelText('Friend handle');
    expect(input).toHaveAttribute('name', 'cf-friend-handle');
    expect(input).toHaveAttribute('inputmode', 'text');
    expect(input).toHaveAttribute('autocapitalize', 'none');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
  });
});
