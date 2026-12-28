import { describe, expect, it } from 'vitest';
import { parseSolveTarget, pathToPage, practiceReturnPath, solveHistoryState, solvePath } from '@/app/navigation';

describe('solver routes', () => {
  it('builds and parses standard contest problem paths', () => {
    const path = solvePath(2001, 'B2');

    expect(path).toBe('/solve/2001/B2');
    expect(parseSolveTarget(path)).toEqual({ contestId: 2001, index: 'B2' });
    expect(pathToPage(path)).toBe('solve');
  });

  it('rejects malformed contest and problem identifiers', () => {
    expect(parseSolveTarget('/solve/0/A')).toBeNull();
    expect(parseSolveTarget('/solve/2001/a')).toBeNull();
    expect(parseSolveTarget('/solve/2001/A-1')).toBeNull();
    expect(parseSolveTarget('/solve/999999999999999999999/A')).toBeNull();
  });

  it('carries a safe explicit topic through a solver link', () => {
    expect(solvePath(2001, 'A', 'binary-search')).toBe('/solve/2001/A?topic=binary-search');
    expect(parseSolveTarget('/solve/2001/A', '?topic=binary-search'))
      .toEqual({ contestId: 2001, index: 'A', topicId: 'binary-search' });
    expect(solvePath(2001, 'A', '../settings')).toBe('/solve/2001/A');
    expect(parseSolveTarget('/solve/2001/A', '?topic=%2Fsettings')).toEqual({ contestId: 2001, index: 'A' });
    expect(solvePath(2001, 'A', 'binary-search', 'plan')).toBe('/solve/2001/A?topic=binary-search&from=plan');
    expect(parseSolveTarget('/solve/2001/A', '?topic=binary-search&from=plan'))
      .toEqual({ contestId: 2001, index: 'A', topicId: 'binary-search', returnTo: 'plan' });
    expect(parseSolveTarget('/solve/2001/A', '?from=%2Fsettings')).toEqual({ contestId: 2001, index: 'A' });
  });

  it('round-trips a validated lesson level only with a topic', () => {
    expect(solvePath(2001, 'A', 'binary-search', undefined, 'foundation'))
      .toBe('/solve/2001/A?topic=binary-search&level=foundation');
    expect(parseSolveTarget('/solve/2001/A', '?topic=binary-search&level=foundation'))
      .toEqual({ contestId: 2001, index: 'A', topicId: 'binary-search', level: 'foundation' });
    expect(parseSolveTarget('/solve/2001/A', '?topic=binary-search&level=%2Fsettings'))
      .toEqual({ contestId: 2001, index: 'A', topicId: 'binary-search' });
    expect(parseSolveTarget('/solve/2001/A', '?level=advanced')).toEqual({ contestId: 2001, index: 'A' });
    expect(solvePath(2001, 'A', undefined, undefined, 'advanced')).toBe('/solve/2001/A');
  });
});

describe('returning to the selected Practice context', () => {
  const target = { contestId: 2001, index: 'A', topicId: 'binary-search', level: 'advanced', returnTo: 'plan' } as const;

  it('preserves the source topic and level independently of the solve target through reload', () => {
    const state = solveHistoryState(target, '/practice', '?topic=prefix-sums&level=foundation');
    expect(state).toMatchObject({ ...target, practiceSelection: { topicId: 'prefix-sums', level: 'foundation' } });
    expect(practiceReturnPath(target, JSON.parse(JSON.stringify(state))))
      .toBe('/practice?topic=prefix-sums&level=foundation#daily-training-title');
    const next = solveHistoryState({ ...target, index: 'B' }, '/solve/2001/A', '', state);
    expect(next.practiceSelection).toEqual({ topicId: 'prefix-sums', level: 'foundation' });
  });

  it('retains section focus for each origin and uses the direct link fallback without source history', () => {
    for (const [returnTo, section] of [['home', 'practice-home-title'], ['plan', 'daily-training-title'],
      ['review', 'return-practice-title'], ['queue', 'review-queue-title']] as const) {
      expect(practiceReturnPath({ ...target, returnTo }, null)).toBe(`/practice#${section}`);
    }
    expect(practiceReturnPath({ contestId: 2001, index: 'A', topicId: 'binary-search', level: 'advanced' }, null))
      .toBe('/practice?topic=binary-search&level=advanced#practice-topic-problems');
    expect(practiceReturnPath({ contestId: 2001, index: 'A' }, null)).toBe('/practice');
  });

  it('rejects invalid history context and does not capture a non-Practice URL', () => {
    expect(solveHistoryState(target, '/settings', '?topic=prefix-sums&level=foundation')).not.toHaveProperty('practiceSelection');
    expect(solveHistoryState(target, '/practice', '?topic=prefix-sums&level=invalid')).not.toHaveProperty('practiceSelection');
    for (const state of [null, { page: 'practice', practiceSelection: { topicId: 'prefix-sums' } },
      { page: 'solve', practiceSelection: { topicId: '/settings' } },
      { page: 'solve', practiceSelection: { topicId: 'prefix-sums', level: 'invalid' } }]) {
      expect(practiceReturnPath(target, state)).toBe('/practice#daily-training-title');
    }
  });
});
