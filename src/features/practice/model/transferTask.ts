import type { LocalTestCase } from '@/features/solve/model/solutionRunner';
import { ADDITIONAL_TRANSFER_TASKS } from '@/features/practice/model/additionalTransferTasks';

export const TRANSFER_TOPICS = ['implementation', 'sorting', 'prefix-sums', 'binary-search', 'graphs',
  'brute-force', 'two-pointers', 'greedy', 'data-structures', 'backtracking', 'number-theory', 'strings',
  'trees', 'shortest-paths', 'dsu', 'dp', 'bitmasks', 'combinatorics', 'segment-tree', 'divide-conquer'] as const;
export type TransferTopic = typeof TRANSFER_TOPICS[number];
export const TRANSFER_DELAY = 24 * 60 * 60 * 1000;
export const TRANSFER_UPDATED = 'cf-tracker-transfer-updated';

export interface TransferTask {
  title: string;
  statement: string;
  format: string;
  constraints: string;
  hints: readonly string[];
  explanation: string;
  examples: readonly [string, string][];
  checks: readonly [string, string][];
}

export const TRANSFER_TASKS: Record<TransferTopic, TransferTask> = {
  ...ADDITIONAL_TRANSFER_TASKS,
  implementation: {
    title: 'Inventory ledger',
    statement: 'An inventory starts empty. Process deliveries (+) and withdrawal requests (−) in the given order. Reject a withdrawal if it exceeds the current inventory. Report the final inventory and the number of rejected requests.',
    format: 'Read n, followed by n lines containing + or - and a positive quantity. Print two integers, final inventory and rejected requests.',
    constraints: '0 ≤ n ≤ 200,000. Each quantity is at most 10^9. Use a sufficiently wide integer type.',
    hints: ['Identify the two pieces of state after each event.', 'A rejected withdrawal leaves the inventory unchanged.', 'Process events in input order and update the two counters before reading the next event.'],
    explanation: 'The inventory never becomes negative. A delivery increases it, and a withdrawal decreases it only when enough stock exists. One pass takes O(n) time and O(1) extra space.',
    examples: [['5\n+ 5\n- 7\n+ 4\n- 3\n- 6\n', '0 1\n'], ['0\n', '0 0\n']],
    checks: [['4\n- 1\n+ 1000000000\n+ 1000000000\n- 1000000000\n', '1000000000 1\n'], ['3\n+ 2\n- 2\n- 1\n', '0 1\n'], ['2\n+ 1000000000\n+ 1000000000\n', '2000000000 0\n']],
  },
  'prefix-sums': {
    title: 'Daily balance queries',
    statement: 'A ledger lists the net change for each day. Answer each query with the total change over an inclusive range of days. The ledger never changes.',
    format: 'Read n and q, then n signed integers. Read q lines of 1-based indices l and r. Print one total per line.',
    constraints: '1 ≤ n, q ≤ 200,000. Each change is between −10^9 and 10^9. 1 ≤ l ≤ r ≤ n. Use a wide integer type.',
    hints: ['Define a total for the first k days.', 'The total through r includes the days before l.', 'Subtract the total through day l−1 from the total through day r.'],
    explanation: 'A prefix total for zero days is zero. Each inclusive range is the difference of two prefix totals, giving O(n + q) time and O(n) space.',
    examples: [['5 3\n4 -2 7 0 -1\n1 3\n2 5\n4 4\n', '9\n4\n0\n'], ['1 1\n-1\n1 1\n', '-1\n']],
    checks: [['4 1\n1000000000 1000000000 1000000000 1000000000\n1 4\n', '4000000000\n'],
      ['3 2\n-5 2 -4\n1 3\n2 3\n', '-7\n-2\n'], ['3 2\n3 4 5\n2 2\n1 1\n', '4\n3\n']],
  },
  'binary-search': {
    title: 'Factory completion time',
    statement: 'Each machine makes its first part after p seconds and one more every p seconds thereafter. Machines work independently. Find the earliest whole second when at least the requested number of parts has been made.',
    format: 'Read n and target, then n positive machine periods. Print the minimum time in seconds.',
    constraints: '1 ≤ n ≤ 200,000. 1 ≤ target, p ≤ 10^9. Use a signed 64-bit integer type or an equivalent wide integer.',
    hints: ['At time t, a machine has made floor(t / p) parts.', 'If a time is feasible, every later time is also feasible.', 'Search for the first feasible time. Stop counting once the target is reached.'],
    explanation: 'The fastest machine alone finishes by min(p) × target. Binary search this feasible upper bound with an O(n) count at each step. Cap the count at the target to avoid overflow.',
    examples: [['2 5\n2 3\n', '6\n'], ['1 1\n7\n', '7\n']],
    checks: [['3 1\n5 2 8\n', '2\n'], ['3 10\n3 4 7\n', '15\n'],
      ['2 6\n2 2\n', '6\n'], ['1 1000000000\n1000000000\n', '1000000000000000000\n']],
  },
  graphs: {
    title: 'Relay reachability',
    statement: 'Relays are connected by undirected links. Starting at one relay, find the fewest links needed to reach every relay. Report −1 for a relay that cannot be reached.',
    format: 'Read n, m and s, then m lines with endpoints u and v. Relays are numbered 1 through n. Print n distances in relay order.',
    constraints: '1 ≤ n ≤ 200,000. 0 ≤ m ≤ 200,000. Self-links and repeated links may occur.',
    hints: ['Store the links as an adjacency list.', 'A queue visits vertices in nondecreasing distance from the start.', 'Set a distance when first adding a vertex to the queue so it is added only once.'],
    explanation: 'Breadth-first search discovers each reachable relay at its shortest unweighted distance. Unvisited relays remain −1. The time and space costs are O(n + m).',
    examples: [['5 3 1\n1 2\n2 3\n4 5\n', '0 1 2 -1 -1\n'], ['1 0 1\n', '0\n']],
    checks: [['4 4 4\n1 2\n2 3\n3 4\n4 1\n', '1 2 1 0\n'],
      ['3 1 2\n1 3\n', '-1 0 -1\n'], ['3 3 1\n1 1\n1 2\n1 2\n', '0 1 -1\n']],
  },
  sorting: {
    title: 'Closest sensor readings',
    statement: 'A set of sensors reports integer readings. Find the smallest absolute difference between readings from two distinct sensors. Equal readings from different sensors are allowed.',
    format: 'Read n, followed by n integers. Print the minimum difference.',
    constraints: '2 ≤ n ≤ 200,000. Each reading is between −10^9 and 10^9.',
    hints: ['Consider how the order of readings affects which pairs need inspection.', 'In sorted order, a closest pair can be chosen adjacent to each other.', 'Sort the readings and scan consecutive differences, keeping the smallest.'],
    explanation: 'For sorted values, the difference between nonadjacent values is at least one adjacent difference between them. Scanning adjacent pairs after sorting finds the minimum in O(n log n) time.',
    examples: [['4\n8 1 5 3\n', '2\n'], ['2\n-5 9\n', '14\n']],
    checks: [['2\n7 7\n', '0\n'], ['4\n-1000000000 1000000000 999999999 0\n', '1\n'], ['5\n-9 -3 -4 8 2\n', '1\n']],
  },
};

export function isTransferTopic(value: string): value is TransferTopic {
  return (TRANSFER_TOPICS as readonly string[]).includes(value);
}

export function transferCases(topic: TransferTopic, includeChecks: boolean): LocalTestCase[] {
  const task = TRANSFER_TASKS[topic];
  return [...task.examples, ...(includeChecks ? task.checks : [])].map(([input, expected], i) => ({
    id: `transfer-${i}`, label: i < task.examples.length ? `Example ${i + 1}` : `Additional check ${i - task.examples.length + 1}`,
    input, expected,
  }));
}

export interface TransferProgress {
  version: 1;
  revision: number;
  scheduledAt: number;
  dueAt: number;
  startedAt: number | null;
  hintsUsed: number;
  runs: number;
  completedAt: number | null;
}

type TransferAction = { type: 'schedule' | 'start' | 'hint' | 'run' | 'complete' };
const validTime = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)
  && value >= 0 && value <= 8_640_000_000_000_000;

export function parseTransfer(value: unknown): TransferProgress | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const p = value as TransferProgress;
  if (p.version !== 1 || !Number.isSafeInteger(p.revision) || p.revision < 0 || !validTime(p.scheduledAt)
    || !validTime(p.dueAt) || p.dueAt !== p.scheduledAt + TRANSFER_DELAY
    || !(p.startedAt === null || (validTime(p.startedAt) && p.startedAt >= p.dueAt))
    || !Number.isInteger(p.hintsUsed) || p.hintsUsed < 0 || p.hintsUsed > 3
    || !Number.isSafeInteger(p.runs) || p.runs < 0
    || (p.startedAt === null && (p.hintsUsed !== 0 || p.runs !== 0 || p.completedAt !== null))
    || !(p.completedAt === null || (validTime(p.completedAt) && p.startedAt !== null
      && p.completedAt >= p.startedAt && p.runs > 0))) return null;
  return { version: 1, revision: p.revision, scheduledAt: p.scheduledAt, dueAt: p.dueAt,
    startedAt: p.startedAt, hintsUsed: p.hintsUsed, runs: p.runs, completedAt: p.completedAt };
}

/** Transfer evidence is local practice evidence, independent of mastery and checklist marks. */
export function advanceTransfer(previous: TransferProgress | null, action: TransferAction, now: number): TransferProgress | null {
  if (!validTime(now)) return previous;
  if (action.type === 'schedule') return previous ?? (validTime(now + TRANSFER_DELAY)
    ? { version: 1, revision: 0, scheduledAt: now, dueAt: now + TRANSFER_DELAY, startedAt: null, hintsUsed: 0, runs: 0, completedAt: null } : null);
  if (!previous || previous.completedAt !== null || previous.revision === Number.MAX_SAFE_INTEGER || now < previous.dueAt) return previous;
  const next = { ...previous, revision: previous.revision + 1 };
  if (action.type === 'start') return previous.startedAt === null ? { ...next, startedAt: now } : previous;
  if (previous.startedAt === null || now < previous.startedAt) return previous;
  if (action.type === 'hint') return previous.hintsUsed < 3 ? { ...next, hintsUsed: previous.hintsUsed + 1 } : previous;
  if (action.type === 'run') return previous.runs < Number.MAX_SAFE_INTEGER ? { ...next, runs: previous.runs + 1 } : previous;
  return previous.runs > 0 ? { ...next, completedAt: now } : previous;
}

export function transferKey(scope: string, topic: TransferTopic): string {
  return `cf-tracker-transfer-v1:${encodeURIComponent(scope)}:${topic}`;
}

export function readTransfer(scope: string, topic: TransferTopic): { progress: TransferProgress | null; error: string | null } {
  try {
    const raw = localStorage.getItem(transferKey(scope, topic));
    if (raw === null) return { progress: null, error: null };
    const progress = parseTransfer(JSON.parse(raw) as unknown);
    return { progress, error: progress ? null : 'Saved transfer data is unreadable and was left untouched.' };
  } catch {
    return { progress: null, error: 'Transfer storage is unavailable or unreadable. Saved data was left untouched.' };
  }
}

export function saveTransfer(scope: string, topic: TransferTopic, previous: TransferProgress | null,
  action: TransferAction, now: number): { progress: TransferProgress | null; error: string | null } {
  const saved = readTransfer(scope, topic);
  if (saved.error) return saved;
  if (JSON.stringify(saved.progress) !== JSON.stringify(previous)) return { progress: saved.progress, error: 'Transfer progress changed in another tab. Review the latest state and retry.' };
  const progress = advanceTransfer(previous, action, now);
  if (!progress || progress === previous) return { progress: previous, error: 'This transfer action is not available yet.' };
  try {
    localStorage.setItem(transferKey(scope, topic), JSON.stringify(progress));
    window.dispatchEvent(new Event(TRANSFER_UPDATED));
    return { progress, error: null };
  } catch {
    return { progress: previous, error: 'Transfer progress could not be saved. Check browser storage and retry.' };
  }
}

/** Delete only the confirmed record; code drafts have their own controls. */
export function removeTransfer(scope: string, topic: TransferTopic, previous: TransferProgress): string | null {
  const saved = readTransfer(scope, topic);
  if (saved.error) return saved.error;
  if (JSON.stringify(saved.progress) !== JSON.stringify(previous)) return 'Transfer progress changed in another tab. Review it before deleting.';
  try {
    localStorage.removeItem(transferKey(scope, topic));
    window.dispatchEvent(new Event(TRANSFER_UPDATED));
    return null;
  } catch {
    return 'Transfer progress could not be deleted. Check browser storage and retry.';
  }
}
