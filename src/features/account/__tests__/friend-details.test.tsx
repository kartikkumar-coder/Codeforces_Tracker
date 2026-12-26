import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/testing/setup';
import { FriendDetails, type FriendStatsState } from '@/features/account/components/FriendDetails';
import { FriendRow } from '@/features/account/components/FriendRow';
import { cfApi } from '@/shared/api/api';
import type { BackendUserStatsResponse, CFUser, FriendListEntry } from '@/shared/types';

vi.mock('@/shared/api/api', () => ({
  cfApi: {
    getUserStats: vi.fn(),
  },
}));

const RESOLVED_USER: CFUser = {
  handle: 'tourist',
  contribution: 12,
  rank: 'specialist',
  rating: 1500,
  maxRank: 'master',
  maxRating: 2100,
  lastOnlineTimeSeconds: 1767222000,
  registrationTimeSeconds: 1400068800,
  friendOfCount: 42,
  avatar: 'https://example.com/tourist.png',
  country: 'Finland',
  city: 'Helsinki',
  organization: 'Example Org',
};

const RESOLVED_FRIEND: FriendListEntry = { handle: 'tourist', status: 'resolved', user: RESOLVED_USER };
const UNRESOLVED_FRIEND: FriendListEntry = { handle: 'missing_user', status: 'unresolved' };

const STATS_RESPONSE: BackendUserStatsResponse = {
  handle: 'tourist',
  user: RESOLVED_USER,
  rating_history: [],
  stats: {
    total_submissions: 321,
    problems_solved: 210,
    problems_attempted: 275,
    current_rating: 1500,
    max_rating: 2100,
    current_rank: 'specialist',
    max_rank: 'master',
    verdict_distribution: [],
    top_tags: [['math', 7]],
    languages: [['C++', 9]],
  },
  heatmap: [],
};

const PROFILE_FIELDS: ReadonlyArray<readonly [string, string]> = [
  ['Rank', 'specialist'],
  ['Max rank', 'master'],
  ['Rating', '1,500'],
  ['Max rating', '2,100'],
  ['Contribution', '+12'],
  ['Country', 'Finland'],
  ['City', 'Helsinki'],
  ['Organization', 'Example Org'],
  ['Last online on Codeforces', '1h ago'],
  ['Registered', 'May 14, 2014'],
  ['Codeforces friend count', 'Friend of 42 users'],
];

function detailsElement(
  friend: FriendListEntry,
  stats: FriendStatsState,
  onLoadStats: () => void,
  onRetryStats: () => void,
  statsDisabledReason: string | null = null
) {
  return (
    <FriendDetails
      friend={friend}
      panelId={`panel-${friend.handle}`}
      headingId={`heading-${friend.handle}`}
      stats={stats}
      onLoadStats={onLoadStats}
      onRetryStats={onRetryStats}
      statsDisabledReason={statsDisabledReason}
    />
  );
}

describe('FriendDetails', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('test_friend_details_renders_every_codeforces_profile_field', () => {
    renderWithProviders(detailsElement(RESOLVED_FRIEND, { status: 'idle' }, vi.fn(), vi.fn()));

    const region = screen.getByRole('region');
    expect(within(region).getByRole('heading', { name: 'tourist' })).toBeInTheDocument();

    for (const [label, value] of PROFILE_FIELDS) {
      const term = within(region).getByText(label);
      expect(term.tagName).toBe('DT');
      expect(term.nextElementSibling?.textContent).toBe(value);
    }

    expect(within(region).queryByRole('button', { name: 'Open tracker profile for tourist' })).not.toBeInTheDocument();
    const codeforcesLink = within(region).getByRole('link', { name: 'Open tourist on Codeforces' });
    expect(codeforcesLink).toHaveAttribute('href', 'https://codeforces.com/profile/tourist');
    expect(codeforcesLink).toHaveAttribute('target', '_blank');
    expect(codeforcesLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('test_friend_row_exposes_one_tracker_profile_action_before_expanding', () => {
    const onExpandedChange = vi.fn();
    const onOpenProfile = vi.fn();

    renderWithProviders(
      <FriendRow
        friend={RESOLVED_FRIEND}
        disabled={false}
        expanded={false}
        onExpandedChange={onExpandedChange}
        onRemove={vi.fn()}
        onOpenProfile={onOpenProfile}
        stats={{ status: 'idle' }}
        onLoadStats={vi.fn()}
        onRetryStats={vi.fn()}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Show details for tourist' });
    const profileAction = screen.getByRole('button', { name: 'Open tracker profile for tourist' });
    const removeAction = screen.getByRole('button', { name: 'Remove tourist' });
    const row = trigger.closest('li');

    expect(row).not.toBeNull();
    expect(screen.queryByRole('region', { name: 'tourist' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Open tracker profile for tourist' })).toHaveLength(1);
    expect(profileAction.textContent).toBe('Open profile');
    expect(profileAction.parentElement).toBe(row);
    expect(trigger.parentElement).toBe(row);
    expect(removeAction.parentElement).toBe(row);
    expect(trigger.contains(profileAction)).toBe(false);
    expect(removeAction.contains(profileAction)).toBe(false);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(profileAction);

    expect(onOpenProfile).toHaveBeenCalledTimes(1);
    expect(onOpenProfile).toHaveBeenCalledWith(RESOLVED_FRIEND);
    expect(onExpandedChange).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('test_friend_details_renders_without_issuing_a_network_request', () => {
    renderWithProviders(detailsElement(RESOLVED_FRIEND, { status: 'idle' }, vi.fn(), vi.fn()));

    expect(cfApi.getUserStats).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('test_friend_details_shows_the_unavailable_state_without_profile_action_or_fabricated_values', () => {
    renderWithProviders(detailsElement(UNRESOLVED_FRIEND, { status: 'idle' }, vi.fn(), vi.fn()));

    const region = screen.getByRole('region');
    expect(within(region).getByText('Profile unavailable on Codeforces')).toBeInTheDocument();
    expect(
      within(region).getByText('This handle no longer resolves on Codeforces. You can still remove it from your list.')
    ).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: /Open tracker profile/ })).not.toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: /tracker statistics/ })).not.toBeInTheDocument();
    expect(within(region).queryByText('Rank')).not.toBeInTheDocument();
    expect(within(region).queryByText('Rating')).not.toBeInTheDocument();
    expect(within(region).queryByText('newbie')).not.toBeInTheDocument();
    expect(within(region).queryByText('0')).not.toBeInTheDocument();
  });

  it('test_friend_details_loads_statistics_on_opt_in_and_keeps_the_base_fields_visible', () => {
    const onLoadStats = vi.fn();
    const onRetryStats = vi.fn();
    const { rerender } = renderWithProviders(
      detailsElement(RESOLVED_FRIEND, { status: 'idle' }, onLoadStats, onRetryStats)
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load tracker statistics' }));
    expect(onLoadStats).toHaveBeenCalledTimes(1);

    rerender(detailsElement(RESOLVED_FRIEND, { status: 'loading' }, onLoadStats, onRetryStats));
    expect(screen.getByRole('status')).toHaveTextContent('Loading tracker statistics...');
    expect(screen.getByText('Rank')).toBeInTheDocument();
    expect(screen.getByText('specialist')).toBeInTheDocument();

    rerender(detailsElement(RESOLVED_FRIEND, { status: 'loaded', data: STATS_RESPONSE }, onLoadStats, onRetryStats));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Problems solved')).toBeInTheDocument();
    expect(screen.getByText('210')).toBeInTheDocument();
    expect(screen.getByText('Problems attempted')).toBeInTheDocument();
    expect(screen.getByText('275')).toBeInTheDocument();
    expect(screen.getByText('Submissions')).toBeInTheDocument();
    expect(screen.getByText('321')).toBeInTheDocument();
    expect(screen.getByText('Top tags')).toBeInTheDocument();
    expect(screen.getByText('math')).toBeInTheDocument();
    expect(screen.getByText('Languages')).toBeInTheDocument();
    expect(screen.getByText('C++')).toBeInTheDocument();
    expect(screen.getByText('Rank')).toBeInTheDocument();
  });

  it('test_friend_details_reports_a_statistics_error_and_allows_a_retry', () => {
    const onLoadStats = vi.fn();
    const onRetryStats = vi.fn();
    const { rerender } = renderWithProviders(
      detailsElement(RESOLVED_FRIEND, { status: 'idle' }, onLoadStats, onRetryStats)
    );

    rerender(
      detailsElement(RESOLVED_FRIEND, { status: 'error', error: 'Could not load tracker statistics.' }, onLoadStats, onRetryStats)
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load tracker statistics.');
    expect(screen.getByText('Rank')).toBeInTheDocument();
    expect(screen.getByText('specialist')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry tracker statistics' }));
    expect(onRetryStats).toHaveBeenCalledTimes(1);

    rerender(detailsElement(RESOLVED_FRIEND, { status: 'loaded', data: STATS_RESPONSE }, onLoadStats, onRetryStats));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Problems solved')).toBeInTheDocument();
  });

  it('test_friend_details_disables_the_statistics_control_when_the_page_blocks_it', () => {
    renderWithProviders(
      detailsElement(
        RESOLVED_FRIEND,
        { status: 'idle' },
        vi.fn(),
        vi.fn(),
        "Another friend's statistics are loading."
      )
    );

    expect(screen.getByRole('button', { name: 'Load tracker statistics' })).toBeDisabled();
    expect(screen.getByText("Another friend's statistics are loading.")).toBeInTheDocument();
  });

  it('test_friend_row_disclosure_keeps_its_accessible_name_and_removes_duplicate_unavailable_copy', () => {
    const rowElement = (expanded: boolean) => (
      <FriendRow
        friend={UNRESOLVED_FRIEND}
        disabled={false}
        expanded={expanded}
        onExpandedChange={vi.fn()}
        onRemove={vi.fn()}
        onOpenProfile={vi.fn()}
        stats={{ status: 'idle' }}
        onLoadStats={vi.fn()}
        onRetryStats={vi.fn()}
      />
    );
    const rowLevelUnavailableCopy = (row: HTMLElement | null) =>
      Array.from(row?.querySelectorAll('p') ?? []).find(
        paragraph =>
          paragraph.textContent === 'Profile unavailable on Codeforces' &&
          paragraph.closest('[role="region"]') === null
      );

    const { rerender } = renderWithProviders(rowElement(false));
    const collapsedTrigger = screen.getByRole('button', { name: 'Show details for missing_user' });
    const collapsedRow = collapsedTrigger.closest('li');

    expect(collapsedTrigger.textContent).toBe('missing_user');
    expect(collapsedTrigger.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(rowLevelUnavailableCopy(collapsedRow)).toBeDefined();

    rerender(rowElement(true));
    const expandedTrigger = screen.getByRole('button', { name: 'Hide details for missing_user' });
    const expandedRow = expandedTrigger.closest('li');

    expect(expandedTrigger).toHaveAccessibleName('Hide details for missing_user');
    expect(expandedTrigger.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(rowLevelUnavailableCopy(expandedRow)).toBeUndefined();
  });
});
