import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/testing/setup';
import { TransferChallenge } from '@/features/practice/components/TransferChallenge';
import TransferQueue from '@/features/practice/components/TransferQueue';
import { readTransfer, saveTransfer, TRANSFER_DELAY } from '@/features/practice/model/transferTask';
import { labDraftKey } from '@/features/practice/model/studyLab';
import { runLocalTests } from '@/features/solve/model/solutionRunner';
import { installTransferStorage } from './transfer-fixture';

vi.mock('@/features/solve/model/solutionRunner', () => ({ runLocalTests: vi.fn() }));

let now: number;
beforeEach(() => {
  installTransferStorage(); now = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  vi.mocked(runLocalTests).mockImplementation(async (_language, _source, cases) => cases.map(test => ({ ...test, verdict: 'passed' })) as never);
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('transfer practice journey', () => {
  it('schedules a delayed task, runs separate checks and records a reflection', async () => {
    render(<><TransferChallenge learningKey="guest" topic="sorting" /><TransferQueue learningKey="guest" /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Schedule transfer in 24 hours' }));
    expect(screen.queryByRole('button', { name: 'Start transfer task' })).not.toBeInTheDocument();
    expect(readTransfer('guest', 'sorting').progress?.dueAt).toBe(now + TRANSFER_DELAY);
    now += TRANSFER_DELAY;
    fireEvent(window, new Event('focus'));
    fireEvent.click(screen.getByRole('button', { name: 'Start transfer task' }));
    expect(screen.getByText('Closest sensor readings')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show hint 1' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Transfer code' }), { target: { value: 'code' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    await screen.findByText('2 of 2 examples passed.');
    expect(screen.getByRole('button', { name: 'Record transfer result' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Check transfer' }));
    await screen.findByText(/All local checks passed/);
    expect(vi.mocked(runLocalTests).mock.calls[1][2]).toHaveLength(5);
    fireEvent.change(screen.getByRole('textbox', { name: 'Explain your approach' }), { target: { value: 'Sort and compare neighbours.' } });
    now += 3000;
    fireEvent.click(screen.getByRole('button', { name: 'Record transfer result' }));
    expect(readTransfer('guest', 'sorting').progress).toMatchObject({ hintsUsed: 1, runs: 2, completedAt: now });
    expect(screen.getByText(/with hints · 2 local runs/)).toBeInTheDocument();
  });

  it.each([
    ['prefix-sums', 'Prefix sums', 'Daily balance queries'],
    ['binary-search', 'Binary search', 'Factory completion time'],
    ['graphs', 'Graphs', 'Relay reachability'],
  ] as const)('schedules %s without changing the selected target', (topic, label, title) => {
    const preference = 'cf-tracker-learning-v1:guest:example';
    localStorage.setItem(preference, JSON.stringify({ selectedTopic: 'sorting' }));
    render(<><TransferChallenge learningKey="one" topic={topic} /><TransferQueue learningKey="one" /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Schedule transfer in 24 hours' }));
    expect(screen.getByText(new RegExp(label + ' transfer'))).toBeInTheDocument();
    expect(readTransfer('two', topic).progress).toBeNull();
    expect(localStorage.getItem(preference)).toContain('"selectedTopic":"sorting"');
    now += TRANSFER_DELAY;
    fireEvent(window, new Event('focus'));
    fireEvent.click(screen.getByRole('button', { name: 'Start transfer task' }));
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(readTransfer('one', topic).progress?.startedAt).toBe(now);
  });

  it('keeps the queue scoped and rejects a result after another tab changes progress', async () => {
    const scheduled = saveTransfer('one', 'implementation', null, { type: 'schedule' }, now).progress!;
    now += TRANSFER_DELAY;
    const started = saveTransfer('one', 'implementation', scheduled, { type: 'start' }, now).progress!;
    let resolve!: (value: never) => void;
    vi.mocked(runLocalTests).mockImplementation(() => new Promise(done => { resolve = done; }));
    const view = render(<TransferChallenge learningKey="one" topic="implementation" />);
    fireEvent.click(screen.getByRole('button', { name: 'Check transfer' }));
    saveTransfer('one', 'implementation', started, { type: 'hint' }, now);
    resolve([{ verdict: 'passed' }] as never);
    await screen.findByText(/another tab/);
    expect(screen.getByRole('button', { name: 'Record transfer result' })).toBeDisabled();
    view.unmount();
    render(<TransferQueue learningKey="two" />);
    expect(screen.queryByText(/Implementation transfer/)).not.toBeInTheDocument();
  });

  it('shows the Java runtime credit before running and removes it for other languages', () => {
    const scheduled = saveTransfer('one', 'binary-search', null, { type: 'schedule' }, now).progress!;
    now += TRANSFER_DELAY;
    saveTransfer('one', 'binary-search', scheduled, { type: 'start' }, now);
    render(<TransferChallenge learningKey="one" topic="binary-search" />);
    const language = screen.getByRole('combobox', { name: 'Language' });
    expect(screen.queryByRole('link', { name: 'Built with CheerpJ' })).not.toBeInTheDocument();
    fireEvent.change(language, { target: { value: 'java17' } });
    expect(screen.getByRole('link', { name: 'Built with CheerpJ' })).toHaveAttribute('href', 'https://cheerpj.com');
    expect(runLocalTests).not.toHaveBeenCalled();
    fireEvent.change(language, { target: { value: 'python3' } });
    expect(screen.queryByRole('link', { name: 'Built with CheerpJ' })).not.toBeInTheDocument();
  });

  it('allows retry after runtime failure and requires a new check after editing', async () => {
    const scheduled = saveTransfer('one', 'sorting', null, { type: 'schedule' }, now).progress!;
    now += TRANSFER_DELAY;
    saveTransfer('one', 'sorting', scheduled, { type: 'start' }, now);
    vi.mocked(runLocalTests).mockRejectedValueOnce(new Error('Runtime unavailable'))
      .mockResolvedValueOnce([{ verdict: 'failed' }] as never);
    render(<TransferChallenge learningKey="one" topic="sorting" />);
    fireEvent.click(screen.getByRole('button', { name: 'Check transfer' }));
    await screen.findByText('Runtime unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Check transfer' }));
    await screen.findByText(/Some local checks failed/);
    fireEvent.click(screen.getByRole('button', { name: 'Check transfer' }));
    await screen.findByText(/All local checks passed/);
    fireEvent.change(screen.getByRole('textbox', { name: 'Explain your approach' }), { target: { value: 'Compare neighbors.' } });
    expect(screen.getByRole('button', { name: 'Record transfer result' })).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Transfer code' }), { target: { value: 'changed' } });
    expect(screen.getByRole('button', { name: 'Record transfer result' })).toBeDisabled();
    expect(readTransfer('one', 'sorting').progress?.runs).toBe(2);
  });

  it('requires confirmation to delete and preserves other profiles', () => {
    saveTransfer('one', 'sorting', null, { type: 'schedule' }, now);
    saveTransfer('two', 'sorting', null, { type: 'schedule' }, now);
    for (const language of ['cpp17', 'python3', 'java17'] as const) {
      localStorage.setItem(labDraftKey('one', 'transfer-sorting', language), JSON.stringify({ source: 'one' }));
      localStorage.setItem(labDraftKey('two', 'transfer-sorting', language), JSON.stringify({ source: 'two' }));
    }
    render(<TransferChallenge learningKey="one" topic="sorting" />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete transfer record' }));
    expect(readTransfer('one', 'sorting').progress).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete record' }));
    expect(readTransfer('one', 'sorting').progress).toBeNull();
    expect(readTransfer('two', 'sorting').progress).not.toBeNull();
    for (const language of ['cpp17', 'python3', 'java17'] as const) {
      expect(localStorage.getItem(labDraftKey('one', 'transfer-sorting', language))).toBeNull();
      expect(localStorage.getItem(labDraftKey('two', 'transfer-sorting', language))).toContain('two');
    }
  });
});
