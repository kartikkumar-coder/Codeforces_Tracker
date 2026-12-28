import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfApi } from '@/shared/api/api';
import { loadPracticeQueue, practiceQueueQueryKey, readLegacyPracticeQueue } from '@/features/practice/model/queue';
import type { PracticeQueueItem } from '@/shared/api/api';

const storage = new Map<string, string>();
const legacyKey = 'cf-tracker-practice:account-1:tourist';
const markerKey = legacyKey + ':account-synced';

function legacyItem(): PracticeQueueItem {
  return {
    contestId: 2001,
    index: 'C',
    name: 'Problem C',
    solved: false,
    savedAt: null,
    solvedAt: null,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => storage.set(key, value));
  vi.mocked(localStorage.removeItem).mockImplementation((key) => storage.delete(key));
});

describe('account practice queue migration', () => {
  it('imports old browser items once and removes the old copy after sync succeeds', async () => {
    storage.set(legacyKey, JSON.stringify([{ ...legacyItem(), solved: false }]));
    vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => storage.set(key, value));
    vi.mocked(localStorage.removeItem).mockImplementation((key) => storage.delete(key));
    const list = vi.spyOn(cfApi, 'listPractice').mockResolvedValue([]);
    const add = vi.spyOn(cfApi, 'savePractice').mockResolvedValue([legacyItem()]);

    const result = await loadPracticeQueue('account-1', 'tourist');

    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith('tourist', 'account-1');
    expect(add).toHaveBeenCalledWith('tourist', 'account-1', expect.objectContaining({
      contestId: 2001,
      index: 'C',
      name: 'Problem C',
    }));
    expect(result).toHaveLength(1);
    expect(storage.has(legacyKey)).toBe(false);
    expect(storage.get(markerKey)).toBe('1');
  });

  it('keeps the browser copy when syncing an old item fails', async () => {
    storage.set(legacyKey, JSON.stringify([{ ...legacyItem(), solved: false }]));
    vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => storage.set(key, value));
    vi.mocked(localStorage.removeItem).mockImplementation((key) => storage.delete(key));
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([]);
    vi.spyOn(cfApi, 'savePractice').mockRejectedValue(new Error('offline'));

    await expect(loadPracticeQueue('account-1', 'tourist')).rejects.toThrow('offline');

    expect(storage.has(legacyKey)).toBe(true);
    expect(storage.has(markerKey)).toBe(false);
  });

  it('retains the original queue after a partial import and account switch', async () => {
    const original = JSON.stringify([legacyItem(), { ...legacyItem(), contestId: 2002 }]);
    storage.set(legacyKey, original);
    vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => storage.set(key, value));
    vi.mocked(localStorage.removeItem).mockImplementation(key => storage.delete(key));
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([]);
    const save = vi.spyOn(cfApi, 'savePractice').mockResolvedValueOnce([legacyItem()]).mockRejectedValueOnce(new Error('Account changed'));
    await expect(loadPracticeQueue('account-1', 'tourist')).rejects.toThrow('Account changed');
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls.every(([handle, account]) => handle === 'tourist' && account === 'account-1')).toBe(true);
    expect(storage.get(legacyKey)).toBe(original);
    expect(storage.has(markerKey)).toBe(false);
  });

  it('does not create a duplicate when the remote queue already contains an item', async () => {
    const item = legacyItem();
    storage.set(legacyKey, JSON.stringify([{ ...item, solved: false }]));
    vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => storage.set(key, value));
    vi.mocked(localStorage.removeItem).mockImplementation((key) => storage.delete(key));
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([item]);
    const add = vi.spyOn(cfApi, 'savePractice');

    const result = await loadPracticeQueue('account-1', 'tourist');

    expect(add).not.toHaveBeenCalled();
    expect(result).toHaveLength(1);
  });

  it('keeps changes made by another tab while an import is pending', async () => {
    const original = JSON.stringify([legacyItem()]);
    const updated = JSON.stringify([legacyItem(), { ...legacyItem(), contestId: 2002 }]);
    storage.set(legacyKey, original);
    vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => storage.set(key, value));
    vi.mocked(localStorage.removeItem).mockImplementation(key => storage.delete(key));
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([]);
    vi.spyOn(cfApi, 'savePractice').mockImplementation(async () => {
      storage.set(legacyKey, updated);
      return [legacyItem()];
    });
    await loadPracticeQueue('account-1', 'tourist');
    expect(storage.get(legacyKey)).toBe(updated);
    expect(storage.has(markerKey)).toBe(false);
  });

  it('retains malformed or conflicting legacy data for recovery', async () => {
    const raw = JSON.stringify([legacyItem(), { contestId: -1 }]);
    storage.set(legacyKey, raw);
    vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    vi.spyOn(cfApi, 'listPractice').mockResolvedValue([legacyItem()]);
    await loadPracticeQueue('account-1', 'tourist');
    expect(storage.get(legacyKey)).toBe(raw);
    expect(storage.has(markerKey)).toBe(false);
    const solved = JSON.stringify([{ ...legacyItem(), solved: true }]);
    storage.set(legacyKey, solved);
    await loadPracticeQueue('account-1', 'tourist');
    expect(storage.get(legacyKey)).toBe(solved);
  });

  it('isolates query caches by account and tracked handle', () => {
    expect(practiceQueueQueryKey('account-1', 'Tourist')).not.toEqual(
      practiceQueueQueryKey('account-2', 'Tourist')
    );
    expect(practiceQueueQueryKey('account-1', 'Tourist')).not.toEqual(
      practiceQueueQueryKey('account-1', 'petr')
    );
  });

  it('ignores malformed legacy storage entries', () => {
    storage.set(legacyKey, JSON.stringify([{ contestId: -1 }, null, { contestId: 2001, index: '', name: 'Bad' }]));
    vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);

    expect(readLegacyPracticeQueue('account-1', 'tourist')).toEqual([]);
  });
});
