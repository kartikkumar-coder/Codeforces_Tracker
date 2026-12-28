import { cfApi } from '@/shared/api/api';
import type { PracticeQueueItem } from '@/shared/api/api';

function storageKey(accountId: string, handle: string): string {
  return 'cf-tracker-practice:' + encodeURIComponent(accountId) + ':' + encodeURIComponent(handle.toLowerCase());
}

function migrationKey(accountId: string, handle: string): string {
  return storageKey(accountId, handle) + ':account-synced';
}

function queueItemKey(item: Pick<PracticeQueueItem, 'contestId' | 'index'>): string {
  return String(item.contestId) + '/' + item.index;
}

function parseLegacyQueue(raw: string): { items: PracticeQueueItem[]; complete: boolean } {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { items: [], complete: false };
    const items: PracticeQueueItem[] = parsed.flatMap((value: unknown) => {
      if (typeof value !== 'object' || value === null) return [];
      const item = value as Record<string, unknown>;
      if (
        typeof item.contestId !== 'number'
        || !Number.isSafeInteger(item.contestId)
        || item.contestId <= 0
        || typeof item.index !== 'string'
        || item.index.trim() === ''
        || typeof item.name !== 'string'
      ) return [];
      return [{
        contestId: item.contestId,
        index: item.index.trim(),
        name: item.name,
        solved: item.solved === true,
        savedAt: typeof item.savedAt === 'number' ? item.savedAt : null,
        solvedAt: typeof item.solvedAt === 'number' ? item.solvedAt : null,
      }];
    });
    const unique = new Set(items.map(queueItemKey));
    return { items, complete: items.length === parsed.length && unique.size === items.length };
  } catch {
    return { items: [], complete: false };
  }
}

/** Read the browser queue written by versions before the account API existed. */
export function readLegacyPracticeQueue(accountId: string | null, handle: string): PracticeQueueItem[] {
  if (!accountId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey(accountId, handle));
    return raw === null ? [] : parseLegacyQueue(raw).items;
  } catch {
    return [];
  }
}

export function practiceQueueQueryKey(accountId: string | null, handle: string) {
  return ['practice-queue', accountId, handle.toLowerCase()] as const;
}

/**
 * Load the server queue and import any old browser-only entries once. The
 * original copy stays in local storage until every server write succeeds.
 */
export async function loadPracticeQueue(
  accountId: string,
  handle: string
): Promise<PracticeQueueItem[]> {
  let queue = await cfApi.listPractice(handle, accountId);
  const oldKey = storageKey(accountId, handle);
  const markerKey = migrationKey(accountId, handle);
  let raw: string | null;
  try { raw = window.localStorage.getItem(oldKey); } catch { return queue; }
  if (raw === null) return queue;
  const { items: oldItems, complete } = parseLegacyQueue(raw);
  const known = new Set(queue.map(queueItemKey));
  for (const item of oldItems) {
    const key = queueItemKey(item);
    if (known.has(key)) continue;
    queue = await cfApi.savePractice(handle, accountId, item);
    known.add(key);
  }

  try {
    // An older tab may have changed the queue while the import was in flight.
    // Keep malformed or conflicting entries available for recovery as well.
    const saved = new Map(queue.map(item => [queueItemKey(item), item]));
    const allPreserved = oldItems.every(old => {
      const item = saved.get(queueItemKey(old));
      return item !== undefined && (!old.solved || item.solved);
    });
    if (complete && allPreserved && window.localStorage.getItem(oldKey) === raw) {
      window.localStorage.removeItem(oldKey);
      window.localStorage.setItem(markerKey, '1');
    }
  } catch {
    // The server copy is complete; retaining the old key is safe because adds are idempotent.
  }
  return queue;
}
