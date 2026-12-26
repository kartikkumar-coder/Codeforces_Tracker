import { cfApi } from '@/shared/api/api';

type BackendStatus = 'unknown' | 'healthy' | 'unreachable';

interface BackendHealthSnapshot {
  readonly status: BackendStatus;
  readonly healthyEpoch: number;
}

const DEFAULT_INTERVAL_MS = 60000;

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

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function scheduleNext(): void {
  if (subscribers === 0 || document.hidden) {
    clearTimer();
    return;
  }
  clearTimer();
  timer = setTimeout(() => {
    timer = null;
    void probe();
  }, intervalMs);
}

function handleVisibilityChange(): void {
  if (document.hidden) {
    clearTimer();
    return;
  }
  if (subscribers > 0) {
    void probe();
  }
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
    document.addEventListener('visibilitychange', handleVisibilityChange);
    void probe();
  }
  return () => {
    if (!listeners.delete(listener)) return;
    subscribers -= 1;
    if (subscribers === 0) {
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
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
  clearTimer();
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  listeners.clear();
  subscribers = 0;
  inFlight = false;
  intervalMs = DEFAULT_INTERVAL_MS;
  snapshot = { status: 'unknown', healthyEpoch: 0 };
}
