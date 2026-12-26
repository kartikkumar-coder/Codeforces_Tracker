import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { ProgressInsightsPanel } from '@/features/practice/components/ProgressInsights';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { emptyTrainingState } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

const now = 1_800_000_000_000;
const submissions: CFSubmission[] = [1, 2, 3, 4, 5].map(id => ({ id, contestId: id,
  creationTimeSeconds: (now - 86_400_000) / 1000, relativeTimeSeconds: 0,
  problem: { contestId: id, index: 'A', name: 'Example ' + id, type: 'PROGRAMMING', rating: 1000, tags: ['implementation'] },
  author: { contestId: id, members: [{ handle: 'learner' }] }, programmingLanguage: 'C++17', verdict: 'OK',
  testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 }));
const storage = new Map<string, string>();
const target = vi.fn(() => true);
const focus = vi.fn();
const reset = vi.fn(() => true);
const props = { storageKey: 'insights:a', now, submissions, quality: 'complete' as const, records: [], training: emptyTrainingState(),
  topic: PRACTICE_TOPICS[0], level: 'developing' as const, baseline: 1000, onTarget: target, onFocus: focus, onResetHistory: reset };

beforeEach(() => {
  storage.clear(); target.mockClear().mockReturnValue(true); focus.mockClear(); reset.mockClear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('progress insights panel', () => {
  it('requires an explicit choice and prevents repeated adjustments on the same evidence', () => {
    const { rerender } = render(<ProgressInsightsPanel {...props} />);
    expect(screen.getByText('5 of 5 distinct problems · 5 final submissions')).toBeInTheDocument();
    expect(target).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Accept suggestion' }));
    expect(target).toHaveBeenCalledWith(1100);
    rerender(<ProgressInsightsPanel {...props} baseline={1100} />);
    expect(screen.queryByRole('button', { name: 'Accept suggestion' })).not.toBeInTheDocument();
  });

  it('persists dismissal and date range per profile and permits restoring dismissed suggestions', () => {
    const { rerender } = render(<ProgressInsightsPanel key="a" {...props} />);
    fireEvent.change(screen.getByLabelText('Insight date range'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss suggestion' }));
    rerender(<ProgressInsightsPanel key="b" {...props} storageKey="insights:b" />);
    expect(screen.getByLabelText('Insight date range')).toHaveValue('30');
    expect(screen.getByRole('button', { name: 'Accept suggestion' })).toBeInTheDocument();
    rerender(<ProgressInsightsPanel key="a" {...props} />);
    expect(screen.getByLabelText('Insight date range')).toHaveValue('7');
    expect(screen.queryByRole('button', { name: 'Accept suggestion' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore dismissed suggestions' }));
    expect(screen.getByRole('button', { name: 'Accept suggestion' })).toBeInTheDocument();
  });

  it('withholds recommendations for stale or missing history and starts review tracking explicitly', () => {
    const { rerender } = render(<ProgressInsightsPanel {...props} quality="stale" />);
    expect(screen.getByText(/may be stale/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept suggestion' })).not.toBeInTheDocument();
    rerender(<ProgressInsightsPanel {...props} quality="unavailable" submissions={null} />);
    expect(screen.getByText('No current sample')).toBeInTheDocument();
    const reviews = screen.getByRole('heading', { name: 'Review completion' }).parentElement!;
    expect(within(reviews).getByText('—')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start review tracking' }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it('leaves corrupt preferences untouched and prevents applying changes', () => {
    storage.set(props.storageKey, '{broken');
    render(<ProgressInsightsPanel {...props} />);
    expect(screen.getByRole('alert')).toHaveTextContent('left untouched');
    expect(screen.getByRole('button', { name: 'Accept suggestion' })).toBeDisabled();
    expect(storage.get(props.storageKey)).toBe('{broken');
    expect(target).not.toHaveBeenCalled();
  });

  it('keeps a suggestion available when the target cannot be saved', () => {
    target.mockReturnValueOnce(false);
    render(<ProgressInsightsPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept suggestion' }));
    expect(screen.getByRole('status')).toHaveTextContent('target could not be saved');
    expect(screen.getByRole('button', { name: 'Accept suggestion' })).toBeInTheDocument();
  });
});
