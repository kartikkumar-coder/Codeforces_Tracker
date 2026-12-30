import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WeeklyDashboard } from '@/features/practice/components/WeeklyDashboard';
import { weeklyDashboard, localWeek } from '@/features/practice/model/weeklyDashboard';
import { contestStorageKey, createContestSession, parseContestStore } from '@/features/practice/model/contestTraining';
import { emptyTrainingState } from '@/features/practice/model/trainingStore';
import { createReview } from '@/features/practice/model/reviewScheduler';
import type { CFContest, CFSubmission } from '@/shared/types';

const api = vi.hoisted(() => ({ getContestCatalog: vi.fn() }));
vi.mock('@/shared/api/api', () => ({ cfApi: api }));

const monday = new Date(2026, 11, 21, 0).getTime();
const now = new Date(2026, 11, 23, 12).getTime();
const problem = { contestId: 123, index: 'A', name: 'Example', rating: 1200, type: 'PROGRAMMING', tags: [] };
const submission = (id: number, time: number, verdict: string, index = 'A'): CFSubmission => ({
  id, contestId: 123, creationTimeSeconds: Math.floor(time / 1000), relativeTimeSeconds: 0,
  problem: { ...problem, index }, author: { contestId: 123, members: [{ handle: 'learner' }] },
  programmingLanguage: 'C++17', verdict, testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0,
});
const contest = (id: number, start: number, phase = 'BEFORE'): CFContest => ({
  id, name: 'Contest ' + id, phase, type: 'CF', frozen: false, durationSeconds: 7200,
  startTimeSeconds: Math.floor(start / 1000), relativeTimeSeconds: 0,
});

const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe('weekly dashboard', () => {
  it.each(['visible', 'requested'] as const)('loads the schedule only when %s', async trigger => {
    let notify: IntersectionObserverCallback = () => {};
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { notify = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    api.getContestCatalog.mockResolvedValue({ contests: [contest(1, now + 1000)], stale: false });
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(<QueryClientProvider client={client}>
      <WeeklyDashboard accountId={null} handle="" training={emptyTrainingState()} goal={null}
        submissions={null} historyQuality="unavailable" />
    </QueryClientProvider>);
    expect(observe).toHaveBeenCalledOnce();
    expect(api.getContestCatalog).not.toHaveBeenCalled();
    if (trigger === 'visible') {
      act(() => notify([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(api.getContestCatalog).not.toHaveBeenCalled();
      act(() => notify([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Load upcoming contests' }));
    }
    await screen.findByText(/Contest 1/);
    expect(api.getContestCatalog).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalled();
    view.unmount();
    client.clear();
  });

  it('labels stale schedules and replaces them after an explicit retry', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    api.getContestCatalog.mockResolvedValueOnce({ contests: [contest(1, now + 1000)], stale: true })
      .mockResolvedValueOnce({ contests: [contest(2, now + 2000)], stale: false });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}>
      <WeeklyDashboard accountId={null} handle="" training={emptyTrainingState()} goal={null}
        submissions={null} historyQuality="unavailable" />
    </QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load upcoming contests' }));
    expect(await screen.findByText(/contest schedule may be out of date/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry schedule' }));
    await screen.findByText(/Contest 2/);
    expect(screen.queryByText(/contest schedule may be out of date/i)).toBeNull();
    expect(screen.queryByText(/Contest 1/)).toBeNull();
  });

  it('offers an explicit reflection action without changing the goal or writing a journal automatically', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    api.getContestCatalog.mockResolvedValue({ contests: [], stale: false });
    const training = emptyTrainingState();
    training.journal = [{ id: 'one', topicId: 'graphs', category: 'Approach',
      note: 'Private note', resolved: false, createdAt: now, updatedAt: now }];
    const onOpen = vi.fn();
    const onBegin = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}>
      <WeeklyDashboard accountId={null} handle="" training={training} goal={null}
        submissions={null} historyQuality="unavailable" onOpenReflectionTopic={onOpen} onBeginReflection={onBegin} />
    </QueryClientProvider>);
    expect(screen.getByText(/open approach journal entry/i)).toBeTruthy();
    expect(screen.queryByText('Private note')).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Review Graph traversal' }));
    expect(onOpen).toHaveBeenCalledWith('graphs');
    fireEvent.click(screen.getByRole('button', { name: 'Write in the mistake journal' }));
    expect(onBegin).toHaveBeenCalledWith('graphs', undefined);
    expect(training.journal).toHaveLength(1);
  });

  it('keeps rest days neutral and suppresses suggestions from stale history', () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    api.getContestCatalog.mockResolvedValue({ contests: [], stale: false });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}>
      <WeeklyDashboard accountId={null} handle="" training={emptyTrainingState()} goal={null}
        submissions={[submission(1, now, 'WRONG_ANSWER')]} historyQuality="stale" />
    </QueryClientProvider>);
    expect(screen.getByText(/Rest days are fine/)).toBeTruthy();
  });

  it('uses a local Monday boundary, deduplicates judged IDs and accepted problems, and excludes future/pending data', () => {
    expect(localWeek(now).start).toBe(monday);
    const training = emptyTrainingState();
    const paused = { ...createReview({ ...problem, index: 'C' }, 'implementation', 'manual', monday), pausedAt: monday };
    training.cards = [createReview(problem, 'implementation', 'accepted', monday - 2 * 86400000),
      createReview({ ...problem, index: 'B' }, 'implementation', 'manual', now + 10 * 86400000), paused];
    const session = createContestSession('one', 123, 'Round', 30, [{ problem, topicId: null }], monday - 60_000)!;
    const overlapping = { ...session, id: 'two', segments: [{ start: monday, end: monday + 120_000 }] };
    const view = weeklyDashboard({ now, training, sessions: [session, overlapping], contests: [
      contest(1, now + 1000), contest(2, now - 1000), contest(3, now + 9 * 86400000), contest(4, now + 1000, 'FINISHED'),
    ], submissions: [submission(1, monday - 1000, 'OK'), submission(2, monday, 'WRONG_ANSWER'),
      submission(2, monday, 'WRONG_ANSWER'), submission(3, now - 1000, 'OK'), submission(4, now, 'OK'),
      submission(5, now, 'TESTING', 'B'), submission(6, now + 1000, 'OK', 'C')] });
    expect(view.judged).toHaveLength(3);
    expect(view.accepted).toBe(1);
    expect(view.days.map(day => day.submissions)).toEqual([1, 0, 2, 0, 0, 0, 0]);
    expect(view.reviews).toHaveLength(1);
    expect(view.upcoming.map(c => c.id)).toEqual([1]);
    // A timer left running past its limit contributes only its configured duration.
    expect(view.timedMs).toBe(29 * 60_000);
  });

  it('shows incomplete history, retries contest failures and isolates local sessions on profile switches', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    api.getContestCatalog.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ contests: [contest(1, now + 1000)], stale: false });
    const session = createContestSession('one', 123, 'Private round', 30, [{ problem, topicId: null }], now)!;
    expect(session).not.toBeNull();
    expect(parseContestStore({ version: 1, sessions: [session] })).not.toBeNull();
    window.localStorage.setItem(contestStorageKey('a', 'alpha'), JSON.stringify({ version: 1, sessions: [session] }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const props = { accountId: 'a', handle: 'alpha', training: emptyTrainingState(), goal: null,
      submissions: [submission(1, now, 'OK')], historyQuality: 'partial' as const };
    const renderDashboard = (accountId: string, handle: string) => <QueryClientProvider client={client}>
      <WeeklyDashboard {...props} accountId={accountId} handle={handle} />
    </QueryClientProvider>;
    const rendered = render(renderDashboard('a', 'alpha'));
    expect(screen.getByText('Private round · running')).toBeTruthy();
    expect(screen.getByText(/History is partial/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load upcoming contests' }));
    await screen.findByText(/Upcoming contests unavailable/);
    screen.getByRole('button', { name: 'Retry' }).click();
    await screen.findByText(/Contest 1/);
    rendered.rerender(renderDashboard('b', 'beta'));
    await waitFor(() => expect(screen.queryByText(/Private round/)).toBeNull());
    expect(screen.getByText('No active local contest session.')).toBeTruthy();
  });

  it('reveals and focuses a collapsed section from its dashboard link', async () => {
    api.getContestCatalog.mockResolvedValue({ contests: [], stale: false });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}>
      <WeeklyDashboard accountId={null} handle="" training={emptyTrainingState()} goal={null}
        submissions={null} historyQuality="unavailable" />
      <details><summary>Goals</summary><h2 id="goal-path-title">Goal settings</h2></details>
    </QueryClientProvider>);
    fireEvent.click(screen.getByRole('link', { name: 'Manage learning goal' }));
    expect(screen.getByText('Goals').closest('details')?.open).toBe(true);
    expect(document.activeElement?.id).toBe('goal-path-title');
    window.history.replaceState(window.history.state, '', '/');
  });
});
