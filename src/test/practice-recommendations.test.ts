import { describe, expect, it } from 'vitest';
import { recommendPracticeProblems } from '@/lib/practiceRecommendations';
import type { CFProblem, CFSubmission } from '@/types';

function problem(contestId: number, index: string, rating: number, tags: string[]): CFProblem {
  return { contestId, index, name: 'Problem ' + index, type: 'PROGRAMMING', rating, tags };
}

function submission(contestId: number, index: string, verdict: string, tags: string[]): CFSubmission {
  return {
    id: contestId * 100 + index.length + verdict.length,
    contestId,
    creationTimeSeconds: contestId,
    relativeTimeSeconds: 0,
    problem: { contestId, index, name: 'Attempt ' + index, type: 'PROGRAMMING', tags },
    author: { contestId, members: [{ handle: 'tourist' }] },
    programmingLanguage: 'C++20',
    verdict,
    testset: 'TESTS',
    passedTestCount: 0,
    timeConsumedMillis: 0,
    memoryConsumedBytes: 0,
  };
}

describe('recommendPracticeProblems', () => {
  it('prioritizes an evidence-backed weak tag over a closer strong-tag problem', () => {
    const history = [
      submission(1, 'A', 'OK', ['dp']),
      submission(2, 'A', 'WRONG_ANSWER', ['dp']),
      submission(3, 'A', 'WRONG_ANSWER', ['dp']),
      submission(4, 'A', 'OK', ['math']),
      submission(5, 'A', 'OK', ['math']),
      submission(6, 'A', 'OK', ['math']),
    ];
    const suggestions = recommendPracticeProblems(
      [problem(200, 'A', 1400, ['dp']), problem(201, 'A', 1200, ['math'])],
      history,
      [],
      1200
    );

    expect(suggestions.map((entry) => entry.problem.contestId)).toEqual([200, 201]);
    expect(suggestions[0]?.reason).toBe('Focus: dp');
    expect(suggestions[1]?.reason).toBe('Focus: math');
  });

  it('excludes solved, attempted, and queued problem identities', () => {
    const history = [
      submission(100, 'A', 'OK', ['dp']),
      submission(101, 'B', 'WRONG_ANSWER', ['dp']),
    ];
    const suggestions = recommendPracticeProblems(
      [
        problem(100, 'A', 1200, ['dp']),
        problem(101, 'B', 1200, ['dp']),
        problem(102, 'C', 1200, ['dp']),
        problem(103, 'D', 1200, ['dp']),
      ],
      history,
      [problem(102, 'C', 1200, ['dp'])],
      1200
    );

    expect(suggestions.map((entry) => entry.problem.contestId)).toEqual([103]);
  });

  it('uses a broad rating-matched fallback when there are too few distinct attempts', () => {
    const repeated = [
      submission(1, 'A', 'WRONG_ANSWER', ['graphs']),
      submission(1, 'A', 'WRONG_ANSWER', ['graphs']),
      submission(1, 'A', 'OK', ['graphs']),
    ];
    const suggestions = recommendPracticeProblems(
      [problem(201, 'B', 1000, ['graphs']), problem(202, 'C', 1300, ['math'])],
      repeated,
      [],
      1200
    );

    expect(suggestions[0]?.problem.contestId).toBe(202);
    expect(suggestions[0]?.reason).toBe('Build your baseline');
  });

  it('uses stable ordering when rating distance is equal', () => {
    const suggestions = recommendPracticeProblems(
      [problem(202, 'B2', 1100, []), problem(201, 'B1', 1300, [])],
      [],
      [],
      1200
    );

    expect(suggestions.map((entry) => entry.problem.contestId)).toEqual([201, 202]);
  });
});
