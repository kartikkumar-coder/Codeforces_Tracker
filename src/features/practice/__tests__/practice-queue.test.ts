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
    expect(add).toHaveBeenCalledWith('tourist', expect.objectContaining({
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
