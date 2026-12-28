import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@/testing/setup';
import { UpcomingOpportunityDeadlines } from '@/features/practice/components/UpcomingOpportunityDeadlines';
import { WeeklyDashboard } from '@/features/practice/components/WeeklyDashboard';
import { createOpportunity, opportunityStorageKey, type Opportunity } from '@/features/practice/model/opportunityPlanner';
import { emptyTrainingState } from '@/features/practice/model/trainingStore';
import { cfApi } from '@/shared/api/api';

const now = new Date(2028, 1, 29, 12).getTime();
const key = opportunityStorageKey('account-a', 'Learner');
const otherKey = opportunityStorageKey('account-b', 'Learner');
const storage = new Map<string, string>();
const plan = (id: string, deadline: string): Opportunity => createOpportunity(id, id, `https://devpost.com/${encodeURIComponent(id)}`, deadline)!;
const save = (scope: string, opportunities: Opportunity[]) => storage.set(scope, JSON.stringify({ version: 1, opportunities }));

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(name => storage.get(name) ?? null);
  vi.spyOn(cfApi, 'getContestCatalog').mockResolvedValue({ contests: [], stale: false });
});
afterEach(() => { vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

describe('upcoming opportunity deadlines', () => {
  it('sorts and expires exact deadlines by instant across offset and date boundaries', () => {
    const earlier = { ...plan('Earlier', '2028-03-01'), deadlineTime: '00:15', deadlineUtcOffset: '+05:30' };
    const later = { ...plan('Later', '2028-02-29'), deadlineTime: '23:30', deadlineUtcOffset: '-08:00' };
    save(key, [later, earlier]);
    const view = render(<UpcomingOpportunityDeadlines accountId="account-a" handle="Learner" now={Date.UTC(2028, 1, 29, 18)} />);
    const list = screen.getByRole('list', { name: 'Upcoming competition deadlines' });
    expect(within(list).getAllByRole('listitem').map(row => row.querySelector('span')?.textContent)).toEqual(['Earlier', 'Later']);
    expect(list.querySelector('time')).toHaveAttribute('datetime', '2028-02-29T18:45:00.000Z');
    view.rerender(<UpcomingOpportunityDeadlines accountId="account-a" handle="Learner" now={Date.UTC(2028, 1, 29, 19)} />);
    expect(screen.queryByText('Earlier')).not.toBeInTheDocument();
    expect(screen.getByText('Later')).toBeVisible();
  });

  it('sorts today and future dates and excludes submitted, past and undated plans', () => {
    save(key, [plan('Later', '2028-03-10'), plan('Past', '2028-02-28'), plan('Today', '2028-02-29'),
      { ...plan('Submitted', '2028-03-01'), steps: ['submission'] }, plan('Undated', ''), plan('Soon', '2028-03-01')]);
    const { rerender } = render(<UpcomingOpportunityDeadlines accountId="account-a" handle="Learner" now={now} />);
    const list = screen.getByRole('list', { name: 'Upcoming competition deadlines' });
    expect(within(list).getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'TodayToday · 2028-02-29', 'Soon2028-03-01', 'Later2028-03-10',
    ]);
    rerender(<UpcomingOpportunityDeadlines accountId="account-a" handle="Learner" now={new Date(2028, 2, 1, 0).getTime()} />);
    expect(screen.queryByText('Today')).not.toBeInTheDocument();
    expect(screen.getByText('Soon')).toBeVisible();
  });

  it('isolates profiles and refreshes on storage and same-tab planner changes', () => {
    save(key, [plan('Private A', '2028-03-01')]);
    save(otherKey, [plan('Private B', '2028-03-02')]);
    const view = render(<UpcomingOpportunityDeadlines accountId="account-a" handle="Learner" now={now} />);
    expect(screen.getByText('Private A')).toBeVisible();
    view.rerender(<UpcomingOpportunityDeadlines accountId="account-b" handle="Learner" now={now} />);
    expect(screen.queryByText('Private A')).not.toBeInTheDocument();
    expect(screen.getByText('Private B')).toBeVisible();
    save(otherKey, [{ ...plan('Private B', '2028-03-02'), steps: ['submission'] }]);
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: otherKey })));
    expect(screen.queryByRole('heading', { name: 'Upcoming competition deadlines' })).not.toBeInTheDocument();
    save(otherKey, [plan('New plan', '2028-03-03')]);
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:opportunities-changed', { detail: otherKey })));
    expect(screen.getByText('New plan')).toBeVisible();
    storage.set(otherKey, '{broken');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: otherKey })));
    expect(screen.queryByText('New plan')).not.toBeInTheDocument();
  });

  it('reveals and focuses the planner from the summary and a direct hash', async () => {
    save(key, [plan('Contest', '2028-03-01')]);
    const view = render(<>
      <UpcomingOpportunityDeadlines accountId="account-a" handle="Learner" now={now} />
      <WeeklyDashboard accountId="account-a" handle="Learner" training={emptyTrainingState()} goal={null}
        submissions={[]} historyQuality="complete" />
      <details><summary>Tools</summary><h3 id="opportunity-planner-title" tabIndex={-1}>Competition opportunities</h3></details>
    </>);
    const heading = screen.getByRole('heading', { name: 'Competition opportunities', hidden: true });
    expect(heading.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(screen.getByRole('link', { name: 'Open competition planner' }));
    expect(heading.closest('details')).toHaveAttribute('open');
    expect(heading).toHaveFocus();
    expect(window.location.hash).toBe('#opportunity-planner-title');
    view.unmount();
    render(<>
      <WeeklyDashboard accountId="account-a" handle="Learner" training={emptyTrainingState()} goal={null}
        submissions={[]} historyQuality="complete" />
      <details><summary>Tools</summary><h3 id="opportunity-planner-title" tabIndex={-1}>Competition opportunities</h3></details>
    </>);
    expect(screen.getByRole('heading', { name: 'Competition opportunities' })).toHaveFocus();
  });
});
