import { describe, expect, it } from 'vitest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { getProblemDiscovery } from '@/features/practice/model/problemDiscovery';
import type { CFProblem, CFSubmission } from '@/shared/types';

const topic = PRACTICE_TOPICS.find(t => t.id === 'dp')!;
const problem = (id: number, rating = 1300, tags = ['dp']): CFProblem => ({
  contestId: id, index: 'A', name: `Problem ${id}`, type: 'PROGRAMMING', rating, tags,
});
function submission(p: CFProblem, verdict: string): CFSubmission {
  return { id: p.contestId!, contestId: p.contestId, problem: p, verdict, creationTimeSeconds: 1,
    relativeTimeSeconds: 0, author: { contestId: p.contestId!, members: [{ handle: 'learner' }] },
    programmingLanguage: 'C++17', testset: 'TESTS', passedTestCount: 0, timeConsumedMillis: 0, memoryConsumedBytes: 0 };
}
const discover = (problems: CFProblem[], submissions: CFSubmission[] = []) => getProblemDiscovery({
  topic, level: 'foundation', target: 1300, problems, submissions, queued: [], records: [],
});

describe('problem discovery', () => {
  it('ranks a broad pool deterministically by fit, progress and variety', () => {
    const a = problem(1, 1300, ['dp', 'graphs']);
    const b = problem(2, 1300, ['dp', 'graphs']);
    const c = problem(3, 1300, ['dp', 'greedy']);
    const d = problem(4, 1400);
    const pool = [a, b, c, d, a, problem(5, 1800), problem(6, 1300, ['strings']), { ...problem(7), rating: undefined }];
    const result = discover(pool, [submission(b, 'WRONG_ANSWER'), submission(a, 'OK')]);
    expect(result.map(x => x.problem.contestId)).toEqual([3, 2, 1, 4]);
    expect(result[0].reason).toContain('at your target rating');
    expect(result[0].reason).toContain('Prerequisite progress incomplete');
    expect(discover([...pool].reverse(), [submission(a, 'OK'), submission(b, 'WRONG_ANSWER')]).map(x => x.problem.contestId))
      .toEqual(result.map(x => x.problem.contestId));
  });

  it('keeps a large pool unique and retains explicit completed and attempted statuses', () => {
    const pool = Array.from({ length: 3000 }, (_, i) => problem(i + 1, 1300, ['dp', i % 2 ? 'graphs' : 'greedy']));
    const result = discover([...pool, ...pool], [submission(pool[0], 'OK'), submission(pool[0], 'WRONG_ANSWER')]);
    expect(result).toHaveLength(3000);
    expect(result.find(x => x.problem.contestId === 1)?.status).toBe('solved');
    expect(new Set(result.slice(0, 4).map(x => x.group)).size).toBe(2);
  });
});
