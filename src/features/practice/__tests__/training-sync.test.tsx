import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ApiError } from '@/shared/api/apiError';
import { emptyTrainingState } from '@/features/practice/model/trainingStore';
import { createReview } from '@/features/practice/model/reviewScheduler';
import { trainingSyncApi } from '@/features/practice/model/trainingSyncApi';
import { parseTrainingSyncSnapshot, useTrainingSync, type TrainingSyncSnapshot } from '@/features/practice/model/useTrainingSync';

vi.mock('@/features/practice/model/trainingSyncApi', () => ({
  trainingSyncApi: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const storage = new Map<string, string>();
const snapshot: TrainingSyncSnapshot = { version: 1, training: emptyTrainingState(), target: 1700, adaptive: false, goal: null };
const onApply = vi.fn(() => true);
const initial = { accountId: 'account-a', handle: 'tourist', state: snapshot.training,
  target: snapshot.target, adaptive: false, onApply };
const subtle = Object.getOwnPropertyDescriptor(window.crypto, 'subtle');

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
  Object.defineProperty(window.crypto, 'subtle', { configurable: true, value: webcrypto.subtle });
  vi.mocked(trainingSyncApi.get).mockReset();
  vi.mocked(trainingSyncApi.put).mockReset();
  vi.mocked(trainingSyncApi.delete).mockReset();
  onApply.mockClear();
});

afterEach(() => {
  if (subtle) Object.defineProperty(window.crypto, 'subtle', subtle);
  else Reflect.deleteProperty(window.crypto, 'subtle');
});

describe('training sync', () => {
  it('adopts server-preserved pause state after a legacy card upload', async () => {
    const card = createReview({ contestId: 2000, index: 'A', name: 'Example' }, 'implementation', 'manual', 0);
    const local = { ...snapshot.training, cards: [card] };
    const saved = { ...snapshot, training: { ...local, cards: [{ ...card, pausedAt: 123 }] } };
    vi.mocked(trainingSyncApi.get).mockResolvedValue({ state: { ...snapshot, target: 1800 }, revision: 2 });
    vi.mocked(trainingSyncApi.put).mockResolvedValue({ state: saved, revision: 3 });
    const { result } = renderHook(() => useTrainingSync({ ...initial, state: local }));
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    act(() => result.current.keepLocal());
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(saved, { ...snapshot, training: local }));
  });
  it('requires opt-in, retries offline without losing local data, and keeps the server on disable', async () => {
    vi.mocked(trainingSyncApi.get)
      .mockRejectedValueOnce(new ApiError({ kind: 'unreachable', message: 'offline' }))
      .mockResolvedValue({ state: null, revision: 0 });
    vi.mocked(trainingSyncApi.put).mockResolvedValue({ state: snapshot, revision: 1 });
    const { result } = renderHook(() => useTrainingSync(initial));
    expect(trainingSyncApi.get).not.toHaveBeenCalled();
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('synced'));
    expect(trainingSyncApi.put).toHaveBeenCalledWith('account-a', 'tourist', snapshot, 0, expect.any(AbortSignal));
    act(() => result.current.disable());
    expect(result.current.status).toBe('off');
    expect(trainingSyncApi.delete).not.toHaveBeenCalled();
  });

  it('ignores a delayed response after an account switch', async () => {
    let resolve!: (value: { state: null; revision: number }) => void;
    vi.mocked(trainingSyncApi.get).mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const { result, rerender } = renderHook(props => useTrainingSync(props), { initialProps: initial });
    act(() => result.current.enable());
    const signal = vi.mocked(trainingSyncApi.get).mock.calls[0][2];
    rerender({ ...initial, accountId: 'account-b' });
    expect(signal.aborted).toBe(true);
    await act(async () => { resolve({ state: null, revision: 0 }); });
    expect(result.current.status).toBe('off');
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('requires a choice when a server copy already exists', async () => {
    const remote = { ...snapshot, target: 2300 };
    vi.mocked(trainingSyncApi.get).mockResolvedValue({ state: remote, revision: 4 });
    const { result } = renderHook(() => useTrainingSync(initial));
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
    act(() => result.current.useRemote());
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(remote, snapshot));
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
  });

  it('syncs a goal and accepts a legacy snapshot without a goal', async () => {
    const goal = { kind: 'topic' as const, rating: null, topicId: 'graphs', weeklyMinutes: 120 as const, updatedAt: 123 };
    const legacy = { version: 1 as const, training: snapshot.training, target: 1700, adaptive: false };
    const updated = { ...snapshot, goal };
    vi.mocked(trainingSyncApi.get).mockResolvedValue({ state: null, revision: 0 });
    vi.mocked(trainingSyncApi.put).mockResolvedValue({ state: updated, revision: 1 });
    const { result } = renderHook(() => useTrainingSync({ ...initial, goal }));
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('synced'));
    expect(trainingSyncApi.put).toHaveBeenCalledWith('account-a', 'tourist', updated, 0, expect.any(AbortSignal));
    expect(parseTrainingSyncSnapshot(legacy)).toEqual(snapshot);
    expect(parseTrainingSyncSnapshot({ ...legacy, goal: { ...goal, topicId: 'missing' } })).toBeNull();
  });

  it('adopts server-preserved review history after a legacy local upload', async () => {
    const history = { since: 123, events: [{ key: '2000/A', topicId: 'implementation', dueAt: 123,
      reviewedAt: 456, grade: 'good' as const }] };
    const preserved = { ...snapshot, training: { ...snapshot.training, reviewHistory: history } };
    vi.mocked(trainingSyncApi.get).mockResolvedValue({ state: { ...snapshot, target: 1800 }, revision: 2 });
    vi.mocked(trainingSyncApi.put).mockResolvedValue({ state: preserved, revision: 3 });
    const { result } = renderHook(() => useTrainingSync(initial));
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    act(() => result.current.keepLocal());
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(preserved, snapshot));
    expect(trainingSyncApi.put).toHaveBeenCalledWith('account-a', 'tourist', snapshot, 2, expect.any(AbortSignal));
  });

  it('rejects a save response that changes anything besides preserved history', async () => {
    vi.mocked(trainingSyncApi.get).mockResolvedValue({ state: null, revision: 0 });
    vi.mocked(trainingSyncApi.put).mockResolvedValue({ state: { ...snapshot, target: 2000,
      training: { ...snapshot.training, reviewHistory: { since: 123, events: [] } } }, revision: 1 });
    const { result } = renderHook(() => useTrainingSync(initial));
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(onApply).not.toHaveBeenCalled();
  });

  it('does not write a stale revision after a conflict', async () => {
    vi.mocked(trainingSyncApi.get)
      .mockResolvedValueOnce({ state: null, revision: 0 })
      .mockResolvedValue({ state: { ...snapshot, target: 2200 }, revision: 2 });
    vi.mocked(trainingSyncApi.put).mockRejectedValueOnce(new ApiError({ kind: 'unknown', status: 409, message: 'conflict' }));
    const { result } = renderHook(() => useTrainingSync(initial));
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    expect(trainingSyncApi.put).toHaveBeenCalledTimes(1);
    expect(trainingSyncApi.get).toHaveBeenCalledTimes(2);
  });

  it('uses the newest local state when a delayed refresh resolves', async () => {
    let resolve!: (value: { state: null; revision: number }) => void;
    const newer = { ...snapshot, target: 1900 };
    vi.mocked(trainingSyncApi.get)
      .mockReturnValueOnce(new Promise(done => { resolve = done; }))
      .mockResolvedValue({ state: newer, revision: 1 });
    vi.mocked(trainingSyncApi.put).mockResolvedValue({ state: newer, revision: 1 });
    const { result, rerender } = renderHook(props => useTrainingSync(props), { initialProps: initial });
    act(() => result.current.enable());
    rerender({ ...initial, target: 1900 });
    await act(async () => { resolve({ state: null, revision: 0 }); });
    await waitFor(() => expect(result.current.status).toBe('synced'));
    expect(trainingSyncApi.put).toHaveBeenCalledTimes(1);
    expect(trainingSyncApi.put).toHaveBeenCalledWith('account-a', 'tourist', newer, 0, expect.any(AbortSignal));
  });

  it('preserves edits made during a delayed upload and saves them against the new revision', async () => {
    let finish!: (value: { state: TrainingSyncSnapshot; revision: number }) => void;
    const newer = { ...snapshot, target: 1900 };
    vi.mocked(trainingSyncApi.get).mockResolvedValueOnce({ state: null, revision: 0 })
      .mockResolvedValue({ state: snapshot, revision: 1 });
    vi.mocked(trainingSyncApi.put)
      .mockReturnValueOnce(new Promise(done => { finish = done; }))
      .mockResolvedValue({ state: newer, revision: 2 });
    const { result, rerender } = renderHook(props => useTrainingSync(props), { initialProps: initial });
    act(() => result.current.enable());
    await waitFor(() => expect(trainingSyncApi.put).toHaveBeenCalledTimes(1));
    rerender({ ...initial, target: 1900 });
    await act(async () => { finish({ state: snapshot, revision: 1 }); });
    await waitFor(() => expect(result.current.status).toBe('synced'));
    expect(trainingSyncApi.put).toHaveBeenCalledTimes(2);
    expect(trainingSyncApi.put).toHaveBeenLastCalledWith('account-a', 'tourist', newer, 1, expect.any(AbortSignal));
    expect(onApply).not.toHaveBeenCalled();
  });

  it('ignores a delayed upload after switching profiles', async () => {
    let finish!: (value: { state: TrainingSyncSnapshot; revision: number }) => void;
    vi.mocked(trainingSyncApi.get).mockResolvedValue({ state: null, revision: 0 });
    vi.mocked(trainingSyncApi.put).mockReturnValueOnce(new Promise(done => { finish = done; }));
    const { result, rerender } = renderHook(props => useTrainingSync(props), { initialProps: initial });
    act(() => result.current.enable());
    await waitFor(() => expect(trainingSyncApi.put).toHaveBeenCalledTimes(1));
    const signal = vi.mocked(trainingSyncApi.put).mock.calls[0][4];
    rerender({ ...initial, handle: 'other' });
    expect(signal.aborted).toBe(true);
    await act(async () => { finish({ state: snapshot, revision: 1 }); });
    expect(result.current.status).toBe('off');
    expect(onApply).not.toHaveBeenCalled();
  });

  it.each(['useRemote', 'keepLocal'] as const)('requires a new choice if local data changes during %s', async choice => {
    let finish!: (value: { state: TrainingSyncSnapshot; revision: number }) => void;
    const remote = { ...snapshot, target: 2300 };
    vi.mocked(trainingSyncApi.get).mockResolvedValueOnce({ state: remote, revision: 4 })
      .mockReturnValueOnce(new Promise(done => { finish = done; }))
      .mockResolvedValue({ state: remote, revision: 4 });
    const { result, rerender } = renderHook(props => useTrainingSync(props), { initialProps: initial });
    act(() => result.current.enable());
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    act(() => result.current[choice]());
    await waitFor(() => expect(trainingSyncApi.get).toHaveBeenCalledTimes(2));
    rerender({ ...initial, target: 1900 });
    await act(async () => { finish({ state: remote, revision: 4 }); });
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    expect(result.current.message).toMatch(/Choose again/);
    expect(onApply).not.toHaveBeenCalled();
    expect(trainingSyncApi.put).not.toHaveBeenCalled();
  });

  it('deletes only after a fresh revision and retains local data', async () => {
    vi.mocked(trainingSyncApi.get).mockResolvedValue({ state: snapshot, revision: 7 });
    vi.mocked(trainingSyncApi.delete).mockResolvedValue({ state: null, revision: 8 });
    const { result } = renderHook(() => useTrainingSync(initial));
    act(() => result.current.deleteRemote());
    await waitFor(() => expect(trainingSyncApi.delete).toHaveBeenCalledWith('account-a', 'tourist', 7, expect.any(AbortSignal)));
    await waitFor(() => expect(result.current.message).toMatch(/deleted/));
    expect(onApply).not.toHaveBeenCalled();
  });
});
