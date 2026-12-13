import { describe, expect, it } from 'vitest';
import { parseSolveTarget, pathToPage, solvePath } from '@/lib/navigation';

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
});
