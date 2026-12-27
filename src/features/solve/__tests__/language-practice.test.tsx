import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LanguageStudy } from '@/features/solve/components/LanguageStudy';
import { languageExample } from '@/features/solve/model/languageExamples';
import { compareProgramOutput, describeTestResult, type LocalTestResult } from '@/features/solve/model/solutionRunner';
import { diagnosticHint, SOLUTION_LANGUAGES, starterSource } from '@/features/solve/model/solutionLanguage';

const result: LocalTestResult = { id: 'a', label: 'Sample 1', input: '', expected: '1 2\n', actual: '1 3\n',
  stderr: '', exitCode: 0, durationMs: 10, verdict: 'failed' };

describe('language practice', () => {
  it('provides independent starters and examples for every supported language', () => {
    for (const { value } of SOLUTION_LANGUAGES) {
      expect(starterSource(value)).toContain('Read ');
      const example = languageExample({ contestId: 279, index: 'B' }, value)!;
      expect(example.source).not.toContain('Read input and print the answer.');
      expect(example.complexity).toContain('O(n)');
      expect(languageExample({ contestId: 999, index: 'A' }, value)).toBeNull();
    }
  });

  it('previews another language without modifying the editor', () => {
    render(<LanguageStudy target={{ contestId: 4, index: 'A' }} language="cpp17" />);
    const code = screen.getByLabelText('Language reference code');
    expect(code).toHaveTextContent('cin >> w');
    fireEvent.change(screen.getByLabelText('Reference language'), { target: { value: 'python3' } });
    expect(code).toHaveTextContent('int(next(tokens))');
    expect(screen.getByText(/O\(1\) time/)).toBeInTheDocument();
  });

  it('explains missing, differing and whitespace equivalent output', () => {
    expect(compareProgramOutput('1\n 2', '1 2')).toBe(true);
    expect(describeTestResult(result)).toContain('First differing token 2');
    expect(describeTestResult({ ...result, actual: '1' })).toContain('(end of output)');
    expect(describeTestResult({ ...result, verdict: 'ran' })).toContain('without an expected answer');
    expect(describeTestResult({ ...result, verdict: 'error' })).toContain('standard error');
    expect(describeTestResult({ ...result, verdict: 'passed' })).toContain('matches');
  });

  it('offers language specific advice only for recognized diagnostics', () => {
    expect(diagnosticHint('python3', 'IndentationError: unexpected indent')).toContain('indentation');
    expect(diagnosticHint('java17', 'error: cannot find symbol')).toContain('scope');
    expect(diagnosticHint('cpp17', 'undefined reference to solve')).toContain('definition');
    expect(diagnosticHint('cpp17', 'Network unavailable')).toBeNull();
  });
});
