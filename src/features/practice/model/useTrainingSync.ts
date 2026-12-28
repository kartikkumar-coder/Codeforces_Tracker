import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '@/shared/api/apiError';
import { emptyTrainingState, parseTrainingState, trainingStorageKey, type TrainingState } from '@/features/practice/model/trainingStore';
import { trainingSyncApi, type TrainingRemote } from '@/features/practice/model/trainingSyncApi';
import { parseGoalSettings, type GoalSettings } from '@/features/practice/model/learningGoal';
import { syncApplyStorageReady } from '@/features/practice/model/practiceSyncApply';

export interface TrainingSyncSnapshot {
  version: 1;
  training: TrainingState;
  target: number | null;
  adaptive: boolean;
  goal?: GoalSettings | null;
}

type Status = 'off' | 'loading' | 'synced' | 'saving' | 'offline' | 'conflict' | 'error';
type Choice = 'local' | 'remote';
interface Metadata { enabled: boolean; revision: number | null; fingerprint: string | null }
interface View { enabled: boolean; status: Status; message: string | null }
interface Options {
  accountId: string | null;
  handle: string;
  state: TrainingState;
  target: number | null;
  adaptive: boolean;
  goal?: GoalSettings | null;
  paused?: boolean;
  onApply: (snapshot: TrainingSyncSnapshot, previous: TrainingSyncSnapshot) => boolean;
  isLocalCurrent?: (snapshot: TrainingSyncSnapshot) => boolean;
}

const OFF: View = { enabled: false, status: 'off', message: null };
const EMPTY_META: Metadata = { enabled: false, revision: null, fingerprint: null };
const metaKey = (account: string, handle: string) =>
  'cf-tracker-training-sync-v1:' + encodeURIComponent(account) + ':' + encodeURIComponent(handle.trim().toLowerCase());

export function parseTrainingSyncSnapshot(value: unknown): TrainingSyncSnapshot | null {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1
    || !('training' in value) || !('target' in value) || !('adaptive' in value)
    || typeof value.adaptive !== 'boolean'
    || !(value.target === null || (typeof value.target === 'number' && Number.isSafeInteger(value.target)
      && value.target >= 800 && value.target <= 10000))) return null;
  const goal = 'goal' in value && value.goal !== null ? parseGoalSettings(value.goal) : null;
  if ('goal' in value && value.goal !== null && !goal) return null;
  const training = parseTrainingState(value.training);
  return training ? { version: 1, training, target: value.target, adaptive: value.adaptive, goal } : null;
}

function readMeta(key: string): Metadata {
  const raw = window.localStorage.getItem(key);
  if (raw === null) return { ...EMPTY_META };
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== 'object' || !('enabled' in data) || typeof data.enabled !== 'boolean'
    || !('revision' in data) || !(data.revision === null || (typeof data.revision === 'number'
      && Number.isSafeInteger(data.revision) && data.revision >= 0))
    || !('fingerprint' in data) || !(data.fingerprint === null || (typeof data.fingerprint === 'string'
      && /^[a-f0-9]{64}$/.test(data.fingerprint)))) throw new Error('Sync settings are unreadable.');
  return { enabled: data.enabled, revision: data.revision, fingerprint: data.fingerprint };
}

/** Restore must remain local. Unknown or unreadable sync settings fail closed. */
export function isTrainingSyncOff(accountId: string | null, handle: string): boolean {
  if (!accountId || !handle.trim()) return true;
  try { return !readMeta(metaKey(accountId, handle.trim().toLowerCase())).enabled; }
  catch { return false; }
}

// Keep only a digest in sync metadata. Journal text stays in the training store.
async function fingerprint(snapshot: TrainingSyncSnapshot): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function failure(error: unknown): View['status'] {
  return error instanceof ApiError && (error.kind === 'unreachable' || error.kind === 'timeout') ? 'offline' : 'error';
}

function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

/** One controller owns one account and handle. Every continuation checks its generation. */
class SyncController {
  private meta: Metadata = { ...EMPTY_META };
  private generation = 0;
  private abort: AbortController | null = null;
  private busy = false;
  private pending = false;
  private disposed = false;
  private conflictRevision: number | null = null;
  private awaitingApply: { expected: string; previous: string; revision: number; fingerprint: string } | null = null;
  private readonly key: string;

  constructor(
    private readonly account: string,
    private readonly handle: string,
    private readonly current: () => Options,
    private readonly isCurrent: () => boolean,
    private readonly publish: (view: View) => void,
  ) {
    this.key = metaKey(account, handle);
  }

  start() {
    try {
      this.meta = readMeta(this.key);
      this.show(this.meta.enabled ? 'loading' : 'off');
      if (this.meta.enabled) this.reconcile();
    } catch {
      this.publish({ ...OFF, status: 'error', message: 'Sync settings could not be read in this browser.' });
    }
  }

  dispose() {
    this.disposed = true;
    this.invalidate();
  }

  private valid(generation: number) {
    return !this.disposed && this.isCurrent() && generation === this.generation;
  }

  private storageReady() {
    if (syncApplyStorageReady(trainingStorageKey(this.account, this.handle))) return true;
    this.show('error', 'Sync is paused until browser storage recovery is complete.');
    return false;
  }

  private invalidate() {
    this.generation++;
    this.abort?.abort();
    this.abort = null;
    this.busy = false;
    this.pending = false;
    this.awaitingApply = null;
  }

  private show(status: Status, message: string | null = null) {
    if (!this.disposed && this.isCurrent()) this.publish({ enabled: this.meta.enabled, status, message });
  }

  private save(meta: Metadata) {
    window.localStorage.setItem(this.key, JSON.stringify(meta));
    this.meta = meta;
  }

  private local(): TrainingSyncSnapshot {
    const { state: training, target, adaptive, goal = null } = this.current();
    const snapshot = parseTrainingSyncSnapshot({ version: 1, training, target, adaptive, goal });
    if (!snapshot) throw new Error('Local training data could not be validated.');
    return snapshot;
  }

  private sameLocal(snapshot: TrainingSyncSnapshot) {
    return JSON.stringify(this.local()) === JSON.stringify(snapshot);
  }

  private persistedLocalCurrent(snapshot: TrainingSyncSnapshot) {
    if (this.current().isLocalCurrent?.(snapshot) !== false) return true;
    this.show('error', 'Local training changed or could not be read. Reload the saved copy before syncing.');
    return false;
  }

  private conflict(revision: number, message = 'Local and server training differ. Choose which copy to keep.') {
    this.conflictRevision = revision;
    this.show('conflict', message);
  }

  enable = () => {
    if (!this.isCurrent() || this.meta.enabled) return;
    this.invalidate();
    try {
      this.save({ ...readMeta(this.key), enabled: true });
      this.reconcile();
    } catch {
      this.show('error', 'Sync settings could not be saved in this browser.');
    }
  };

  disable = () => {
    if (!this.isCurrent()) return;
    this.invalidate();
    this.conflictRevision = null;
    try {
      this.save({ ...readMeta(this.key), enabled: false });
      this.show('off');
    } catch {
      this.meta = { ...this.meta, enabled: false };
      this.show('error', 'Sync stopped for this session. The browser could not save the setting.');
    }
  };

  storageChanged = () => {
    if (!this.isCurrent()) return;
    this.invalidate();
    this.conflictRevision = null;
    try {
      this.meta = readMeta(this.key);
      this.show(this.meta.enabled ? 'loading' : 'off');
      if (this.meta.enabled) this.reconcile();
    } catch {
      this.meta = { ...EMPTY_META };
      this.show('error', 'Sync settings could not be read in this browser.');
    }
  };

  localChanged = () => {
    if (!this.meta.enabled) return;
    if (this.current().paused) {
      this.invalidate();
      this.show('error', 'Sync is paused until local training can be saved.');
      return;
    }
    if (this.awaitingApply) {
      const applied = this.awaitingApply;
      const current = JSON.stringify(this.local());
      if (current === applied.expected) {
        this.awaitingApply = null;
        try {
          this.save({ enabled: true, revision: applied.revision, fingerprint: applied.fingerprint });
          this.show('synced');
        } catch {
          this.show('error', 'The sync position could not be saved in this browser.');
        }
        return;
      }
      if (current === applied.previous) return;
      this.awaitingApply = null;
      this.conflict(applied.revision);
      return;
    }
    this.reconcile();
  };

  retry = () => {
    if (this.meta.enabled && !this.current().paused) {
      this.awaitingApply = null;
      this.reconcile();
    }
  };

  useRemote = () => {
    if (this.meta.enabled && this.conflictRevision !== null) this.reconcile('remote');
  };

  keepLocal = () => {
    if (this.meta.enabled && this.conflictRevision !== null) this.reconcile('local');
  };

  private reconcile(choice?: Choice) {
    if (!this.meta.enabled || !this.isCurrent() || this.disposed) return;
    if (!this.storageReady()) return;
    if (this.current().paused) {
      this.show('error', 'Sync is paused until local training can be saved.');
      return;
    }
    if (this.awaitingApply) return;
    if (this.busy) {
      if (!choice) this.pending = true;
      return;
    }
    let choiceLocal: string | null = null;
    if (choice) {
      try { choiceLocal = JSON.stringify(this.local()); }
      catch { this.show('error', 'Local training could not be read. Resolve browser storage before syncing.'); return; }
    }
    const generation = this.generation;
    const controller = new AbortController();
    this.abort = controller;
    this.busy = true;
    this.show('loading');
    void this.run(generation, controller.signal, choice, choiceLocal).catch((error: unknown) => {
      if (!this.valid(generation)) return;
      if (isConflict(error)) {
        // A write lost its CAS. Fetch again before offering a choice.
        this.pending = true;
        this.conflictRevision = -1;
      } else {
        const status = failure(error);
        this.show(status, error instanceof ApiError && error.status === 412
          ? 'The signed-in account changed. Refresh your session before retrying.'
          : status === 'offline'
            ? 'Sync is offline. Your local changes are retained.'
            : 'Training sync could not complete. Your local changes are retained. Retry when ready.');
      }
    }).finally(() => {
      if (!this.valid(generation)) return;
      this.busy = false;
      this.abort = null;
      if (this.pending) {
        this.pending = false;
        this.reconcile();
      }
    });
  }

  private async run(generation: number, signal: AbortSignal, choice?: Choice, choiceLocal: string | null = null) {
    const remote = await trainingSyncApi.get(this.account, this.handle, signal);
    if (!this.valid(generation)) return;
    const remoteSnapshot = remote.state === null ? null : parseTrainingSyncSnapshot(remote.state);
    if (remote.state !== null && !remoteSnapshot) throw new Error('Invalid remote training data.');
    const local = this.local();
    const localHash = await fingerprint(local);
    const remoteHash = remoteSnapshot ? await fingerprint(remoteSnapshot) : null;
    if (!this.valid(generation)) return;
    if (!this.storageReady()) return;
    if (this.current().paused) {
      this.show('error', 'Sync is paused until local training can be saved.');
      return;
    }
    if (!this.sameLocal(local)) { this.pending = true; return; }
    if (!this.persistedLocalCurrent(local)) return;
    // A second tab may have changed opt-in or the last acknowledged revision.
    if (JSON.stringify(readMeta(this.key)) !== JSON.stringify(this.meta)) { this.storageChanged(); return; }

    if (choice) {
      if (remote.revision !== this.conflictRevision) { this.conflict(remote.revision); return; }
      if (JSON.stringify(local) !== choiceLocal) {
        this.pending = false;
        this.conflict(remote.revision, 'Local training changed while checking the server. Choose again.');
        return;
      }
      if (choice === 'remote') {
        const replacement = remoteSnapshot ?? { version: 1 as const, training: emptyTrainingState(), target: null, adaptive: false, goal: null };
        const replacementHash = remoteHash ?? await fingerprint(replacement);
        if (!this.valid(generation)) return;
        if (!this.sameLocal(local)) { this.pending = true; return; }
        this.apply(replacement, local, remote.revision, replacementHash);
        return;
      }
      await this.upload(local, localHash, remote.revision, generation, signal);
      return;
    }

    if (remoteHash === localHash || (remoteSnapshot === null && this.meta.revision === remote.revision
      && this.meta.fingerprint === localHash)) {
      this.save({ enabled: true, revision: remote.revision, fingerprint: localHash });
      this.conflictRevision = null;
      this.show('synced');
    } else if (this.conflictRevision === -1) {
      this.conflict(remote.revision);
    } else if (remoteSnapshot === null && (this.meta.revision === null || this.meta.fingerprint === null)) {
      await this.upload(local, localHash, remote.revision, generation, signal);
    } else if (this.meta.fingerprint !== null && this.meta.revision === remote.revision) {
      await this.upload(local, localHash, remote.revision, generation, signal);
    } else if (remoteSnapshot && this.meta.fingerprint === localHash && this.meta.revision !== null) {
      this.apply(remoteSnapshot, local, remote.revision, remoteHash!);
    } else {
      this.conflict(remote.revision);
    }
  }

  private apply(snapshot: TrainingSyncSnapshot, previous: TrainingSyncSnapshot, revision: number, hash: string) {
    this.awaitingApply = {
      expected: JSON.stringify(snapshot), previous: JSON.stringify(previous), revision, fingerprint: hash,
    };
    if (!this.current().onApply(snapshot, previous)) {
      this.awaitingApply = null;
      throw new Error('Local training could not be saved.');
    }
    this.conflictRevision = null;
    this.show('loading', 'Applying the server copy to this browser.');
    // Some callers update synchronously. Others publish their state on the next render.
    if (this.sameLocal(snapshot)) this.localChanged();
  }

  private async upload(local: TrainingSyncSnapshot, hash: string, revision: number, generation: number, signal: AbortSignal) {
    if (!this.storageReady() || !this.persistedLocalCurrent(local)) return;
    this.show('saving');
    const result: TrainingRemote = await trainingSyncApi.put(this.account, this.handle, local, revision, signal);
    if (!this.valid(generation)) return;
    if (!this.storageReady()) return;
    const saved = parseTrainingSyncSnapshot(result.state);
    if (!saved || result.revision <= revision) throw new Error('Invalid save response.');
    const savedHash = await fingerprint(saved);
    if (!this.valid(generation)) return;
    if (savedHash !== hash) {
      // The server preserves history omitted by an older local copy. Only accept
      // that specific addition, and never replace edits made during the upload.
      const normalized = { ...saved, training: { ...saved.training,
        reviewHistory: local.training.reviewHistory ? saved.training.reviewHistory : undefined,
        cards: saved.training.cards.map((card, index) => {
          const original = local.training.cards[index];
          return original && !('pausedAt' in original) && card.pausedAt != null
            ? { ...card, pausedAt: undefined } : card;
        }) } };
      if (JSON.stringify(normalized) !== JSON.stringify(local)) throw new Error('Invalid save response.');
      if (this.sameLocal(local)) { this.apply(saved, local, result.revision, savedHash); return; }
      this.save({ enabled: true, revision: result.revision, fingerprint: hash });
      this.pending = true;
      return;
    }
    this.save({ enabled: true, revision: result.revision, fingerprint: hash });
    this.conflictRevision = null;
    this.show('synced');
    if (!this.sameLocal(local)) this.pending = true;
  }

  deleteRemote = () => {
    if (!this.isCurrent()) return;
    if (!this.storageReady()) return;
    this.invalidate();
    const generation = this.generation;
    const controller = new AbortController();
    this.abort = controller;
    this.busy = true;
    this.show('loading');
    void (async () => {
      const remote = await trainingSyncApi.get(this.account, this.handle, controller.signal);
      if (!this.valid(generation)) return;
      const result = await trainingSyncApi.delete(this.account, this.handle, remote.revision, controller.signal);
      if (!this.valid(generation)) return;
      if (result.state !== null || result.revision <= remote.revision) throw new Error('Invalid deletion response.');
      this.save({ enabled: false, revision: result.revision, fingerprint: null });
      this.conflictRevision = null;
      this.show('off', 'The server copy was deleted. Local training was kept.');
    })().catch((error: unknown) => {
      if (!this.valid(generation)) return;
      this.show(failure(error), isConflict(error)
        ? 'The server copy changed. Review it and retry deletion.'
        : 'The server copy could not be deleted. Local training was kept.');
    }).finally(() => {
      if (this.valid(generation)) { this.busy = false; this.abort = null; }
    });
  };
}

export function useTrainingSync(options: Options) {
  const { accountId, handle, state, target, adaptive, goal = null, paused = false } = options;
  const normalizedHandle = handle.trim().toLowerCase();
  const identity = accountId && normalizedHandle ? JSON.stringify([accountId, normalizedHandle]) : null;
  const identityRef = useRef(identity);
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    identityRef.current = identity;
    optionsRef.current = options;
    return () => { identityRef.current = null; };
  });
  const controller = useRef<SyncController | null>(null);
  const [view, setView] = useState<{ identity: string | null; value: View }>({ identity: null, value: OFF });

  useEffect(() => {
    if (!identity || !accountId || !normalizedHandle) return;
    const instance = new SyncController(accountId, normalizedHandle, () => optionsRef.current,
      () => identityRef.current === identity, value => setView({ identity, value }));
    controller.current = instance;
    instance.start();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === metaKey(accountId, normalizedHandle)) instance.storageChanged();
    };
    const onReconnect = () => instance.retry();
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', onReconnect);
    window.addEventListener('focus', onReconnect);
    return () => {
      instance.dispose();
      if (controller.current === instance) controller.current = null;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onReconnect);
      window.removeEventListener('focus', onReconnect);
    };
  }, [identity, accountId, normalizedHandle]);

  const localSignature = JSON.stringify([state, target, adaptive, goal, paused]);
  useEffect(() => {
    controller.current?.localChanged();
  }, [identity, localSignature]);

  const invoke = useCallback((action: 'enable' | 'disable' | 'retry' | 'useRemote' | 'keepLocal' | 'deleteRemote') => {
    controller.current?.[action]();
  }, []);
  const actions = {
    enable: useCallback(() => invoke('enable'), [invoke]),
    disable: useCallback(() => invoke('disable'), [invoke]),
    retry: useCallback(() => invoke('retry'), [invoke]),
    useRemote: useCallback(() => invoke('useRemote'), [invoke]),
    keepLocal: useCallback(() => invoke('keepLocal'), [invoke]),
    deleteRemote: useCallback(() => invoke('deleteRemote'), [invoke]),
  };
  return { ...(view.identity === identity ? view.value : OFF), ...actions };
}
