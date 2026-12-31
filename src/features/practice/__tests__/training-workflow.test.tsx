import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPracticeCatalogFromProblems } from '@/testing/practiceCatalogFixture';
import { act, createMockQueryClient, fireEvent, render, renderHook, screen, within } from '@/testing/setup';
import { waitFor } from '@testing-library/react';
import { Practice } from '@/features/practice/Practice';
import { createReview } from '@/features/practice/model/reviewScheduler';
import { learningStorageKey } from '@/features/practice/model/learning';
import { emptyTrainingState, localDay, trainingStorageKey, type DailyPlan, type TrainingState } from '@/features/practice/model/trainingStore';
import { useTrainingState } from '@/features/practice/model/useTrainingState';
import { readReflectionHandoff, saveReflectionHandoff } from '@/features/solve/model/solveGuidance';
import { cfApi, type PracticeQueueItem } from '@/shared/api/api';
import type { CFProblem, CFSubmission } from '@/shared/types';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 28, 12).getTime();
const problems: CFProblem[] = [800, 900, 1000, 1100, 1200, 1300, 1400].map((rating, index) => ({
  contestId: 2100 + index, index: 'A', name: 'Exercise ' + rating, type: 'PROGRAMMING', rating, tags: ['implementation'],
}));
const storage = new Map<string, string>();
const key = trainingStorageKey(null, '');
const props = { accountId: null, handle: '', rating: 1200, selectedTarget: null, onTargetChange: vi.fn(), submissions: [], canLoadOlder: false };
const read = (): TrainingState => JSON.parse(storage.get(key)!);
const plan = () => screen.getByRole('region', { name: 'Today’s training plan' });
async function openJournal() {
  const load = screen.queryByRole('button', { name: 'Load mistake journal' });
  if (load) fireEvent.click(load);
  return screen.findByRole('region', { name: 'Mistake journal' });
}

beforeEach(() => {
  mockPracticeCatalogFromProblems();
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => storage.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, value) => { storage.set(k, value); });
  vi.mocked(localStorage.removeItem).mockImplementation(k => { storage.delete(k); });
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems, problemStatistics: [] });
  vi.spyOn(cfApi, 'getContestCatalog').mockResolvedValue({ contests: [], stale: false });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('training workflow', () => {
  it.each(['&level=foundation', '', '&level=invalid'])('requests the linked topic without fetching the saved topic (%s)', async level => {
    storage.set(learningStorageKey(null, ''), JSON.stringify({ selectedTopic: 'binary-search', read: [], skipped: [], practiced: [] }));
    window.history.replaceState({}, '', '/practice?topic=implementation' + level);
    try {
      render(<Practice {...props} />);
      await screen.findByRole('heading', { name: 'Implementation problem bank' });
      const calls = vi.mocked(cfApi.getPracticeCatalogPage).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every(([options]) => options.tags.includes('implementation'))).toBe(true);
      expect(calls.every(([options]) => options.maximumRating !== undefined)).toBe(true);
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('implementation');
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('keeps the selected level usable while review suggestions load and retry', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me', rating: 1200 }, 'implementation', 'manual', NOW - 10 * DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    let rejectFull!: (error: Error) => void;
    let fullAttempts = 0;
    vi.mocked(cfApi.getPracticeCatalogPage).mockImplementation(async options => {
      if (options.maximumRating === undefined && options.minimumRating === 800) {
        fullAttempts++;
        if (fullAttempts === 1) return new Promise((_, reject) => { rejectFull = reject; });
      }
      const selected = problems.filter(p => p.rating! >= options.minimumRating
        && (options.maximumRating === undefined || p.rating! <= options.maximumRating));
      return { problems: selected, nextOffset: null, version: 'fixture', total: selected.length };
    });
    render(<Practice {...props} />);
    await waitFor(() => expect(within(screen.getByRole('region', { name: /Start today.s session/ })).getByRole('button', { name: /Start today.s plan/ })).toBeEnabled());
    await waitFor(() => expect(fullAttempts).toBe(1));
    expect(vi.mocked(cfApi.getPracticeCatalogPage).mock.calls[0][0]).toMatchObject({ minimumRating: 800, maximumRating: 999 });
    await act(async () => { rejectFull(new Error('Review catalog unavailable')); });
    const retry = await screen.findByRole('button', { name: 'Retry review suggestions' });
    expect(within(screen.getByRole('region', { name: /Start today.s session/ })).getByRole('button', { name: /Start today.s plan/ })).toBeEnabled();
    fireEvent.click(retry);
    expect(await screen.findByText(/Related follow-up/)).toBeVisible();
    expect(fullAttempts).toBe(2);
  });

  it('ignores a delayed level response after returning to the previous level', async () => {
    let finish!: () => void;
    vi.mocked(cfApi.getPracticeCatalogPage).mockImplementation(async options => {
      const selected = problems.filter(p => p.rating! >= options.minimumRating
        && (options.maximumRating === undefined || p.rating! <= options.maximumRating));
      const result = { problems: selected, nextOffset: null, version: 'fixture', total: selected.length };
      if (options.minimumRating === 1000) {
        return new Promise(resolve => { finish = () => resolve(result); });
      }
      return result;
    });
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.click(screen.getByRole('button', { name: /^Developing.*Rating/ }));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: /^Foundation.*Rating/ }));
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    await act(async () => { finish(); });
    expect(screen.getByText(/Foundation practice/)).toBeVisible();
    expect(screen.queryByText(/Developing practice/)).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /Start today.s session/ })).getByRole('button', { name: /Start today.s plan/ })).toBeEnabled();
  });

  it('opens a weekly reflection only on request and preserves the selected rating', async () => {
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), journal: [{
      id: 'open', topicId: 'graphs', category: 'Approach', note: 'Existing note',
      resolved: false, createdAt: NOW, updatedAt: NOW,
    }] }));
    const changeTarget = vi.fn();
    render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />);
    fireEvent.click(screen.getByRole('button', { name: 'Load weekly dashboard' }));
    const reflection = await screen.findByRole('region', { name: 'Weekly reflection' });
    expect(screen.queryByLabelText('What will you change next time?')).toBeNull();
    fireEvent.click(within(reflection).getByRole('button', { name: 'Review Graph traversal' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: 'Graph traversal' })).toHaveFocus());
    expect(screen.getByLabelText('Choose a topic')).toHaveValue('graphs');
    fireEvent.click(within(reflection).getByRole('button', { name: 'Write in the mistake journal' }));
    await waitFor(() => expect(screen.getByLabelText('What will you change next time?')).toHaveFocus());
    expect(screen.getByLabelText('What will you change next time?')).toHaveValue('');
    expect(read().journal).toHaveLength(1);
    expect(changeTarget).not.toHaveBeenCalled();
  });

  it('keeps the effective plan target visible and offers a rebuild when the same preference changes mode', async () => {
    vi.mocked(cfApi.getProblems).mockResolvedValue({ problems: [1500, 3000].map((rating, index) => ({
      contestId: 2200 + index, index: 'A', name: `Exercise ${rating}`, type: 'PROGRAMMING', rating, tags: ['implementation'],
    })), problemStatistics: [] });
    const { rerender } = render(<Practice {...props} rating={3000} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.click(screen.getByRole('button', { name: /Advanced.*Rating/ }));
    const home = screen.getByRole('region', { name: 'Start today’s session' });
    await waitFor(() => expect(within(home).getByRole('button', { name: /Start today.s plan/ })).toBeEnabled());
    fireEvent.click(within(home).getByRole('button', { name: 'Start today’s plan' }));
    expect(read().plan).toMatchObject({ target: 3000, effectiveTarget: 1500 });
    expect(within(plan()).getByText(/Target 1,500.*preference 3,000/)).toBeInTheDocument();
    rerender(<Practice {...props} rating={3000} selectedTarget={3000} />);
    expect(within(plan()).getByText(/Your settings changed/)).toBeInTheDocument();
    expect(within(plan()).getByText(/Target 1,500.*preference 3,000/)).toBeInTheDocument();
    fireEvent.click(within(plan()).getByRole('button', { name: 'Rebuild today’s plan' }));
    fireEvent.click(within(plan()).getByRole('button', { name: 'Confirm rebuild' }));
    expect(read().plan).toMatchObject({ target: 3000, effectiveTarget: 3000 });
    expect(within(plan()).getByText(/Target 3,000/)).toBeInTheDocument();
  });

  it('marks a daily task once without changing mastery or undoing a newer tab’s completion', async () => {
    const changeTarget = vi.fn();
    render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const home = screen.getByRole('region', { name: 'Start today’s session' });
    fireEvent.click(within(home).getByRole('button', { name: 'Start today’s plan' }));
    const mark = screen.getByRole('button', { name: 'Mark study task done' });
    const snapshot = read();
    const task = snapshot.plan!.tasks[0];
    storage.set(key, JSON.stringify({ ...snapshot, plan: { ...snapshot.plan, done: [task.id] } }));
    fireEvent.click(mark);
    expect(read().plan?.done).toEqual([task.id]);
    expect(read().plan?.target).toBe(1700);
    expect(changeTarget).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be confirmed');
  });

  it('opens an explicitly linked topic without changing the saved difficulty', async () => {
    const targetChange = vi.fn();
    window.history.replaceState({}, '', '/practice?topic=prefix-sums&source=lesson');
    try {
      render(<Practice {...props} selectedTarget={1700} onTargetChange={targetChange} />);
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('prefix-sums');
      await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: 'Prefix sums' })).toHaveFocus());
      fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'binary-search' } });
      expect(window.location.search).toBe('?topic=binary-search&source=lesson');
      expect(targetChange).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('opens the linked foundation even when the learner has already mastered that level', async () => {
    storage.set(learningStorageKey(null, ''), JSON.stringify({ selectedTopic: 'implementation', read: [], skipped: [],
      practiced: [1, 2, 3].map(contestId => ({ topicId: 'implementation', contestId, index: 'A', name: 'Done', rating: 800 })) }));
    const changeTarget = vi.fn();
    window.history.replaceState({}, '', '/practice?topic=implementation&level=foundation#practice-topic-problems');
    try {
      render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />);
      await screen.findByRole('heading', { name: 'Implementation problem bank' });
      const practice = screen.getByRole('region', { name: 'Practice this topic' });
      expect(within(practice).getByText(/Foundation practice/)).toBeVisible();
      expect(within(practice).getByRole('heading', { name: 'Practice this topic' })).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: /^Developing.*Rating/ }));
      expect(window.location.search).toBe('?topic=implementation&level=developing');
      expect(within(practice).getByText(/Developing practice/)).toBeVisible();
      fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'binary-search' } });
      expect(window.location.search).toBe('?topic=binary-search');
      expect(changeTarget).not.toHaveBeenCalled();
    } finally { window.history.replaceState({}, '', '/'); }
  });

  it('focuses matching problems from a public lesson while recommendations load', async () => {
    let resolve!: (value: { problems: CFProblem[]; problemStatistics: [] }) => void;
    vi.mocked(cfApi.getProblems).mockReturnValue(new Promise(r => { resolve = r; }));
    const targetChange = vi.fn();
    window.history.replaceState({}, '', '/practice?topic=prefix-sums#practice-topic-problems');
    try {
      render(<Practice {...props} selectedTarget={1700} onTargetChange={targetChange} />);
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('prefix-sums');
      expect(screen.getByRole('heading', { name: 'Practice this topic' })).toHaveFocus();
      expect(screen.getByText('Loading practice problems…')).toBeVisible();
      await act(async () => resolve({ problems: [{ contestId: 1398, index: 'C', name: 'Prefix exercise',
        type: 'PROGRAMMING', rating: 1300, tags: ['prefix sums'] }], problemStatistics: [] }));
      expect(await screen.findByRole('heading', { name: 'Prefix sums problem bank' })).toBeVisible();
      expect(screen.getByRole('heading', { name: 'Practice this topic' })).toHaveFocus();
      expect(targetChange).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it.each([
    ['training-sync-heading', 'Training sync'],
    ['training-backup-title', 'Local training backup'],
    ['opportunity-backup-title', 'Back up or restore opportunity plans'],
  ])('opens and focuses the data control %s for a guest', async (fragment, name) => {
    window.history.replaceState({}, '', '/practice?topic=implementation#' + fragment);
    try {
      render(<Practice {...props} />);
      const target = await screen.findByText(name, {}, { timeout: 5000 });
      await waitFor(() => expect(target).toHaveFocus());
      expect(target.closest('details')).toHaveAttribute('open');
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('implementation');
      if (fragment === 'training-sync-heading') expect(screen.getByText(/Sign in and open a profile to sync/)).toBeVisible();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('reopens a data control when history returns to its fragment', async () => {
    window.history.replaceState({}, '', '/practice#training-backup-title');
    try {
      render(<Practice {...props} />);
      const heading = await screen.findByRole('heading', { name: 'Local training backup' });
      await waitFor(() => expect(heading).toHaveFocus());
      fireEvent.click(screen.getByText('Goals, insights and tools'));
      expect(heading.closest('details')).not.toHaveAttribute('open');
      fireEvent(window, new PopStateEvent('popstate'));
      expect(heading.closest('details')).toHaveAttribute('open');
      expect(heading).toHaveFocus();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('keeps a planner fragment focused when a topic is also requested', async () => {
    window.history.replaceState({}, '', '/practice?topic=implementation#opportunity-planner-title');
    try {
      render(<Practice {...props} />);
      const heading = await screen.findByRole('heading', { name: 'Competition opportunities' }, { timeout: 5000 });
      await waitFor(() => expect(heading).toHaveFocus());
      expect(heading.closest('details')).toHaveAttribute('open');
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('implementation');
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('runs a voluntary return session without replacing a started plan or manual target', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me', rating: 1200 }, 'implementation', 'manual', NOW - 10 * DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    const changeTarget = vi.fn();
    render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.click(within(plan()).getByRole('button', { name: 'Start today’s plan' }));
    const started = read().plan!;
    const panel = screen.getByRole('region', { name: 'Short practice session' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Start a short session' }));
    fireEvent.change(within(panel).getByLabelText('Review priority for this session'), { target: { value: 'topic' } });
    expect(read().cards[0].dueAt).toBe(card.dueAt);
    expect(read().plan).toEqual(started);
    fireEvent.click(within(panel).getByRole('button', { name: 'Good' }));
    expect(read().cards[0].revision).toBe(1);
    expect(read().plan).toMatchObject({ target: 1700, createdAt: started.createdAt, tasks: started.tasks });
    expect(read().reviewHistory?.events).toHaveLength(1);
    expect(changeTarget).not.toHaveBeenCalled();
  });

  it('continues a completed plan in its saved topic and level without changing the selected target or checklist', async () => {
    const savedPlan: DailyPlan = { date: localDay(NOW), createdAt: NOW, topicId: 'implementation', level: 'foundation',
      target: 1700, effectiveTarget: 800, minutes: 30, done: ['study', 'practice'], tasks: [
        { id: 'study', kind: 'study', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Study' },
        { id: 'practice', kind: 'practice', topicId: 'implementation', level: 'foundation', minutes: 20, reason: 'Practice',
          problem: { contestId: 2100, index: 'A', name: 'Exercise 800', rating: 800 } },
      ] };
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), plan: savedPlan }));
    storage.set(learningStorageKey(null, ''), JSON.stringify({ selectedTopic: 'binary-search', read: [], skipped: [], practiced: [] }));
    const changeTarget = vi.fn();
    const navigate = vi.fn();
    window.addEventListener('cf-tracker:solve', navigate);
    try {
      render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />);
      const home = screen.getByRole('region', { name: 'Today’s session is complete' });
      const link = await within(home).findByRole('link', { name: 'Continue with another problem' });
      expect(link).toHaveAttribute('href', '/solve/2101/A?topic=implementation&from=home&level=foundation');
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('binary-search');
      fireEvent.click(link);
      expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ detail: {
        contestId: 2101, index: 'A', topicId: 'implementation', returnTo: 'home', level: 'foundation',
      } }));
      const short = screen.getByRole('region', { name: 'Short practice session' });
      fireEvent.click(within(short).getByRole('button', { name: 'Start a short session' }));
      const shortLink = within(short).getByRole('link', { name: '2101A. Exercise 900' });
      expect(shortLink).toHaveAttribute('href', '/solve/2101/A?topic=implementation&from=home&level=foundation');
      fireEvent.click(shortLink);
      expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ detail: {
        contestId: 2101, index: 'A', topicId: 'implementation', returnTo: 'home', level: 'foundation',
      } }));
      expect(read().plan).toEqual(savedPlan);
      expect(changeTarget).not.toHaveBeenCalled();
    } finally { window.removeEventListener('cf-tracker:solve', navigate); }
  });

  it.each([{ submissions: null, historyStale: false }, { submissions: [], historyStale: true }])(
    'does not suggest another problem with unavailable profile history', async ({ submissions, historyStale }) => {
      const profileKey = trainingStorageKey(null, 'alpha');
      const savedPlan: DailyPlan = { date: localDay(NOW), createdAt: NOW, topicId: 'implementation', level: 'foundation',
        target: 1700, effectiveTarget: 800, minutes: 30, done: ['study'], tasks: [
          { id: 'study', kind: 'study', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Study' },
        ] };
      storage.set(profileKey, JSON.stringify({ ...emptyTrainingState(), plan: savedPlan }));
      render(<Practice {...props} handle="alpha" submissions={submissions} historyStale={historyStale} selectedTarget={1700} />);
      const home = screen.getByRole('region', { name: 'Today’s session is complete' });
      expect(within(home).getByText(/Additional suggestions are unavailable/)).toBeVisible();
      expect(within(home).queryByRole('link', { name: 'Continue with another problem' })).not.toBeInTheDocument();
      await screen.findByRole('heading', { name: 'Implementation problem bank' });
      expect(JSON.parse(storage.get(profileKey)!).plan).toEqual(savedPlan);
    });

  it('waits for a fresh problem list before suggesting a continuation', async () => {
    const savedPlan: DailyPlan = { date: localDay(NOW), createdAt: NOW, topicId: 'implementation', level: 'foundation',
      target: 800, minutes: 30, done: ['study'], tasks: [
        { id: 'study', kind: 'study', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Study' },
      ] };
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), plan: savedPlan }));
    vi.mocked(cfApi.getProblems).mockResolvedValueOnce({ problems, problemStatistics: [], stale: true });
    render(<Practice {...props} />);
    const home = screen.getByRole('region', { name: 'Today’s session is complete' });
    await screen.findByText(/Showing a previously cached problem list/);
    expect(within(home).getByText(/Additional suggestions are unavailable/)).toBeVisible();
    expect(within(home).queryByRole('link', { name: 'Continue with another problem' })).not.toBeInTheDocument();
    const short = screen.getByRole('region', { name: 'Short practice session' });
    fireEvent.click(within(short).getByRole('button', { name: 'Start a short session' }));
    expect(within(short).getByText(/Additional suggestions are unavailable/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry problems' }));
    await within(home).findByRole('link', { name: 'Continue with another problem' });
    expect(within(short).getByRole('link', { name: '2100A. Exercise 800' })).toBeVisible();
    expect(read().plan).toEqual(savedPlan);
  });

  it('keeps the completed checklist available when no additional matching problem exists', async () => {
    vi.mocked(cfApi.getProblems).mockResolvedValue({ problems: [problems[0]], problemStatistics: [] });
    const savedPlan: DailyPlan = { date: localDay(NOW), createdAt: NOW, topicId: 'implementation', level: 'foundation',
      target: 800, minutes: 30, done: ['practice'], tasks: [{ id: 'practice', kind: 'practice', topicId: 'implementation',
        level: 'foundation', minutes: 20, reason: 'Practice', problem: { contestId: 2100, index: 'A', name: 'Exercise 800', rating: 800 } }] };
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), plan: savedPlan }));
    storage.set(learningStorageKey(null, ''), JSON.stringify({ selectedTopic: 'binary-search', read: [], skipped: [], practiced: [] }));
    const changeTarget = vi.fn();
    render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />);
    await screen.findByRole('heading', { name: 'Binary search problem bank' });
    const home = screen.getByRole('region', { name: 'Today’s session is complete' });
    expect(within(home).queryByRole('link', { name: 'Continue with another problem' })).not.toBeInTheDocument();
    expect(within(home).getByRole('button', { name: 'Review today’s plan' })).toBeVisible();
    const short = screen.getByRole('region', { name: 'Short practice session' });
    fireEvent.click(within(short).getByRole('button', { name: 'Start a short session' }));
    expect(within(short).getByText(/No additional matching problem/)).toBeVisible();
    fireEvent.click(within(home).getByRole('button', { name: 'Open Implementation lesson' }));
    expect(screen.getByLabelText('Choose a topic')).toHaveValue('implementation');
    expect(screen.getByRole('heading', { level: 3, name: 'Implementation' })).toHaveFocus();
    expect(changeTarget).not.toHaveBeenCalled();
    expect(read().plan).toEqual(savedPlan);
  });

  it('labels continuation suggestions when only part of the profile history is loaded', async () => {
    const savedPlan: DailyPlan = { date: localDay(NOW), createdAt: NOW, topicId: 'implementation', level: 'foundation',
      target: 800, minutes: 30, done: ['study'], tasks: [
        { id: 'study', kind: 'study', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Study' },
      ] };
    const profileKey = trainingStorageKey(null, 'alpha');
    storage.set(profileKey, JSON.stringify({ ...emptyTrainingState(), plan: savedPlan }));
    render(<Practice {...props} handle="alpha" submissions={[]} canLoadOlder />);
    const home = screen.getByRole('region', { name: 'Today’s session is complete' });
    await within(home).findByRole('link', { name: 'Continue with another problem' });
    expect(within(home).getByText(/Only loaded Codeforces history was checked/)).toBeVisible();
    const short = screen.getByRole('region', { name: 'Short practice session' });
    fireEvent.click(within(short).getByRole('button', { name: 'Start a short session' }));
    expect(within(short).getByText(/Only loaded Codeforces history was checked/)).toBeVisible();
    expect(JSON.parse(storage.get(profileKey)!).plan).toEqual(savedPlan);
  });

  it('does not grade a review whose due cycle changed in another tab', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me' }, 'implementation', 'manual', NOW - 10 * DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const panel = screen.getByRole('region', { name: 'Short practice session' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Start a short session' }));
    const changed = { ...card, dueAt: card.dueAt + DAY };
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [changed] }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Good' }));
    expect(read().cards[0]).toEqual(changed);
    expect(read().reviewHistory).toBeUndefined();
    expect(within(panel).getByRole('alert')).toHaveTextContent('could not be confirmed');
  });

  it('persists pause, resume and rescheduling without recording a grade', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me' }, 'implementation', 'manual', NOW - DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const queue = screen.getByRole('region', { name: 'Spaced review' });
    fireEvent.click(within(queue).getByRole('button', { name: 'Pause review' }));
    expect(read().cards[0]).toMatchObject({ pausedAt: NOW, revision: 1 });
    fireEvent.click(within(queue).getByRole('button', { name: 'Paused' }));
    fireEvent.click(within(queue).getByRole('button', { name: 'Resume review' }));
    expect(read().cards[0]).toMatchObject({ pausedAt: null, revision: 2 });
    fireEvent.click(within(queue).getByRole('button', { name: 'Due now' }));
    fireEvent.click(within(queue).getByRole('button', { name: 'Reschedule in 3 days' }));
    expect(read().cards[0]).toMatchObject({ dueAt: NOW + 3 * DAY, revision: 3 });
    expect(read().reviewHistory).toBeUndefined();
  });

  it('keeps a due review and keyboard focus on storage failure, then records and announces a retry', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me' }, 'implementation', 'manual', NOW - DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const queue = screen.getByRole('region', { name: 'Spaced review' });
    const good = within(queue).getByRole('button', { name: 'Good' });
    good.focus();
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    fireEvent.click(good);
    expect(good).toHaveFocus();
    expect(within(queue).getByRole('alert')).toHaveTextContent('could not be confirmed');
    expect(read().cards).toEqual([card]);
    expect(read().reviewHistory).toBeUndefined();
    fireEvent.click(good);
    expect(read().cards[0].revision).toBe(1);
    expect(read().reviewHistory?.events).toHaveLength(1);
    expect(within(queue).queryByRole('button', { name: 'Good' })).toBeNull();
    expect(within(queue).getByRole('heading', { name: 'Spaced review' })).toHaveFocus();
    expect(within(queue).getByRole('status')).toHaveTextContent('2000/A review recorded');
    expect(within(queue).queryByRole('alert')).toBeNull();
  });

  it('keeps a review on failed removal and restores focus on cancel or confirmed removal', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me' }, 'implementation', 'manual', NOW - DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const queue = screen.getByRole('region', { name: 'Spaced review' });
    fireEvent.click(within(queue).getByRole('button', { name: 'Remove review' }));
    expect(within(queue).getByRole('button', { name: 'Confirm removal' })).toHaveFocus();
    fireEvent.click(within(queue).getByRole('button', { name: 'Cancel' }));
    expect(within(queue).getByRole('button', { name: 'Remove review' })).toHaveFocus();
    fireEvent.click(within(queue).getByRole('button', { name: 'Remove review' }));
    const confirm = within(queue).getByRole('button', { name: 'Confirm removal' });
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    fireEvent.click(confirm);
    expect(confirm).toHaveFocus();
    expect(read().cards).toEqual([card]);
    expect(within(queue).getByRole('alert')).toHaveTextContent('could not be confirmed');
    fireEvent.click(confirm);
    expect(read().cards).toHaveLength(0);
    expect(within(queue).getByRole('heading', { name: 'Spaced review' })).toHaveFocus();
    expect(within(queue).getByRole('status')).toHaveTextContent('2000/A review removed');
  });

  it('keeps a plan review available when grading cannot be saved', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me' }, 'implementation', 'manual', NOW - DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.click(within(plan()).getByRole('button', { name: 'Start today’s plan' }));
    const good = within(plan()).getByRole('button', { name: 'Good' });
    good.focus();
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    fireEvent.click(good);
    expect(good).toHaveFocus();
    expect(within(plan()).getByRole('alert')).toHaveTextContent('could not be confirmed');
    expect(read().cards).toEqual([card]);
    fireEvent.click(good);
    expect(read().cards[0].revision).toBe(1);
    expect(screen.getByRole('heading', { name: 'Spaced review' })).toHaveFocus();
  });

  it('reports a due review changed in another tab even when the card leaves the queue', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me' }, 'implementation', 'manual', NOW - DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const queue = screen.getByRole('region', { name: 'Spaced review' });
    const good = within(queue).getByRole('button', { name: 'Good' });
    good.focus();
    storage.set(key, JSON.stringify({ ...read(), cards: [{ ...card, dueAt: NOW + DAY }] }));
    fireEvent.click(good);
    expect(read().cards[0].dueAt).toBe(NOW + DAY);
    expect(read().reviewHistory).toBeUndefined();
    expect(within(queue).getByRole('alert')).toHaveTextContent('could not be confirmed');
    expect(within(queue).getByRole('heading', { name: 'Spaced review' })).toHaveFocus();
  });

  it('opens a scoped solver reflection without replacing a journal draft', async () => {
    const handoff = { topicId: 'implementation', problem: { contestId: 2000, index: 'A', name: 'Example' }, note: 'Check boundaries.' };
    expect(saveReflectionHandoff(null, 'alpha', handoff)).toBe(true);
    const view = render(<Practice {...props} handle="alpha" />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const journal = await openJournal();
    fireEvent.click(within(journal).getByRole('button', { name: 'Add journal entry' }));
    fireEvent.change(within(journal).getByLabelText('What will you change next time?'), { target: { value: 'Existing draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open pending solver reflection' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Finish or cancel');
    expect(within(journal).getByLabelText('What will you change next time?')).toHaveValue('Existing draft');
    fireEvent.click(within(journal).getByRole('button', { name: 'Cancel' }));
    vi.mocked(sessionStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    fireEvent.click(screen.getByRole('button', { name: 'Open pending solver reflection' }));
    expect(readReflectionHandoff(null, 'alpha')).toEqual(handoff);
    fireEvent.click(screen.getByRole('button', { name: 'Open pending solver reflection' }));
    expect(within(journal).getByLabelText('What will you change next time?')).toHaveValue('Check boundaries.');
    expect(readReflectionHandoff(null, 'alpha')).toBeNull();
    view.unmount();
    render(<Practice {...props} handle="alpha" />);
    expect(await screen.findByLabelText('What will you change next time?')).toHaveValue('Check boundaries.');
  });
  it('keeps a started plan stable until explicitly rebuilt after settings change', async () => {
    const targetChange = vi.fn();
    const { rerender } = render(<Practice {...props} selectedTarget={1700} onTargetChange={targetChange} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    expect(within(plan()).getByText(/Target 900.*preference 1,700/)).toBeInTheDocument();
    fireEvent.click(within(plan()).getByRole('button', { name: 'Start today’s plan' }));
    fireEvent.click(within(plan()).getAllByRole('button', { name: 'Mark done' })[0]);
    expect(read().plan?.done).toHaveLength(1);
    rerender(<Practice {...props} selectedTarget={1900} onTargetChange={targetChange} />);
    expect(within(plan()).getByText(/Your settings changed/)).toBeInTheDocument();
    expect(read().plan?.target).toBe(1700);
    fireEvent.click(within(plan()).getByRole('button', { name: 'Rebuild today’s plan' }));
    fireEvent.click(within(plan()).getByRole('button', { name: 'Confirm rebuild' }));
    expect(read().plan?.target).toBe(1900);
    expect(read().plan?.done).toEqual([]);
    expect(targetChange).not.toHaveBeenCalled();
  });

  it('preserves completed review tasks after removing their review card', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Review me', rating: 1200 }, 'implementation', 'manual', NOW - DAY);
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), cards: [card] }));
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.click(within(plan()).getByRole('button', { name: 'Start today’s plan' }));
    fireEvent.click(within(plan()).getByRole('button', { name: 'Good' }));
    expect(read().cards[0].revision).toBe(1);
    expect(read().reviewHistory).toEqual({ since: NOW, events: [{ key: '2000/A', topicId: 'implementation',
      dueAt: card.dueAt, reviewedAt: NOW, grade: 'good' }] });
    fireEvent.click(screen.getByText('Goals, insights and tools'));
    const insights = await screen.findByRole('region', { name: 'Progress insights' });
    expect(within(insights).getByText('1 review grades in this window · 0 cards due now.')).toBeInTheDocument();
    expect(read().plan?.done).toContain('review:2000/A');
    const queue = screen.getByRole('region', { name: 'Spaced review' });
    fireEvent.click(within(queue).getByRole('button', { name: 'Scheduled' }));
    fireEvent.click(within(queue).getByRole('button', { name: 'Remove review' }));
    fireEvent.click(within(queue).getByRole('button', { name: 'Confirm removal' }));
    expect(read().cards).toHaveLength(0);
    expect(read().reviewHistory?.events).toHaveLength(1);
    expect(within(plan()).getByText(/1 of \d+ tasks complete/)).toBeInTheDocument();
  });

  it('keeps a conflicting journal draft and lets the learner save it separately', async () => {
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const journal = await openJournal();
    fireEvent.click(within(journal).getByRole('button', { name: 'Add journal entry' }));
    fireEvent.change(within(journal).getByLabelText('What will you change next time?'), { target: { value: 'Check bounds' } });
    fireEvent.click(within(journal).getByRole('button', { name: 'Save entry' }));
    fireEvent.click(within(journal).getByRole('button', { name: 'Edit' }));
    fireEvent.change(within(journal).getByLabelText('What will you change next time?'), { target: { value: 'My draft' } });
    const other = read();
    other.journal[0] = { ...other.journal[0], note: 'Other tab', updatedAt: NOW + 1 };
    storage.set(key, JSON.stringify(other));
    fireEvent(window, new StorageEvent('storage', { key }));
    fireEvent.click(within(journal).getByRole('button', { name: 'Save entry' }));
    expect(within(journal).getByRole('alert')).toHaveTextContent('changed in another tab');
    expect(read().journal[0].note).toBe('Other tab');
    fireEvent.click(within(journal).getByRole('button', { name: 'Keep draft as new entry' }));
    fireEvent.click(within(journal).getByRole('button', { name: 'Save entry' }));
    expect(read().journal.map(entry => entry.note).sort()).toEqual(['My draft', 'Other tab']);
  });

  it('restores an unsaved journal draft only for its original profile', async () => {
    const first = render(<Practice {...props} handle="alpha" />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    const journal = await openJournal();
    fireEvent.click(within(journal).getByRole('button', { name: 'Add journal entry' }));
    fireEvent.change(within(journal).getByLabelText('What will you change next time?'), { target: { value: 'Remember the empty case' } });
    first.unmount();
    const second = render(<Practice {...props} handle="beta" />);
    expect(screen.queryByLabelText('What will you change next time?')).not.toBeInTheDocument();
    second.unmount();
    render(<Practice {...props} handle="alpha" />);
    expect(await screen.findByLabelText('What will you change next time?')).toHaveValue('Remember the empty case');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('What will you change next time?')).not.toBeInTheDocument();
  });

  it('does not start while history is loading and never imports another profile’s state', async () => {
    const alphaKey = trainingStorageKey(null, 'alpha');
    storage.set(alphaKey, JSON.stringify({ ...emptyTrainingState(), minutes: 90 }));
    const { rerender } = render(<Practice {...props} handle="alpha" submissions={null} submissionsLoading />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    expect(within(plan()).getByRole('button', { name: 'Start today’s plan' })).toBeDisabled();
    rerender(<Practice {...props} handle="beta" submissions={[]} />);
    expect(screen.getByLabelText('Session length')).toHaveValue('60');
    rerender(<Practice {...props} handle="alpha" submissions={[]} />);
    expect(screen.getByLabelText('Session length')).toHaveValue('90');
  });

  it('offers an explicit lesson-only fallback and upgrades only after confirmation', async () => {
    vi.mocked(cfApi.getPracticeCatalogPage).mockRejectedValueOnce(new Error('Catalog unavailable'));
    vi.mocked(cfApi.getProblems).mockRejectedValueOnce(new Error('Unavailable'));
    render(<Practice {...props} />);
    const retry = await screen.findByRole('button', { name: 'Retry problems' });
    fireEvent.click(screen.getByRole('button', { name: 'Start lesson-only session' }));
    expect(read().plan?.tasks.map(task => task.kind)).toEqual(['study']);
    fireEvent.click(screen.getByRole('button', { name: 'Mark study task done' }));
    const original = read().plan!;
    fireEvent.click(retry);
    await screen.findByRole('button', { name: 'Review plan options' });
    expect(read().plan).toEqual(original);
    fireEvent.click(screen.getByRole('button', { name: 'Review plan options' }));
    expect(screen.getByRole('heading', { name: 'Today’s training plan' })).toHaveFocus();
    fireEvent.click(within(plan()).getByRole('button', { name: 'Rebuild today’s plan' }));
    expect(read().plan).toEqual(original);
    fireEvent.click(within(plan()).getByRole('button', { name: 'Confirm rebuild' }));
    expect(read().plan?.tasks.some(task => task.kind === 'practice' || task.kind === 'stretch')).toBe(true);
  });

  it('recovers from a failed problem set without starting an incomplete plan', async () => {
    vi.mocked(cfApi.getPracticeCatalogPage).mockRejectedValueOnce(new Error('Catalog unavailable'));
    vi.mocked(cfApi.getProblems).mockRejectedValueOnce(new Error('Unavailable'));
    render(<Practice {...props} />);
    const retry = await screen.findByRole('button', { name: 'Retry problems' });
    expect(within(plan()).getByRole('button', { name: 'Start today’s plan' })).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(within(plan()).getByRole('button', { name: 'Start today’s plan' })).toBeEnabled());
    expect(cfApi.getProblems).toHaveBeenCalledTimes(2);
  });

  it('keeps a linked lesson and target intact while retrying an inline problem failure', async () => {
    vi.mocked(cfApi.getPracticeCatalogPage).mockRejectedValueOnce(new Error('Catalog unavailable')).mockRejectedValueOnce(new Error('Still unavailable'));
    vi.mocked(cfApi.getProblems).mockRejectedValueOnce(new Error('Unavailable')).mockRejectedValueOnce(new Error('Still unavailable'));
    const changeTarget = vi.fn();
    window.history.replaceState({}, '', '/practice?topic=implementation&level=foundation#practice-topic-problems');
    try {
      render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />);
      const section = screen.getByRole('region', { name: 'Practice this topic' });
      const heading = within(section).getByRole('heading', { name: 'Practice this topic' });
      const retry = await within(section).findByRole('button', { name: 'Retry problems' });
      expect(heading).toHaveFocus();
      expect(within(section).getByRole('alert')).toHaveTextContent('Practice problems could not be loaded');
      retry.focus();
      fireEvent.click(retry);
      await waitFor(() => expect(retry).toHaveFocus());
      fireEvent.click(retry);
      await within(section).findByRole('heading', { name: 'Implementation problem bank' });
      await waitFor(() => expect(heading).toHaveFocus());
      expect(within(section).getByText(/Foundation practice/)).toBeVisible();
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('implementation');
      expect(window.location.search).toBe('?topic=implementation&level=foundation');
      expect(changeTarget).not.toHaveBeenCalled();
    } finally { window.history.replaceState({}, '', '/'); }
  });

  it('keeps cached recommendations and full plans usable after a refresh fails, then recovers', async () => {
    const client = createMockQueryClient();
    const changeTarget = vi.fn();
    window.history.replaceState({}, '', '/practice?topic=implementation&level=foundation#practice-topic-problems');
    try {
      render(<Practice {...props} selectedTarget={1700} onTargetChange={changeTarget} />, { queryClient: client });
      const section = screen.getByRole('region', { name: 'Practice this topic' });
      await within(section).findByRole('heading', { name: 'Implementation problem bank' });
      vi.mocked(cfApi.getPracticeCatalogPage).mockRejectedValueOnce(new Error('Refresh unavailable'));
      await act(async () => { await client.refetchQueries({ queryKey: ['practice-topic-catalog'] }); });
      expect(await within(section).findByText(/Showing a previously cached problem list/)).toBeVisible();
      expect(within(section).getByRole('heading', { name: 'Implementation problem bank' })).toBeVisible();
      expect(within(plan()).getByRole('button', { name: 'Start today’s plan' })).toBeEnabled();
      const retry = within(section).getByRole('button', { name: 'Retry problems' });
      retry.focus();
      fireEvent.click(retry);
      await within(section).findByText('Practice problems refreshed.');
      expect(within(section).queryByText(/Showing a previously cached problem list/)).not.toBeInTheDocument();
      expect(within(section).getByRole('heading', { name: 'Practice this topic' })).toHaveFocus();
      expect(within(section).getByText(/Foundation practice/)).toBeVisible();
      expect(changeTarget).not.toHaveBeenCalled();
    } finally { window.history.replaceState({}, '', '/'); }
  });

  it('isolates delayed queue updates when profiles switch with the same problem', async () => {
    const item: PracticeQueueItem = { contestId: 2100, index: 'A', name: 'Exercise 800', solved: false, savedAt: NOW, solvedAt: null };
    const accepted: CFSubmission = { id: 1, contestId: 2100, creationTimeSeconds: NOW / 1000, relativeTimeSeconds: 0,
      problem: problems[0], author: { contestId: 2100, members: [{ handle: 'alpha' }] }, programmingLanguage: 'C++17',
      verdict: 'OK', testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 };
    let finishAlpha!: (items: PracticeQueueItem[]) => void;
    let finishBeta!: (items: PracticeQueueItem[]) => void;
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([item]);
    const mark = vi.spyOn(cfApi, 'markPracticeSolved').mockImplementation(handle => new Promise(resolve => {
      if (handle === 'alpha') finishAlpha = resolve;
      else finishBeta = resolve;
    }));
    const client = createMockQueryClient();
    const { rerender } = render(<Practice {...props} accountId="account" handle="alpha" submissions={[accepted]} />, { queryClient: client });
    await waitFor(() => expect(mark).toHaveBeenCalledWith('alpha', 'account', expect.objectContaining({ solved: true })));
    rerender(<Practice {...props} accountId="account" handle="beta" submissions={[{ ...accepted, author: { contestId: 2100, members: [{ handle: 'beta' }] } }]} />);
    await waitFor(() => expect(mark).toHaveBeenCalledWith('beta', 'account', expect.objectContaining({ solved: true })));
    await act(async () => { finishAlpha([{ ...item, solved: true, name: 'Alpha only' }]); });
    expect(client.getQueryData(['practice-queue', 'account', 'beta'])).toEqual({ handle: 'beta', items: [item] });
    await act(async () => { finishBeta([{ ...item, solved: true, name: 'Beta only' }]); });
    expect(client.getQueryData(['practice-queue', 'account', 'beta'])).toEqual({ handle: 'beta', items: [{ ...item, solved: true, name: 'Beta only' }] });
  });
});

describe('training storage recovery', () => {
  it('retains unsaved changes on quota failure and retries when storage recovers', () => {
    const { result } = renderHook(() => useTrainingState(key));
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => result.current.update(state => ({ ...state, minutes: 90 })));
    expect(result.current.dirty).toBe(true);
    expect(result.current.state.minutes).toBe(90);
    act(() => result.current.retry());
    expect(result.current.dirty).toBe(false);
    expect(read().minutes).toBe(90);
  });

  it('never overwrites corrupt data or a newer cross-tab copy on retry', () => {
    storage.set(key, '{broken');
    const first = renderHook(() => useTrainingState(key));
    expect(first.result.current.error).toBeTruthy();
    act(() => first.result.current.update(state => ({ ...state, minutes: 30 })));
    expect(storage.get(key)).toBe('{broken');
    first.unmount();
    storage.delete(key);
    const second = renderHook(() => useTrainingState(key));
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => second.result.current.update(state => ({ ...state, minutes: 30 })));
    storage.set(key, JSON.stringify({ ...emptyTrainingState(), minutes: 90 }));
    act(() => second.result.current.retry());
    expect(second.result.current.error).toMatch(/another tab/);
    expect(read().minutes).toBe(90);
    act(() => second.result.current.reload());
    expect(second.result.current.state.minutes).toBe(90);
  });
});
