/**
 * Server synchronisation for the canonical appearance store.
 *
 * The store owns the appearance state and the DOM writer; this module owns the
 * conversation with the account that owns the state. A signed-out guest keeps
 * localStorage only: nothing is read from or written to the server.
 *
 * The load-immediately-writes-back loop is prevented by comparison, not by a
 * flag: a state is pushed only when it differs from the state the server is
 * known to hold, so applying a state that came FROM the server never pushes
 * it straight back.
 */

import { cfApi } from '@/shared/api/api';
import type { AppearancePreferences } from '@/shared/api/api';
import { useAccountStore } from '@/shared/state/accountStore';
import type { AtmosphereId, MotionLevel, Theme } from '@/shared/theme/appearance';
import type { ColorSchemeName } from '@/shared/theme/colorSchemes';

export interface SyncedAppearance {
  readonly theme: Theme;
  readonly colorScheme: ColorSchemeName;
  readonly atmosphere: AtmosphereId;
  readonly motion: MotionLevel;
}

export interface AppearanceSyncBridge {
  /** Return the current canonical state. */
  getState: () => SyncedAppearance;
  /** Apply a state that came from the server, without pushing it back. */
  applyState: (next: SyncedAppearance) => void;
}

function sameState(a: SyncedAppearance, b: SyncedAppearance): boolean {
  return a.theme === b.theme
    && a.colorScheme === b.colorScheme
    && a.atmosphere === b.atmosphere
    && a.motion === b.motion;
}

function toWire(state: SyncedAppearance): AppearancePreferences {
  return {
    theme: state.theme,
    color_scheme: state.colorScheme,
    atmosphere: state.atmosphere,
    motion: state.motion,
  };
}

function fromWire(preferences: AppearancePreferences): SyncedAppearance {
  return {
    theme: preferences.theme,
    colorScheme: preferences.color_scheme,
    atmosphere: preferences.atmosphere,
    motion: preferences.motion,
  };
}

export interface AppearanceSync {
  /** Pull the account's preferences and apply them. Never rejects. */
  pull: () => Promise<void>;
  /** Push the current state to the account. Never rejects. */
  push: () => Promise<void>;
  /** Forget the server state, e.g. on sign-out. */
  reset: () => void;
}

export function createAppearanceSync(bridge: AppearanceSyncBridge): AppearanceSync {
  let serverState: SyncedAppearance | null = null;
  let accountId: string | null = null;
  let generation = 0;
  let pulling = false;
  let editedDuringPull = false;
  let applying = false;
  const writes = new Map<string, Promise<void>>();

  function isCurrent(id: string, version: number): boolean {
    const state = useAccountStore.getState();
    return generation === version && accountId === id
      && state.status === 'authenticated' && state.account?.id === id;
  }

  async function pull(preserveLocal = false): Promise<void> {
    reset();
    editedDuringPull = preserveLocal;
    const account = useAccountStore.getState();
    const id = account.status === 'authenticated' ? account.account?.id : null;
    if (!id) return;
    accountId = id;
    const version = generation;
    pulling = true;
    try {
      // A previous visit to this account may still have a write in flight.
      const pending = writes.get(id);
      if (pending) await pending;
      if (!isCurrent(id, version)) return;
      const response = await cfApi.getPreferences(id);
      if (!isCurrent(id, version)) return;
      const loaded = fromWire(response.preferences);
      serverState = loaded;
      pulling = false;
      if (editedDuringPull) {
        await push();
      } else {
        applying = true;
        try { bridge.applyState(loaded); } finally { applying = false; }
      }
    } catch {
      // A failed read must never break the UI: the local state stays as it is.
    } finally {
      if (isCurrent(id, version)) pulling = false;
    }
  }

  async function push(): Promise<void> {
    const id = accountId;
    const version = generation;
    if (!id || applying || !isCurrent(id, version)) return;
    if (pulling) { editedDuringPull = true; return; }
    if (serverState === null) {
      // A previous pull may have failed. Retry before writing, while keeping
      // the local edit that triggered this push.
      await pull(true);
      return;
    }
    const previous = writes.get(id) ?? Promise.resolve();
    const write = previous.then(async () => {
      if (!isCurrent(id, version) || serverState === null) return;
      const next = bridge.getState();
      if (sameState(next, serverState)) return;
      try {
        await cfApi.savePreferences(id, toWire(next));
        if (isCurrent(id, version)) serverState = next;
      } catch {
        // Keep the last confirmed state so a later change can retry.
      }
    });
    writes.set(id, write);
    try { await write; } finally { if (writes.get(id) === write) writes.delete(id); }
  }

  function reset(): void {
    generation += 1;
    accountId = null;
    serverState = null;
    pulling = false;
    editedDuringPull = false;
  }

  return { pull, push, reset };
}

/**
 * Start synchronising the appearance with the signed-in account.
 *
 * The subscription fires when the account store's status becomes
 * 'authenticated'. A guest never triggers it, so a signed-out visitor keeps
 * localStorage only.
 */
export function startAppearanceSync(sync: AppearanceSync): () => void {
  const unsubscribe = useAccountStore.subscribe((state, previous) => {
    if (state.status !== previous.status || state.account?.id !== previous.account?.id) {
      sync.reset();
      if (state.status === 'authenticated' && state.account) void sync.pull();
    }
  });
  if (useAccountStore.getState().status === 'authenticated') {
    void sync.pull();
  }
  return unsubscribe;
}
