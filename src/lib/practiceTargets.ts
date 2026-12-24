const STORAGE_KEY = 'cf-tracker-practice-targets-v1';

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
