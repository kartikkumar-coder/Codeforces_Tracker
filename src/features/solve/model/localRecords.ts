// Keep failed writes in this tab so switching languages or problems cannot
// discard a draft when browser storage is blocked or full.
const pending = new Map<string, Record<string, unknown>>();
const listeners = new Set<() => void>();

function warnBeforeDiscardingUnsaved(event: BeforeUnloadEvent): void {
  event.preventDefault();
  event.returnValue = '';
}

export function readLocalRecord(key: string): Record<string, unknown> {
  const unsaved = pending.get(key);
  if (unsaved) return { ...unsaved };
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export function writeLocalRecord(key: string, value: Record<string, unknown>): void {
  const wasPending = pending.has(key);
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    pending.delete(key);
  } catch {
    pending.set(key, { ...value });
  }
  if (pending.size > 0) window.addEventListener('beforeunload', warnBeforeDiscardingUnsaved);
  else window.removeEventListener('beforeunload', warnBeforeDiscardingUnsaved);
  if (wasPending !== pending.has(key)) listeners.forEach((listener) => listener());
}

export function subscribeLocalRecordStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function hasPendingLocalRecord(): boolean { return pending.size > 0; }

export function retryPendingLocalRecords(): void {
  for (const [key, value] of [...pending]) writeLocalRecord(key, value);
}
