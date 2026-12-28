import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { TopicProblemBank } from '@/features/practice/components/TopicProblemBank';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getLearningProblems, getTopicProblemBank, getTopicProgress } from '@/features/practice/model/learning';
import type { CFProblem, CFSubmission } from '@/shared/types';

const dp = PRACTICE_TOPICS.find(topic => topic.id === 'dp')!;
const prefix = PRACTICE_TOPICS.find(topic => topic.id === 'prefix-sums')!;
const segment = PRACTICE_TOPICS.find(topic => topic.id === 'segment-tree')!;
const recursion = PRACTICE_TOPICS.find(topic => topic.id === 'backtracking')!;

function problem(contestId: number, rating = 1200, tags = ['dp']): CFProblem {
  return { contestId, index: 'A', name: 'Exercise ' + contestId, type: 'PROGRAMMING', rating, tags };
}

function accepted(p: CFProblem): CFSubmission {
  return {
    id: 1, contestId: p.contestId, creationTimeSeconds: 1, relativeTimeSeconds: 0,
    problem: p, author: { contestId: p.contestId ?? 0, members: [{ handle: 'learner' }] },
    programmingLanguage: 'C++17', verdict: 'OK', testset: 'TESTS', passedTestCount: 0,
    timeConsumedMillis: 0, memoryConsumedBytes: 0,
  };
}

describe('topic problem bank', () => {
  it('labels practice in another topic and still permits credit for this topic', () => {
    const shared = problem(19001, 1300);
    const record = vi.fn();
    render(<TopicProblemBank topic={dp} level="foundation" target={1300} problems={[shared]} submissions={[]}
      queued={[]} records={[{ topicId: 'graphs', contestId: 19001, index: 'A', name: shared.name, rating: 1300 }]}
      canSave={false} saving={false} onSave={vi.fn()} onRecord={record} reviewKeys={new Set()} onReview={vi.fn()} onLog={vi.fn()} />);
    expect(screen.getByText(/^Rating .*Practiced in another topic$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark practiced in this browser' }));
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ contestId: 19001, index: 'A' }));
    fireEvent.change(screen.getByLabelText('Progress'), { target: { value: 'complete' } });
    expect(screen.getByText('No matching problems')).toBeInTheDocument();
  });

  it('includes curated techniques without official tags in recommendations and progress', () => {
    const p = { ...problem(1398, 1600, []), index: 'C' };
    const s = { ...problem(339, 1700, []), index: 'D' };
    const r = { ...problem(550, 1400, ['brute force']), index: 'B' };
    expect(getTopicProblemBank(prefix, 1600, [p, s, r], [], []).map(x => x.problem.contestId)).toEqual([1398]);
    expect(getTopicProblemBank(segment, 1700, [p, s, r], [], []).map(x => x.problem.contestId)).toEqual([339]);
    expect(getTopicProblemBank(recursion, 1400, [p, s, r], [], []).map(x => x.problem.contestId)).toEqual([550]);
    expect(getLearningProblems(prefix, 1600, [p], [], []).length).toBeGreaterThan(0);
    expect(getTopicProgress([accepted(p)], 1600).find(x => x.topic.id === prefix.id)?.solved).toBe(1);
  });

  it('deduplicates, excludes unrelated or unrated problems and tracks completion', () => {
    const first = problem(20001, 1300);
    const second = problem(20002, 1500);
    const third = problem(20003, 1700);
    const bank = getTopicProblemBank(dp, 1300, [
      first, first, second, third, problem(20004, 1200, ['strings']),
      { ...problem(20005), rating: undefined }, { ...problem(20006), type: 'QUESTION' },
    ], [accepted(first)], [second], [{ topicId: dp.id, contestId: 20003, index: 'A', name: 'Third', rating: 1700 }]);
    expect(bank.map(x => [x.problem.contestId, x.status])).toEqual([
      [20002, 'saved'], [20001, 'solved'], [20003, 'practiced'],
    ]);
  });

  it('browses, filters, searches and records more than one page', () => {
    const problems = [...Array.from({ length: 45 }, (_, i) => problem(20000 + i, 1300 + (i % 2) * 100)), problem(30000, 1500)];
    const record = vi.fn();
    const save = vi.fn();
    const { rerender } = render(<TopicProblemBank topic={dp} level="foundation" target={1400} problems={problems} submissions={[accepted(problems[0])]}
      queued={[]} records={[]} canSave saving={false} onSave={save} onRecord={record} reviewKeys={new Set()} onReview={vi.fn()} onLog={vi.fn()} />);
    expect(screen.getByText('Showing 1–20 of 44')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Showing 21–40 of 44')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /30000A/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Progress'), { target: { value: 'complete' } });
    expect(screen.getByText('Showing 1–1 of 1')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Progress'), { target: { value: 'remaining' } });
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: '20001A' } });
    const row = screen.getByRole('link', { name: /20001A/ }).closest('li')!;
    fireEvent.click(within(row).getByRole('button', { name: /Save 20001A/ }));
    fireEvent.click(within(row).getByRole('button', { name: 'Mark practiced in this browser' }));
    expect(save).toHaveBeenCalledOnce();
    expect(record).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: 'no such problem' } });
    expect(screen.getByText('No matching problems')).toBeInTheDocument();
    rerender(<TopicProblemBank topic={dp} level="developing" target={1500} problems={problems} submissions={[]}
      queued={[]} records={[]} canSave saving={false} onSave={save} onRecord={record} reviewKeys={new Set()} onReview={vi.fn()} onLog={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: '' } });
    expect(screen.getByText('Showing 1–1 of 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /30000A/ })).toBeInTheDocument();
  });

  it('hides completed problems by default and lets learners override difficulty and history filters', () => {
    const solved = problem(40001, 1300);
    const easier = problem(40002, 1300);
    const harder = problem(40003, 1400);
    render(<TopicProblemBank topic={dp} level="foundation" target={1300} problems={[solved, easier, harder]}
      submissions={[accepted(solved)]} historyIncomplete queued={[]} records={[]} canSave={false} saving={false}
      onSave={vi.fn()} onRecord={vi.fn()} reviewKeys={new Set()} onReview={vi.fn()} onLog={vi.fn()} />);
    expect(screen.queryByRole('link', { name: /40001A/ })).not.toBeInTheDocument();
    expect(screen.getByText(/history is unavailable or incomplete/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Difficulty relative to target'), { target: { value: 'harder' } });
    expect(screen.getByRole('link', { name: /40003A/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /40002A/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Difficulty relative to target'), { target: { value: 'any' } });
    fireEvent.change(screen.getByLabelText('Progress'), { target: { value: 'all' } });
    expect(screen.getByRole('link', { name: /40001A/ })).toBeInTheDocument();
  });
});
