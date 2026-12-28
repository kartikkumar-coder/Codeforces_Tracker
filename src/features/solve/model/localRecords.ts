// Keep failed writes in this tab so switching languages or problems cannot
// discard a draft when browser storage is blocked or full.
const pending = new Map<string, Record<string, unknown>>();
const pendingEntries = new Map<string, Set<string>>();
const lastRead = new Map<string, Record<string, unknown>>();
// A failed read means the current tab may only have a partial record. Never
// replace the stored record until its contents can be read and merged.
const unknownBase = new Set<string>();
const listeners = new Set<() => void>();

function warnBeforeDiscardingUnsaved(event: BeforeUnloadEvent): void {
  event.preventDefault();
  event.returnValue = '';
}

function readStoredRecord(key: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // A failed read must remain distinguishable from a missing record.
  }
  return null;
}

export function readLocalRecordStatus(key: string): { value: Record<string, unknown>; readable: boolean } {
  const unsaved = pending.get(key);
  if (unsaved) return { value: { ...unsaved }, readable: true };
  const value = readStoredRecord(key);
  if (value) {
    lastRead.set(key, { ...value });
    return { value, readable: true };
  }
  unknownBase.add(key);
  lastRead.delete(key);
  return { value: {}, readable: false };
}

export function readLocalRecordRecovery(key: string): Record<string, unknown[]> {
  const stored = readStoredRecord(key + ':recovery') ?? {};
  return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1])));
}

export function readLocalRecord(key: string): Record<string, unknown> {
  return readLocalRecordStatus(key).value;
}

export function writeLocalRecord(key: string, value: Record<string, unknown>): void {
  const wasPending = pending.has(key);
  const stored = readStoredRecord(key);
  const baseline = pending.get(key) ?? stored ?? lastRead.get(key);
  const entries = new Set(pendingEntries.get(key));
  for (const [entry, next] of Object.entries(value)) {
    if (!baseline || JSON.stringify(baseline[entry]) !== JSON.stringify(next)) entries.add(entry);
  }
  try {
    if (!stored) {
      unknownBase.add(key);
      throw new Error('Local record is unreadable');
    }
    if (unknownBase.has(key)) {
      // Keep the previous version available when edits were made without
      // knowing what was already stored under the same entry.
      const recoveryKey = key + ':recovery';
      const recovery = readStoredRecord(recoveryKey);
      if (!recovery) throw new Error('Local recovery record is unreadable');
      let changed = false;
      for (const [entry, previous] of Object.entries(stored)) {
        if (!entries.has(entry) || JSON.stringify(previous) === JSON.stringify(value[entry])) continue;
        const versions = Array.isArray(recovery[entry]) ? recovery[entry] as unknown[] : [];
        if (!versions.some(version => JSON.stringify(version) === JSON.stringify(previous))) {
          recovery[entry] = [...versions, previous];
          changed = true;
        }
      }
      // If the backup cannot be saved, leave the original untouched.
      if (changed) window.localStorage.setItem(recoveryKey, JSON.stringify(recovery));
      value = { ...stored, ...Object.fromEntries([...entries].map(entry => [entry, value[entry]])) };
    }
    window.localStorage.setItem(key, JSON.stringify(value));
    lastRead.set(key, { ...value });
    pending.delete(key);
    pendingEntries.delete(key);
    unknownBase.delete(key);
  } catch {
    unknownBase.add(key);
    pending.set(key, { ...value });
    pendingEntries.set(key, entries);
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
