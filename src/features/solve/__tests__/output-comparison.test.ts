import { describe, expect, it } from 'vitest';
import { compareProgramOutput, describeTestResult, type LocalTestResult } from '@/features/solve/model/solutionRunner';

describe('local output comparison', () => {
  it('supports token and exact comparison with normalized line endings', () => {
    expect(compareProgramOutput(' 1\n2\n', '1 2')).toBe(true);
    expect(compareProgramOutput(' 1\n2\n', '1 2', 'exact')).toBe(false);
    expect(compareProgramOutput('1\r\n2\r\n', '1\n2\n', 'exact')).toBe(true);
  });

  it('points to the first mismatch with bounded output excerpts', () => {
    const result = { id: 's', label: 'Sample', input: '', expected: 'a b', actual: 'a c', stderr: '',
      exitCode: 0, durationMs: 1, verdict: 'failed', comparison: 'tokens' } as LocalTestResult;
    expect(describeTestResult(result)).toContain('First differing token 2');
    expect(describeTestResult({ ...result, comparison: 'exact' })).toContain('character 3');
    expect(describeTestResult({ ...result, expected: 'x'.repeat(1000), actual: '' }).length).toBeLessThan(150);
  });
});
