import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '@/testing/setup';
import { Solve } from '@/features/solve/Solve';
import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import * as statementReader from '@/features/solve/model/statementReader';
import * as extension from '@/features/solve/model/codeforcesExtension';
import * as runner from '@/features/solve/model/solutionRunner';
import type { ProblemStatement } from '@/shared/types';

vi.mock('@/features/solve/components/SolutionEditor', () => ({
  SolutionEditor: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Solution code" value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

const DRAFT_STORAGE_KEY = 'cf-tracker-solution-drafts';
const TARGET = { contestId: 1801, index: 'A' };
const statement: ProblemStatement = {
  contest_id: 1801,
  index: 'A',
  name: 'First Problem',
  statement_html: '<p>Read two integers.</p>',
  samples: [{ input: '1 2\n', output: '3\n' }],
  source_url: 'https://codeforces.com/problemset/problem/1801/A',
};

function renderSolve() {
  return renderWithProviders(<Solve target={TARGET} handle="tourist" onBack={vi.fn()} onRefreshSubmissions={vi.fn()} />);
}

function lastStoredValue(key: string): string | undefined {
  return vi.mocked(localStorage.setItem).mock.calls.filter(([storedKey]) => storedKey === key).at(-1)?.[1];
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  const values = new Map<string, string>();
  vi.mocked(localStorage.getItem).mockImplementation((key) => values.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { values.set(key, value); });
  vi.mocked(localStorage.removeItem).mockImplementation((key) => { values.delete(key); });
  vi.mocked(localStorage.clear).mockImplementation(() => { values.clear(); });
  vi.spyOn(cfApi, 'getProblemStatement').mockResolvedValue(statement);
  vi.spyOn(statementReader, 'fetchProblemStatementFromReader').mockRejectedValue(new Error('Reader unavailable.'));
  vi.spyOn(extension, 'probeCodeforcesExtension').mockResolvedValue(false);
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('in-site problem solver', () => {
  it('imports a reviewed bundle locally without losing other languages or existing tests', async () => {
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'existing C++' } });
    fireEvent.change(screen.getByPlaceholderText('Paste custom input'), { target: { value: 'existing input' } });
    fireEvent.change(screen.getByPlaceholderText('Optional expected output'), { target: { value: 'existing output' } });
    const bundle = {
      format: 'cf-tracker-solve-draft', version: 1, contestId: 1801, index: 'A',
      language: 'python3', source: 'print(42)', comparison: 'exact',
      tests: [{ input: 'existing input', expected: 'existing output' }, { input: 'new input', expected: '42' }],
    };
    const file = { size: 200, text: async () => JSON.stringify(bundle) };
    fireEvent.change(screen.getByLabelText('Choose a Solve draft bundle'), { target: { files: [file] } });
    const apply = await screen.findByRole('button', { name: 'Apply draft bundle' });
    expect(screen.getByLabelText('Solution code')).toHaveValue('existing C++');
    fireEvent.click(apply);
    expect(screen.getByLabelText('Solution code')).toHaveValue('print(42)');
    expect(screen.getByLabelText('Language')).toHaveValue('python3');
    expect(screen.getByLabelText('Output comparison')).toHaveValue('exact');
    expect(screen.getAllByPlaceholderText('Paste custom input').map(input => (input as HTMLTextAreaElement).value))
      .toEqual(['existing input', 'new input']);
    const drafts = JSON.parse(lastStoredValue(DRAFT_STORAGE_KEY) ?? '{}') as Record<string, string>;
    expect(drafts[JSON.stringify(['1801-A', 'cpp17'])]).toBe('existing C++');
    expect(drafts[JSON.stringify(['1801-A', 'python3'])]).toBe('print(42)');
  });

  it('downloads the current draft locally with the selected language filename', async () => {
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'local source' } });
    const create = vi.fn(() => 'blob:local-draft');
    const revoke = vi.fn();
    const OriginalURL = URL;
    vi.stubGlobal('URL', Object.assign(class extends OriginalURL {}, { createObjectURL: create, revokeObjectURL: revoke }));
    let filename = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { filename = this.download; });
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Download draft' }));
      expect(filename).toBe('solution.cpp');
      expect(create).toHaveBeenCalledWith(expect.any(Blob));
      expect(screen.getByText(/Draft download requested/)).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(revoke).toHaveBeenCalledWith('blob:local-draft');
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
  it('copies a public sample into a new editable custom test without replacing existing tests', async () => {
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.change(screen.getByPlaceholderText('Paste custom input'), { target: { value: 'custom input' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy sample 1 to a custom test' }));
    const inputs = screen.getAllByPlaceholderText('Paste custom input');
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toHaveValue('custom input');
    expect(inputs[1]).toHaveValue('1 2\n');
    expect(screen.getAllByPlaceholderText('Optional expected output')[1]).toHaveValue('3\n');
  });

  it('guides a boundary test without replacing existing tests or running code', async () => {
    const run = vi.spyOn(runner, 'runLocalTests');
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    const original = screen.getByPlaceholderText('Paste custom input');
    fireEvent.change(original, { target: { value: 'existing' } });
    fireEvent.click(screen.getByText('Design a custom test'));
    expect(screen.queryByRole('button', { name: 'Add blank custom test' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Test goal'), { target: { value: 'boundary' } });
    expect(screen.getByRole('status')).toHaveTextContent('stated limit');
    fireEvent.click(screen.getByRole('button', { name: 'Add blank custom test' }));
    const inputs = screen.getAllByPlaceholderText('Paste custom input');
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toHaveValue('existing');
    expect(inputs[1]).toHaveValue('');
    expect(inputs[1]).toHaveFocus();
    expect(run).not.toHaveBeenCalled();
  });

  it('keeps the active draft when comparing another language reference', async () => {
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    const editor = screen.getByLabelText('Solution code');
    fireEvent.change(editor, { target: { value: 'int main() { return 42; }' } });
    fireEvent.change(screen.getByLabelText('Reference language'), { target: { value: 'java17' } });
    expect(editor).toHaveValue('int main() { return 42; }');
    expect(screen.getByLabelText('Language')).toHaveValue('cpp17');
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'java17' } });
    expect((editor as HTMLTextAreaElement).value).toContain('public class Main');
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'cpp17' } });
    expect(editor).toHaveValue('int main() { return 42; }');
  });

  it('allows guest editing while requiring a profile for official submission', async () => {
    renderWithProviders(<Solve target={TARGET} handle="" onBack={vi.fn()} onRefreshSubmissions={vi.fn()} />);
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'print(3)' } });
    expect(screen.getByRole('button', { name: 'Run tests' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Submit to Codeforces' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Connect a profile to submit' })).toBeInTheDocument();
  });

  it('shows the statement and stores independent drafts for each language', async () => {
    renderSolve();
    expect(await screen.findByRole('heading', { name: 'First Problem' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'int answer = 3;' } });
    const draftsAfterCpp = JSON.parse(lastStoredValue(DRAFT_STORAGE_KEY) ?? '{}') as Record<string, string>;
    expect(draftsAfterCpp[JSON.stringify(['1801-A', 'cpp17'])]).toBe('int answer = 3;');

    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'python3' } });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'print(1 + 2)' } });
    const drafts = JSON.parse(lastStoredValue(DRAFT_STORAGE_KEY) ?? '{}') as Record<string, string>;
    expect(drafts[JSON.stringify(['1801-A', 'cpp17'])]).toBe('int answer = 3;');
    expect(drafts[JSON.stringify(['1801-A', 'python3'])]).toBe('print(1 + 2)');
  });

  it('keeps drafts across language switches when storage fails and retries saving', async () => {
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    const save = vi.mocked(localStorage.setItem).getMockImplementation();
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new Error('Storage full'); });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'int answer = 42;' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Browser storage is unavailable');
    const beforeReload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(beforeReload);
    expect(beforeReload.defaultPrevented).toBe(true);
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'python3' } });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'print(42)' } });
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'cpp17' } });
    expect(screen.getByLabelText('Solution code')).toHaveValue('int answer = 42;');
    vi.mocked(localStorage.setItem).mockImplementation(save!);
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving locally' }));
    expect(screen.queryByText('Browser storage is unavailable.', { exact: false })).not.toBeInTheDocument();
    const afterReload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterReload);
    expect(afterReload.defaultPrevented).toBe(false);
    const drafts = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) ?? '{}') as Record<string, string>;
    expect(drafts[JSON.stringify(['1801-A', 'cpp17'])]).toBe('int answer = 42;');
    expect(drafts[JSON.stringify(['1801-A', 'python3'])]).toBe('print(42)');
  });

  it('does not replace saved drafts with starters when reading storage fails', async () => {
    const original = { [JSON.stringify(['1801-A', 'cpp17'])]: 'saved source', [JSON.stringify(['1802-B', 'python3'])]: 'other source' };
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(original));
    const read = vi.mocked(localStorage.getItem).getMockImplementation();
    vi.mocked(localStorage.getItem).mockImplementation(() => { throw new Error('Storage blocked'); });
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    expect(screen.getByText(/Saved drafts or tests could not be read/)).toBeInTheDocument();
    vi.mocked(localStorage.getItem).mockImplementation(read!);
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading locally' }));
    expect(screen.getByLabelText('Solution code')).toHaveValue('saved source');
    expect(JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY)!)).toEqual(original);
  });

  it('merges unreadable drafts on recovery and retains the previous conflicting version', async () => {
    const key = JSON.stringify(['1801-A', 'cpp17']);
    const other = JSON.stringify(['1802-B', 'python3']);
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ [key]: 'old source', [other]: 'other source' }));
    const read = vi.mocked(localStorage.getItem).getMockImplementation();
    vi.mocked(localStorage.getItem).mockImplementation(() => { throw new Error('Storage blocked'); });
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'new source' } });
    vi.mocked(localStorage.getItem).mockImplementation(read!);
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving locally' }));
    expect(JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY)!)).toEqual({ [key]: 'new source', [other]: 'other source' });
    expect(screen.getByLabelText('Previous saved solution')).toHaveValue('old source');
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading locally' }));
  });

  it('does not roll back another draft changed while local saving was blocked', async () => {
    const key = JSON.stringify(['1801-A', 'cpp17']);
    const other = JSON.stringify(['1802-B', 'python3']);
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ [key]: 'old source', [other]: 'old other' }));
    const save = vi.mocked(localStorage.setItem).getMockImplementation();
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new Error('Storage full'); });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'new source' } });
    vi.mocked(localStorage.setItem).mockImplementation(save!);
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ [key]: 'old source', [other]: 'updated elsewhere' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving locally' }));
    expect(JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY)!)).toEqual({ [key]: 'new source', [other]: 'updated elsewhere' });
  });

  it('requires an explicit check before retrying an ambiguous submission', async () => {
    vi.mocked(extension.probeCodeforcesExtension).mockResolvedValue(true);
    const queue = vi.spyOn(extension, 'queueCodeforcesSubmission').mockRejectedValue(new Error('Acknowledgement timed out.'));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Submit to Codeforces' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('Check Codeforces submissions');
    expect(screen.getByRole('button', { name: 'Submission status unknown' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'I checked, allow another submission' }));
    expect(screen.getByRole('button', { name: 'Submit to Codeforces' })).toBeEnabled();
    expect(queue).toHaveBeenCalledTimes(1);
  });

  it('keeps a submission locked across navigation and accepts its late result', async () => {
    vi.mocked(extension.probeCodeforcesExtension).mockResolvedValue(true);
    const queue = vi.spyOn(extension, 'queueCodeforcesSubmission').mockResolvedValue();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const first = renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Submit to Codeforces' })); });
    const requestId = queue.mock.calls[0]![0].requestId;
    first.unmount();
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    expect(screen.getByRole('button', { name: 'Submission status unknown' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Check Codeforces submissions' })).toBeInTheDocument();
    act(() => { window.dispatchEvent(new MessageEvent('message', { source: window, origin: window.location.origin,
      data: { source: 'cf-tracker-companion', type: 'submission-result', requestId, submissionId: 123 } })); });
    expect(screen.getByRole('button', { name: 'Submit to Codeforces' })).toBeEnabled();
    expect(screen.getByText(/Codeforces received submission 123/)).toBeInTheDocument();
    expect(queue).toHaveBeenCalledTimes(1);
  });

  it('scopes pending submission locks by handle and problem and ignores stale clears', () => {
    extension.rememberPendingSubmission('Example', 2000, 'A', 'request-one');
    expect(extension.getPendingSubmission('example', 2000, 'A')).toBe('request-one');
    expect(extension.getPendingSubmission('another', 2000, 'A')).toBeNull();
    expect(extension.getPendingSubmission('example', 2000, 'B')).toBeNull();
    extension.clearPendingSubmission('example', 2000, 'A', 'stale-request');
    expect(extension.getPendingSubmission('example', 2000, 'A')).toBe('request-one');
    extension.clearPendingSubmission('example', 2000, 'A', 'request-one');
    expect(extension.getPendingSubmission('example', 2000, 'A')).toBeNull();
  });

  it('ignores delayed test results and progress after the solution changes', async () => {
    let finish!: (value: runner.LocalTestResult[]) => void;
    let progress!: (message: string) => void;
    let signal: AbortSignal | undefined;
    const run = vi.spyOn(runner, 'runLocalTests').mockImplementation((_language, _source, _cases, onProgress, runSignal) => {
      progress = onProgress;
      signal = runSignal;
      return new Promise(resolve => { finish = resolve; });
    });
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.click(screen.getByRole('button', { name: 'Run tests' }));
    expect(screen.getByRole('button', { name: 'Stop run' })).toBeVisible();
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'python3' } });
    expect(signal?.aborted).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('solution or tests changed');
    await act(async () => {
      progress('old progress');
      finish([{ id: 'sample-1', label: 'Old result', input: '1', expected: '2', actual: '3',
        stderr: '', exitCode: 0, durationMs: 1, verdict: 'failed' }]);
    });
    expect(screen.queryByText('Old result')).not.toBeInTheDocument();
    expect(screen.queryByText('old progress')).not.toBeInTheDocument();
    expect(screen.queryByText(/First differing token/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'cpp17' } });
    expect(screen.queryByText('Old result')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('solution or tests changed');
    expect(screen.getByRole('button', { name: 'Run tests' })).toBeEnabled();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('stops a run immediately and ignores its late failure', async () => {
    let fail!: (reason: Error) => void;
    let signal: AbortSignal | undefined;
    vi.spyOn(runner, 'runLocalTests').mockImplementation((_language, _source, _cases, _progress, runSignal) => {
      signal = runSignal;
      return new Promise((_resolve, reject) => { fail = reject; });
    });
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.click(screen.getByRole('button', { name: 'Run tests' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop run' }));
    expect(signal?.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Run tests' })).toBeEnabled();
    await act(async () => { fail(new Error('old failure')); });
    expect(screen.queryByText(/old failure/)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Run stopped');
  });

  it.each(['source', 'custom input'] as const)('cancels a run when %s changes', async (field) => {
    let finish!: (value: runner.LocalTestResult[]) => void;
    let signal: AbortSignal | undefined;
    vi.spyOn(runner, 'runLocalTests').mockImplementation((_language, _source, _cases, _progress, runSignal) => {
      signal = runSignal;
      return new Promise(resolve => { finish = resolve; });
    });
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.click(screen.getByRole('button', { name: 'Run tests' }));
    const fieldElement = field === 'source' ? screen.getByLabelText('Solution code') : screen.getAllByPlaceholderText('Paste custom input')[0]!;
    fireEvent.change(fieldElement, { target: { value: 'changed' } });
    expect(signal?.aborted).toBe(true);
    await act(async () => { finish([]); });
    expect(screen.getByRole('status')).toHaveTextContent('solution or tests changed');
    expect(screen.getByRole('button', { name: 'Run tests' })).toBeEnabled();
  });

  it('passes public sample cases to the in-browser runner', async () => {
    const run = vi.spyOn(runner, 'runLocalTests').mockResolvedValue([]);
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: 'int main() { return 0; }' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run tests' }));
      await Promise.resolve();
    });
    expect(run.mock.calls[0][0]).toBe('cpp17');
    expect(run.mock.calls[0][1]).toBe('int main() { return 0; }');
    expect(run.mock.calls[0][2]).toEqual([{ id: 'sample-1', label: 'Sample 1', input: '1 2\n', expected: '3\n', comparison: 'tokens' }]);
  });

  it('announces all verdict counts and guides the learner to the first failed example', async () => {
    const result = { id: 'sample-1', label: 'Sample 1', input: '1 2\n', expected: '3\n', actual: '4\n',
      stderr: '', exitCode: 0, durationMs: 1, verdict: 'failed' } as const;
    vi.spyOn(runner, 'runLocalTests').mockResolvedValue([
      result,
      { ...result, id: 'sample-2', label: 'Sample 2', actual: '3\n', verdict: 'passed' },
      { ...result, id: 'sample-3', label: 'Sample 3', stderr: 'fixture error', exitCode: 1, verdict: 'error' },
      { ...result, id: 'custom-1', label: 'Custom 1', expected: '', verdict: 'ran' },
    ]);
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.click(screen.getByRole('button', { name: 'Run tests' }));
    const status = await screen.findByText(/1 passed · 1 failed · 1 runtime error · 1 ran without expected output/);
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveTextContent('Review Sample 1 in Tests. First differing token 1');
    expect(status).toHaveTextContent('Next experiment: Calculate the first differing value by hand');
    expect(screen.getByText(/Next experiment · Calculate the first differing value/)).toBeInTheDocument();
    expect(screen.getByText('Sample 1', { exact: true }).closest('[aria-live]')).toBeNull();
    expect(screen.getAllByLabelText('Program output')).toHaveLength(4);
  });

  it('announces runtime errors and directs the learner to standard error', async () => {
    vi.spyOn(runner, 'runLocalTests').mockResolvedValue([{
      id: 'sample-1', label: 'Sample 1', input: '1 2\n', expected: '3\n', actual: '',
      stderr: 'fixture error', exitCode: 1, durationMs: 1, verdict: 'error',
    }]);
    renderSolve();
    await screen.findByRole('heading', { name: 'First Problem' });
    fireEvent.click(screen.getByRole('button', { name: 'Run tests' }));
    const status = await screen.findByText(/0 passed · 1 runtime error/);
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveTextContent('Review Sample 1 in Tests. The program exited with an error. Check standard error');
  });

  it('shows a problem-specific message for a missing public statement', async () => {
    vi.mocked(cfApi.getProblemStatement).mockRejectedValue(new ApiError({
      kind: 'not-found', message: 'User not found. Please check the handle.', status: 404,
    }));
    renderSolve();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The public statement for 1801A was not found. Check that this is a standard public Codeforces problem.'
    );
    expect(screen.queryByText('User not found. Please check the handle.')).not.toBeInTheDocument();
  });

  it('does not bind statement loading to React Query cancellation while the editor mounts', async () => {
    renderSolve();

    expect(await screen.findByRole('heading', { name: 'First Problem' })).toBeInTheDocument();
    expect(cfApi.getProblemStatement).toHaveBeenCalledWith(1801, 'A');
  });

  it('replaces a canceled request message with a retry action', async () => {
    const canceled = Object.assign(new Error('canceled'), { name: 'CanceledError', code: 'ERR_CANCELED' });
    vi.mocked(cfApi.getProblemStatement).mockRejectedValueOnce(canceled).mockResolvedValueOnce(statement);
    renderSolve();

    expect(await screen.findByRole('button', { name: 'Retry statement' })).toBeInTheDocument();
    expect(screen.queryByText('canceled')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry statement' }));

    expect(await screen.findByRole('heading', { name: 'First Problem' })).toBeInTheDocument();
    expect(cfApi.getProblemStatement).toHaveBeenCalledTimes(2);
  });

  it('only contacts the third-party reader after explicit consent', async () => {
    vi.mocked(cfApi.getProblemStatement).mockRejectedValue(new ApiError({
      kind: 'unreachable', message: 'Backend is unreachable.', status: 502,
    }));
    vi.mocked(statementReader.fetchProblemStatementFromReader).mockResolvedValue({
      ...statement,
      name: 'Browser fallback',
      statement_html: '<p>Loaded through the website reader.</p>',
    });
    renderSolve();

    const load = await screen.findByRole('button', { name: 'Load third-party statement' });
    expect(statementReader.fetchProblemStatementFromReader).not.toHaveBeenCalled();
    expect(screen.getByText(/codewithsathya.github.io/)).toBeInTheDocument();
    fireEvent.click(load);

    expect(await screen.findByRole('heading', { name: 'Browser fallback' })).toBeInTheDocument();
    expect(screen.getByText('Loaded through the website reader.')).toBeInTheDocument();
    expect(statementReader.fetchProblemStatementFromReader).toHaveBeenCalledWith(1801, 'A');
  });

  it('shows a retry action when both statement sources are unavailable', async () => {
    vi.mocked(cfApi.getProblemStatement).mockRejectedValue(new ApiError({
      kind: 'unreachable', message: 'Backend is unreachable.', status: 502,
    }));
    vi.mocked(statementReader.fetchProblemStatementFromReader).mockRejectedValue(new Error('Reader unavailable.'));
    renderSolve();

    fireEvent.click(await screen.findByRole('button', { name: 'Load third-party statement' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Reader unavailable.'
    );
    expect(screen.getByRole('button', { name: 'Retry statement' })).toBeInTheDocument();
    expect(statementReader.fetchProblemStatementFromReader).toHaveBeenCalledWith(1801, 'A');
  });
});
