import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getLearningProblems, getTopicMastery, getTopicProblemBank, type PracticeRecord } from '@/features/practice/model/learning';
import { getProblemDiscovery } from '@/features/practice/model/problemDiscovery';
import type { CFProblem, CFSubmission } from '@/shared/types';

const implementation = PRACTICE_TOPICS.find(topic => topic.id === 'implementation')!;
const sorting = PRACTICE_TOPICS.find(topic => topic.id === 'sorting')!;
const problem = (contestId: number): CFProblem => ({
  contestId, index: 'A', name: `Problem ${contestId}`, type: 'PROGRAMMING', rating: 900,
  tags: ['implementation', 'sortings'],
});
const record = (topicId: string, contestId: number): PracticeRecord => ({
  topicId, contestId, index: 'A', name: `Problem ${contestId}`, rating: 900,
});
function accepted(p: CFProblem): CFSubmission {
  return { id: p.contestId!, contestId: p.contestId, problem: p, verdict: 'OK', creationTimeSeconds: 1,
    relativeTimeSeconds: 0, author: { contestId: p.contestId!, members: [{ handle: 'learner' }] },
    programmingLanguage: 'C++17', testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 };
}

describe('selection across overlapping topics', () => {
  it('does not recommend a locally practiced problem again under another matching topic', () => {
    const pool = [problem(1), problem(2), problem(3)];
    const records = [record(sorting.id, 1)];
    const picks = getLearningProblems(implementation, 900, pool, [], [], records);
    expect(picks.map(pick => pick.problem.contestId)).not.toContain(1);
    expect(picks.length).toBeGreaterThan(0);
    expect(getTopicMastery(implementation, [], records).total).toBe(0);
  });

  it('shows cross-topic practice accurately while allowing topic-specific credit', () => {
    const pool = [problem(1), problem(2), problem(3)];
    const records = [record(sorting.id, 1), record(implementation.id, 2), record(sorting.id, 2), record(sorting.id, 3)];
    const bank = getTopicProblemBank(implementation, 900, pool, [accepted(pool[2])], [], records);
    expect(Object.fromEntries(bank.map(item => [item.problem.contestId, item.status])))
      .toEqual({ 1: 'practiced-elsewhere', 2: 'practiced', 3: 'solved' });
    const discovery = getProblemDiscovery({ topic: implementation, level: 'foundation', target: 900,
      problems: pool, submissions: [accepted(pool[2])], queued: [], records });
    expect(discovery.find(item => item.problem.contestId === 1)?.reason).toContain('Practiced in another topic');
    expect(getTopicMastery(implementation, [accepted(pool[2])], records).total).toBe(2);
  });
});
