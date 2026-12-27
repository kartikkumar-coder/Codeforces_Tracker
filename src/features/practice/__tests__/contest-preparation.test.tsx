import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@/testing/setup';
import { ContestPreparation } from '@/features/practice/components/ContestPreparation';
import { contestStorageKey, transitionContest, type ContestStore } from '@/features/practice/model/contestTraining';
import { cfApi } from '@/shared/api/api';
import type { CFContest, CFProblem, CFSubmission } from '@/shared/types';

const contest: CFContest = { id: 2000, name: 'Round 2000', type: 'CF', phase: 'FINISHED', frozen: false,
  durationSeconds: 7200, startTimeSeconds: 100, relativeTimeSeconds: 0 };
const problems: CFProblem[] = ['A', 'B'].map(index => ({ contestId: 2000, index, name: 'Problem ' + index,
  type: 'PROGRAMMING', rating: 1200, tags: ['implementation'] }));
const storage = new Map<string, string>();
const review = vi.fn();
const log = vi.fn();
const refresh = vi.fn<() => Promise<boolean>>();
let now: number;
const props = { accountId: 'account', handle: 'learner', problems, problemsLoading: false, problemsFailed: false,
  submissions: null as CFSubmission[] | null, submissionsLoading: false, canLoadOlder: false, reviewKeys: new Set<string>(),
  onReview: review, onLog: log, onRefreshHistory: refresh };

function submission(id: number, index: string, second: number, verdict: string): CFSubmission {
  return { id, contestId: 2000, creationTimeSeconds: second, relativeTimeSeconds: 0,
    problem: problems.find(p => p.index === index)!, author: { contestId: 2000, members: [{ handle: 'learner' }] },
    programmingLanguage: 'C++17', verdict, testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 };
}

beforeEach(() => {
  storage.clear(); now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
  vi.spyOn(cfApi, 'getContestCatalog').mockResolvedValue({ contests: [contest], stale: false });
  review.mockClear(); log.mockClear(); refresh.mockReset().mockResolvedValue(false);
});
afterEach(() => { vi.restoreAllMocks(); });

async function start() {
  fireEvent.click(screen.getByRole('button', { name: 'Set up timed practice' }));
  const select = await screen.findByLabelText('Past contest');
  fireEvent.change(select, { target: { value: '2000' } });
  fireEvent.change(screen.getByLabelText('Time limit'), { target: { value: '30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start timed session' }));
}

describe('contest preparation', () => {
  it('labels cached contest details and retries them without losing setup', async () => {
    vi.mocked(cfApi.getContestCatalog)
      .mockResolvedValueOnce({ contests: [contest], stale: true })
      .mockResolvedValueOnce({ contests: [contest], stale: false });
    render(<ContestPreparation {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set up timed practice' }));
    expect(await screen.findByText(/contest list may be out of date/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Past contest'), { target: { value: '2000' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry contests' })); });
    await screen.findByRole('button', { name: 'Start timed session' });
    expect(screen.getByLabelText('Past contest')).toHaveValue('2000');
    await vi.waitFor(() => expect(screen.queryByText(/contest list may be out of date/i)).not.toBeInTheDocument());
  });

  it('records explicit problem time, checkpoints and strategy review locally', async () => {
    render(<ContestPreparation {...props} />);
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Track time on A' }));
    now += 60_000;
    fireEvent.click(screen.getByRole('button', { name: 'Track time on B' }));
    now += 900_000;
    act(() => window.dispatchEvent(new Event('focus')));
    expect(screen.getByText(/Time checkpoint reached/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge checkpoint' }));
    expect(screen.queryByText(/Time checkpoint reached/)).not.toBeInTheDocument();
    now += 60_000;
    fireEvent.click(screen.getByRole('button', { name: 'Finish session' }));
    expect(screen.getByRole('heading', { name: 'Strategy review' })).toBeInTheDocument();
    expect(screen.getByText(/2000\/A · 00:01:00 tracked/)).toBeInTheDocument();
    expect(screen.getByText(/2000\/B · 00:16:00 tracked/)).toBeInTheDocument();
  });

  it('starts, pauses, recovers, finishes and routes upsolving to existing training flows', async () => {
    const { unmount } = render(<ContestPreparation {...props} />);
    await start();
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent('00:30:00');
    now += 60_000;
    fireEvent.click(screen.getByRole('button', { name: 'Pause timer' }));
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent('00:29:00');
    unmount(); now += 600_000;
    render(<ContestPreparation {...props} />);
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent('00:29:00');
    fireEvent.click(screen.getByRole('button', { name: 'Resume timer' }));
    now += 30_000;
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark solved locally' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Finish session' }));
    expect(screen.getByRole('heading', { name: 'Upsolving review' })).toBeInTheDocument();
    expect(screen.getByText(/1 self-reported during session/)).toBeInTheDocument();
    const remaining = screen.getByRole('link', { name: /B · Problem B/ }).closest('li')!;
    fireEvent.change(within(remaining).getByLabelText('Review topic for B'), { target: { value: 'binary-search' } });
    fireEvent.click(within(remaining).getByRole('button', { name: 'Add to review schedule' }));
    fireEvent.click(within(remaining).getByRole('button', { name: 'Log in mistake journal' }));
    expect(review).toHaveBeenCalledWith(expect.objectContaining({ index: 'B' }), 'binary-search');
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ index: 'B' }), 'binary-search');
    fireEvent.click(within(remaining).getByRole('button', { name: 'Mark upsolved locally' }));
    expect(within(remaining).getByText('Self-reported upsolved')).toBeInTheDocument();
    expect(storage.has(contestStorageKey('account', 'learner'))).toBe(true);
  });

  it('expires after a suspended tab and reports failed refresh without claiming solved', async () => {
    render(<ContestPreparation {...props} />);
    await start();
    now += 2_000_000;
    act(() => window.dispatchEvent(new Event('focus')));
    expect(await screen.findByRole('heading', { name: 'Upsolving review' })).toBeInTheDocument();
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent('00:00:00');
    expect(screen.getByText(/history is unavailable, stale or incomplete/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh submission history' }));
    expect(await screen.findByText(/could not be refreshed/)).toBeInTheDocument();
  });

  it('leaves unreadable storage untouched and retries after it becomes available', () => {
    const key = contestStorageKey('account', 'learner');
    storage.set(key, '{broken');
    render(<ContestPreparation {...props} />);
    expect(screen.getByRole('alert')).toHaveTextContent('left untouched');
    expect(screen.getByRole('button', { name: 'Set up timed practice' })).toBeDisabled();
    expect(storage.get(key)).toBe('{broken');
    storage.delete(key);
    fireEvent.click(screen.getByRole('button', { name: 'Retry storage' }));
    expect(screen.getByRole('button', { name: 'Set up timed practice' })).toBeEnabled();
  });

  it('keeps judged results separate from upsolving and warns about stale history', async () => {
    const { rerender } = render(<ContestPreparation {...props} />);
    await start();
    now += 10_000;
    rerender(<ContestPreparation {...props} historyStale submissions={[submission(1, 'A', 1001, 'OK'), submission(1, 'A', 1001, 'OK')]} />);
    expect(screen.getByText(/1 judged during session/)).toBeInTheDocument();
    expect(screen.getByText(/history is unavailable, stale or incomplete/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Finish session' }));
    now += 10_000;
    rerender(<ContestPreparation {...props} submissions={[submission(2, 'B', 1015, 'OK')]} />);
    expect(screen.getByText('Judged during session')).toBeInTheDocument();
    expect(screen.getByText('Judged after session')).toBeInTheDocument();
    expect(screen.getByText(/1 judged during session/)).toBeInTheDocument();
  });

  it('stops observation retries after a storage failure and recovers explicitly', async () => {
    const { rerender } = render(<ContestPreparation {...props} />);
    await start();
    now += 10_000;
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new Error('storage full'); });
    const observed = [submission(1, 'A', 1001, 'OK')];
    rerender(<ContestPreparation {...props} submissions={observed} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
    fireEvent.click(screen.getByRole('button', { name: 'Retry storage' }));
    expect(await screen.findByText(/1 judged during session/)).toBeInTheDocument();
  });

  it('does not overwrite a timer changed in another tab before the storage event arrives', async () => {
    render(<ContestPreparation {...props} />);
    await start();
    const key = contestStorageKey('account', 'learner');
    const saved = JSON.parse(storage.get(key)!) as ContestStore;
    now += 30_000;
    saved.sessions[0] = transitionContest(saved.sessions[0], 'pause', now);
    storage.set(key, JSON.stringify(saved));
    fireEvent.click(screen.getByRole('button', { name: 'Pause timer' }));
    expect(screen.getByText(/changed in another tab/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resume timer' })).toBeInTheDocument();
    expect((JSON.parse(storage.get(key)!) as ContestStore).sessions[0].revision).toBe(1);
  });
});
