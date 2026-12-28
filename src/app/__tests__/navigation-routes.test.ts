import { describe, expect, it } from 'vitest';
import { parseSolveTarget, pathToPage, solvePath } from '@/app/navigation';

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
