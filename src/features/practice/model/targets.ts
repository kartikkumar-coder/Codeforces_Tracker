const STORAGE_KEY = 'cf-tracker-practice-targets-v1';

export function practiceTargetScope(accountId: string | null, handle: string): string {
  return 'scope:' + encodeURIComponent(accountId ?? 'guest') + ':' + encodeURIComponent(handle.toLowerCase());
}

/** Assign an older handle-only preference once, preserving it for the first signed-in account. */
export function claimLegacyTarget(targets: ReadonlyMap<string, number>, accountId: string, handle: string): ReadonlyMap<string, number> {
  const legacy = targets.get(handle);
  if (legacy === undefined) return targets;
  const next = new Map(targets);
  const scoped = practiceTargetScope(accountId, handle);
  if (!next.has(scoped)) next.set(scoped, legacy);
  next.delete(handle);
  return next;
}

export function readPracticeTargets(): ReadonlyMap<string, number> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return new Map();
    return new Map(parsed.filter((entry): entry is [string, number] =>
      Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && entry[0].length <= 100
      && typeof entry[1] === 'number' && Number.isSafeInteger(entry[1]) && entry[1] >= 800 && entry[1] <= 10000));
  } catch {
    return new Map();
  }
}

export function writePracticeTargets(targets: ReadonlyMap<string, number>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...targets]));
  } catch {
    // The selected target remains available for this session.
  }
}

/** Read without silently replacing an unreadable or malformed saved map. */
export function readTargetStorage(): ReadonlyMap<string, number> | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return new Map();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const targets = new Map<string, number>();
    for (const entry of parsed) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || entry[0].length > 100
        || typeof entry[1] !== 'number' || !Number.isSafeInteger(entry[1]) || entry[1] < 800 || entry[1] > 10000
        || targets.has(entry[0])) return null;
      targets.set(entry[0], entry[1]);
    }
    return targets;
  } catch { return null; }
}

export const PRACTICE_TARGET_STORAGE_KEY = STORAGE_KEY;

/** Write only after a successful read and report any storage failure. */
export function saveTargetStorage(targets: ReadonlyMap<string, number>): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...targets]));
    return true;
  } catch { return false; }
}
