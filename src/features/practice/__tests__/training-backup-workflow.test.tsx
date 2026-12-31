import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@/testing/setup';
import { waitFor } from '@testing-library/react';
import { PracticeLearningPath } from '@/features/practice/components/PracticeLearningPath';
import { createTrainingBackup, type BackupProfile } from '@/features/practice/model/trainingBackup';
import { emptyTrainingState, trainingStorageKey, type MistakeEntry } from '@/features/practice/model/trainingStore';
import { createReview } from '@/features/practice/model/reviewScheduler';
import { isTrainingSyncOff } from '@/features/practice/model/useTrainingSync';
import { useTrainingState } from '@/features/practice/model/useTrainingState';
import { trainingSyncApi } from '@/features/practice/model/trainingSyncApi';

vi.mock('@/features/practice/components/WeeklyDashboard', () => ({ WeeklyDashboard: () => null }));
vi.mock('@/features/practice/components/ContestPreparation', () => ({ ContestPreparation: () => null }));

vi.mock('@/features/practice/model/trainingSyncApi', () => ({
  trainingSyncApi: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const store = new Map<string, string>();
const profile: BackupProfile = { accountId: 'account-a', handle: 'tourist' };
const key = trainingStorageKey(profile.accountId, profile.handle);
const now = 1_700_000_000_000;
const entry: MistakeEntry = { id: 'new', topicId: 'graphs', category: 'Edge case', note: 'Check boundaries',
  resolved: false, createdAt: now, updatedAt: now };
const incoming = { ...emptyTrainingState(), journal: [entry],
  cards: [createReview({ contestId: 1001, index: 'A', name: 'Example' }, 'graphs', 'manual', now)] };
const targetChange = vi.fn();
const props = { ...profile, rating: 1200, target: 1700, customTarget: true, hasProfile: true,
  onTargetChange: targetChange, problems: [], problemsLoading: false, problemsFailed: false, submissions: [],
  submissionsLoading: false, queued: [], onSave: vi.fn(), saving: false };

function fileFor(text: string, size?: number) {
  const file = new File([text], 'backup.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { configurable: true, value: () => Promise.resolve(text) });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
}
function fileText(p: BackupProfile = profile) {
  const result = createTrainingBackup(p, incoming, now);
  if (result.error !== null) throw new Error(result.error);
  return result.value;
}
async function tools() {
  fireEvent.click(screen.getByText('Goals, insights and tools'));
  return screen.findByRole('region', { name: 'Local training backup' });
}
async function select(region: HTMLElement, text = fileText()) {
  fireEvent.change(within(region).getByLabelText('Choose a training backup to preview'), { target: { files: [fileFor(text)] } });
  await within(region).findByRole('heading', { name: 'Backup preview' });
}

beforeEach(() => {
  store.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => store.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, v) => { store.set(k, v); });
  vi.mocked(localStorage.removeItem).mockImplementation(k => { store.delete(k); });
  vi.mocked(trainingSyncApi.get).mockReset().mockReturnValue(new Promise(() => {}));
  vi.mocked(trainingSyncApi.put).mockReset();
  vi.mocked(trainingSyncApi.delete).mockReset();
  targetChange.mockClear();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('training backup workflow', () => {
  it('previews before merging locally and keeps targets and settings untouched', async () => {
    render(<PracticeLearningPath {...props} />);
    const region = await tools();
    await select(region);
    expect(within(region).getByText('Review cards to add · 1')).toBeInTheDocument();
    expect(within(region).getByText('Journal entries to add · 1')).toBeInTheDocument();
    expect(store.has(key)).toBe(false);
    fireEvent.click(within(region).getByRole('button', { name: 'Confirm local merge' }));
    expect(within(region).getByRole('status')).toHaveTextContent(/merged locally/);
    expect(JSON.parse(store.get(key)!)).toMatchObject({ journal: [entry], cards: incoming.cards, plan: null, minutes: 60 });
    expect(targetChange).not.toHaveBeenCalled();
    expect(trainingSyncApi.get).not.toHaveBeenCalled();
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
  });

  it('rejects another profile, malformed files and oversized files without writing', async () => {
    render(<PracticeLearningPath {...props} />);
    const region = await tools();
    const input = within(region).getByLabelText('Choose a training backup to preview');
    fireEvent.change(input, { target: { files: [fileFor(fileText({ accountId: 'account-b', handle: 'tourist' }))] } });
    expect(await within(region).findByRole('alert')).toHaveTextContent(/different account/);
    fireEvent.change(input, { target: { files: [fileFor('{bad')] } });
    expect(await within(region).findByRole('alert')).toHaveTextContent(/JSON/);
    fireEvent.change(input, { target: { files: [fileFor('{}', 2 * 1024 * 1024 + 1)] } });
    expect(within(region).getByRole('alert')).toHaveTextContent(/2 MB/);
    expect(store.has(key)).toBe(false);
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
  });

  it('blocks a merge while a journal draft is open and rechecks stale local data', async () => {
    render(<PracticeLearningPath {...props} />);
    const region = await tools();
    await select(region);
    fireEvent.click(screen.getByRole('button', { name: 'Load mistake journal' }));
    const journal = await screen.findByRole('region', { name: 'Mistake journal' });
    fireEvent.click(within(journal).getByRole('button', { name: 'Add journal entry' }));
    expect(within(region).getByRole('button', { name: 'Confirm local merge' })).toBeDisabled();
    fireEvent.click(within(journal).getByRole('button', { name: 'Cancel' }));
    store.set(key, JSON.stringify({ ...emptyTrainingState(), minutes: 30 }));
    fireEvent.click(within(region).getByRole('button', { name: 'Confirm local merge' }));
    expect(within(region).getByRole('alert')).toHaveTextContent(/Training changed/);
    expect(JSON.parse(store.get(key)!)).toMatchObject({ minutes: 30, journal: [] });
  });

  it('requires sync to be off and never uploads the restored copy', async () => {
    const meta = 'cf-tracker-training-sync-v1:account-a:tourist';
    store.set(meta, JSON.stringify({ enabled: true, revision: null, fingerprint: null }));
    render(<PracticeLearningPath {...props} />);
    const region = await tools();
    await select(region);
    expect(within(region).getByRole('button', { name: 'Confirm local merge' })).toBeDisabled();
    expect(isTrainingSyncOff('account-a', 'tourist')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Disable sync' }));
    fireEvent.click(within(region).getByRole('button', { name: 'Confirm local merge' }));
    expect(within(region).getByRole('status')).toHaveTextContent(/merged locally/);
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
    expect(isTrainingSyncOff('account-a', 'tourist')).toBe(true);
    store.set(meta, '{bad');
    expect(isTrainingSyncOff('account-a', 'tourist')).toBe(false);
  });

  it('ignores a delayed file read after switching profiles', async () => {
    let resolve!: (text: string) => void;
    const file = fileFor('');
    Object.defineProperty(file, 'text', { value: () => new Promise<string>(done => { resolve = done; }) });
    const { rerender } = render(<PracticeLearningPath {...props} />);
    const region = await tools();
    fireEvent.change(within(region).getByLabelText('Choose a training backup to preview'), { target: { files: [file] } });
    rerender(<PracticeLearningPath {...props} accountId="account-b" handle="other" />);
    await act(async () => { resolve(fileText()); });
    expect(screen.queryByRole('heading', { name: 'Backup preview' })).not.toBeInTheDocument();
    expect(store.has(key)).toBe(false);
  });

  it('refuses strict updates after dirty storage and leaves state unchanged on a failed write', async () => {
    const { result } = renderHook(() => useTrainingState(key));
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => { expect(result.current.update(s => ({ ...s, journal: [entry] }), true)).toBe(false); });
    expect(result.current.state.journal).toEqual([]);
    expect(result.current.dirty).toBe(false);
    expect(store.has(key)).toBe(false);
    act(() => result.current.retry());
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => { result.current.update(s => ({ ...s, journal: [entry] })); });
    expect(result.current.dirty).toBe(true);
    act(() => { expect(result.current.update(s => ({ ...s, minutes: 30 }), true)).toBe(false); });
    expect(result.current.state.minutes).toBe(60);
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});
