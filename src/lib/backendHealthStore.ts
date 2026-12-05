import { cfApi } from '@/lib/api';

type BackendStatus = 'unknown' | 'healthy' | 'unreachable';

interface BackendHealthSnapshot {
  readonly status: BackendStatus;
  readonly healthyEpoch: number;
}

const DEFAULT_INTERVAL_MS = 3000;

let snapshot: BackendHealthSnapshot = { status: 'unknown', healthyEpoch: 0 };
let timer: ReturnType<typeof setTimeout> | null = null;
let subscribers = 0;
let intervalMs = DEFAULT_INTERVAL_MS;
let inFlight = false;

const listeners = new Set<() => void>();

function emit(next: BackendHealthSnapshot): void {
  snapshot = next;
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error) {
      console.error('A backend health listener failed', error);
    }
  }
}

function scheduleNext(): void {
  if (subscribers === 0) {
    return;
  }
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  timer = setTimeout(() => {
    timer = null;
    void probe();
  }, intervalMs);
}

async function probe(): Promise<void> {
  if (inFlight) {
    scheduleNext();
    return;
  }
  inFlight = true;
  let status: BackendStatus;
  try {
    await cfApi.getHealth();
    status = 'healthy';
  } catch {
    status = 'unreachable';
  }
  inFlight = false;

  if (status !== snapshot.status) {
    emit({
      status,
      healthyEpoch: status === 'healthy' ? snapshot.healthyEpoch + 1 : snapshot.healthyEpoch,
    });
  }
  scheduleNext();
}

export function subscribeBackendHealth(listener: () => void): () => void {
  listeners.add(listener);
  subscribers += 1;
  if (subscribers === 1) {
    void probe();
  }
  return () => {
    if (!listeners.delete(listener)) return;
    subscribers -= 1;
    if (subscribers === 0 && timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
}

export function getBackendHealthSnapshot(): BackendHealthSnapshot {
  return snapshot;
}

export function configureBackendHealthInterval(nextIntervalMs: number): void {
  intervalMs = nextIntervalMs > 0 ? nextIntervalMs : DEFAULT_INTERVAL_MS;
}

export function resetBackendHealthForTests(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  listeners.clear();
  subscribers = 0;
  inFlight = false;
  intervalMs = DEFAULT_INTERVAL_MS;
  snapshot = { status: 'unknown', healthyEpoch: 0 };
}
