import { describe, expect, it } from 'vitest';
import type { LocalTestResult } from '@/features/solve/model/solutionRunner';
import { nextTestExperiment } from '@/features/solve/model/testExperiment';

const failed: LocalTestResult = {
  id: 'sample-1', label: 'Sample 1', input: '1\n', expected: '3\n', actual: '4\n',
  stderr: '', exitCode: 0, durationMs: 1, verdict: 'failed', comparison: 'tokens',
};

describe('next local test experiment', () => {
  it.each([
    [{ expected: 'a b\n', actual: 'a\nb\n', comparison: 'exact' as const }, /spaces, line breaks/],
    [{ expected: '1 2 3', actual: '1 2' }, /how many answers/],
    [{ expected: '1 2', actual: '1 2 debug' }, /extra print or debug/],
    [{ expected: 'YES', actual: 'yes' }, /spelling and letter case/],
    [{ expected: '1000000000', actual: '-1' }, /numeric bounds/],
    [{ expected: 'abc', actual: 'xyz' }, /smaller valid case/],
    [{ expected: 'a', actual: '' }, /how many answers/],
    [{ expected: '', actual: 'a' }, /extra print or debug/],
  ])('offers a bounded experiment for %o', (changes, pattern) => {
    expect(nextTestExperiment({ ...failed, ...changes })).toMatch(pattern);
  });

  it('separates runtime errors and successful or unchecked results', () => {
    expect(nextTestExperiment({ ...failed, verdict: 'error' })).toMatch(/first error in standard error/);
    expect(nextTestExperiment({ ...failed, verdict: 'passed' })).toBeNull();
    expect(nextTestExperiment({ ...failed, verdict: 'ran' })).toBeNull();
  });
});
