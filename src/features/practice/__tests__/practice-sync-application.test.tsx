import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/testing/setup';
import { PracticeLearningPath } from '@/features/practice/components/PracticeLearningPath';
import { usePracticeTargets } from '@/features/practice/model/usePracticeTargets';
import { PRACTICE_TARGET_STORAGE_KEY, practiceTargetScope } from '@/features/practice/model/targets';
import { emptyTrainingState, trainingStorageKey } from '@/features/practice/model/trainingStore';
import { trainingSyncApi } from '@/features/practice/model/trainingSyncApi';
import type { TrainingSyncSnapshot } from '@/features/practice/model/useTrainingSync';
import { syncApplyJournalKey } from '@/features/practice/model/practiceSyncApply';

vi.mock('@/features/practice/components/WeeklyDashboard', () => ({ WeeklyDashboard: () => null }));
vi.mock('@/features/practice/components/ContestPreparation', () => ({ ContestPreparation: () => null }));
vi.mock('@/features/practice/model/trainingSyncApi', () => ({
  trainingSyncApi: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const storage = new Map<string, string>();
const account = 'account-a';
const handle = 'tourist';
const scope = practiceTargetScope(account, handle);
const other = practiceTargetScope('account-b', 'other');
const key = trainingStorageKey(account, handle);
const remote: TrainingSyncSnapshot = { version: 1, training: { ...emptyTrainingState(), minutes: 90 },
  target: 2100, adaptive: false, goal: { kind: 'topic', topicId: 'graphs', rating: null, weeklyMinutes: 120, updatedAt: 123 } };
const subtle = Object.getOwnPropertyDescriptor(window.crypto, 'subtle');

function Harness() {
  const targets = usePracticeTargets();
  return <>
    <output aria-label="Selected target">{targets.targets.get(scope) ?? 'automatic'}</output>
    <PracticeLearningPath accountId={account} handle={handle} target={targets.targets.get(scope) ?? 1200}
      customTarget={targets.targets.has(scope)} onTargetChange={target => targets.setTarget(account, handle, target)}
      hasProfile problems={[]} problemsLoading={false} problemsFailed={false} submissions={[]}
      submissionsLoading={false} queued={[]} onSave={vi.fn()} saving={false} />
  </>;
}

beforeEach(() => {
  storage.clear();
  storage.set(PRACTICE_TARGET_STORAGE_KEY, JSON.stringify([[scope, 1700], [other, 1300]]));
  vi.mocked(localStorage.getItem).mockImplementation(k => storage.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, v) => { storage.set(k, v); });
  vi.mocked(localStorage.removeItem).mockImplementation(k => { storage.delete(k); });
  Object.defineProperty(window.crypto, 'subtle', { configurable: true, value: webcrypto.subtle });
  vi.mocked(trainingSyncApi.get).mockReset().mockResolvedValue({ state: remote, revision: 2 });
  vi.mocked(trainingSyncApi.put).mockReset();
});
afterEach(() => {
  cleanup();
  if (subtle) Object.defineProperty(window.crypto, 'subtle', subtle);
  else Reflect.deleteProperty(window.crypto, 'subtle');
  vi.restoreAllMocks();
});

async function conflict() {
  render(<Harness />);
  fireEvent.click(screen.getByText('Goals, insights and tools'));
  fireEvent.click(await screen.findByRole('button', { name: 'Enable training sync' }));
  await screen.findByRole('button', { name: 'Use server copy' });
}

describe('applying a Practice sync conflict', () => {
  it('publishes the saved target and all data only after the complete local transaction', async () => {
    await conflict();
    fireEvent.click(screen.getByRole('button', { name: 'Use server copy' }));
    await waitFor(() => expect(screen.getByLabelText('Selected target')).toHaveTextContent('2100'));
    await waitFor(() => expect(screen.getByText('Training is synced.')).toBeInTheDocument());
    expect(JSON.parse(storage.get(key)!)).toEqual(remote.training);
    expect(JSON.parse(storage.get(key + ':goals-v1')!)).toMatchObject({ goal: remote.goal });
    expect(JSON.parse(storage.get(PRACTICE_TARGET_STORAGE_KEY)!)).toEqual([[scope, 2100], [other, 1300]]);
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
  });

  it('keeps local training and the visible target when the target write fails, then retries safely', async () => {
    await conflict();
    let fail = true;
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => {
      if (k === PRACTICE_TARGET_STORAGE_KEY && fail) throw new Error('quota');
      storage.set(k, v);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use server copy' }));
    await screen.findByRole('button', { name: 'Retry sync' });
    expect(screen.getByLabelText('Selected target')).toHaveTextContent('1700');
    expect(storage.has(key)).toBe(false);
    expect(storage.has(key + ':goals-v1')).toBe(false);
    expect(storage.has(key + ':adaptive-v1')).toBe(false);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry sync' }));
    await screen.findByRole('button', { name: 'Use server copy' });
    fireEvent.click(screen.getByRole('button', { name: 'Use server copy' }));
    await waitFor(() => expect(screen.getByLabelText('Selected target')).toHaveTextContent('2100'));
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
  });

  it('rejects a target changed in another tab before its storage event arrives', async () => {
    await conflict();
    storage.set(PRACTICE_TARGET_STORAGE_KEY, JSON.stringify([[scope, 2300], [other, 1300]]));
    fireEvent.click(screen.getByRole('button', { name: 'Use server copy' }));
    await screen.findByRole('button', { name: 'Retry sync' });
    expect(JSON.parse(storage.get(PRACTICE_TARGET_STORAGE_KEY)!)).toEqual([[scope, 2300], [other, 1300]]);
    expect(storage.has(key)).toBe(false);
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: PRACTICE_TARGET_STORAGE_KEY })));
    expect(screen.getByLabelText('Selected target')).toHaveTextContent('2300');
  });

  it('does not upload a stale local choice while a target storage event is delayed', async () => {
    await conflict();
    storage.set(PRACTICE_TARGET_STORAGE_KEY, JSON.stringify([[scope, 2300], [other, 1300]]));
    fireEvent.click(screen.getByRole('button', { name: 'Keep this browser’s copy' }));
    await screen.findByRole('button', { name: 'Retry sync' });
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
    expect(JSON.parse(storage.get(PRACTICE_TARGET_STORAGE_KEY)!)).toEqual([[scope, 2300], [other, 1300]]);
  });

  it('recovers an interrupted transaction before mounting sync and refreshes the target', async () => {
    const beforeTargets = storage.get(PRACTICE_TARGET_STORAGE_KEY)!;
    const afterTargets = JSON.stringify([[scope, 2100], [other, 1300]]);
    storage.set(PRACTICE_TARGET_STORAGE_KEY, afterTargets);
    storage.set(key, JSON.stringify(remote.training));
    storage.set(syncApplyJournalKey(key), JSON.stringify({
      version: 1, id: 'interrupted', createdAt: 0, entries: [
        { key, before: null, after: JSON.stringify(remote.training) },
        { key: PRACTICE_TARGET_STORAGE_KEY, before: beforeTargets, after: afterTargets },
      ],
    }));
    render(<Harness />);
    expect(screen.getByRole('heading', { name: 'Practice storage recovery required' })).toBeVisible();
    expect(trainingSyncApi.get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Recover local copy' }));
    await waitFor(() => expect(screen.getByLabelText('Selected target')).toHaveTextContent('1700'));
    expect(storage.has(key)).toBe(false);
    expect(storage.has(syncApplyJournalKey(key))).toBe(false);
    expect(storage.get(PRACTICE_TARGET_STORAGE_KEY)).toBe(beforeTargets);
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
  });
});
