import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cfApi } from '@/shared/api/api';
import type { PreferencesResponse } from '@/shared/api/api';
import { useAccountStore } from '@/shared/state/accountStore';
import { createAppearanceSync, startAppearanceSync, type AppearanceSyncBridge } from '@/shared/theme/appearanceSync';

vi.mock('@/shared/api/api', () => ({
  cfApi: {
    getPreferences: vi.fn(),
    savePreferences: vi.fn(),
  },
}));

function makeBridge(initial: AppearanceSyncBridge['getState'] extends () => infer T ? T : never) {
  let state = initial;
  const applied: unknown[] = [];
  const bridge: AppearanceSyncBridge = {
    getState: () => state,
    applyState: (next) => {
      state = next;
      applied.push(next);
    },
  };
  return { bridge, applied, setState: (next: typeof state) => { state = next; } };
}

const BASE_STATE = {
  theme: 'dark' as const,
  colorScheme: 'default' as const,
  atmosphere: 'meridian' as const,
  motion: 'full' as const,
};

function signIn(id: string): void {
  useAccountStore.setState({
    account: { id, email: `${id}@example.com`, isAdmin: false, createdAt: 'now', lastLoginAt: null },
    status: 'authenticated', error: null,
  });
}

const WIRE = { theme: 'dark' as const, color_scheme: 'default' as const,
  atmosphere: 'meridian' as const, motion: 'full' as const };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe('the appearance sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cfApi.getPreferences).mockReset();
    vi.mocked(cfApi.savePreferences).mockReset();
    signIn('a');
  });

  it('pulls the account preferences when the account becomes authenticated', async () => {
    vi.mocked(cfApi.getPreferences).mockResolvedValue({
      preferences: {
        theme: 'light',
        color_scheme: 'default',
        atmosphere: 'nebula',
        motion: 'subtle',
      },
    });
    const { bridge, applied } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);

    useAccountStore.setState({
      account: {
        id: 'a',
        email: 'a@example.com',
        isAdmin: false,
        createdAt: 'now',
        lastLoginAt: null,
      },
      status: 'authenticated',
    });
    await sync.pull();

    expect(cfApi.getPreferences).toHaveBeenCalledWith('a');
    expect(applied).toEqual([
      { theme: 'light', colorScheme: 'default', atmosphere: 'nebula', motion: 'subtle' },
    ]);
  });

  it('pushes a changed preference to the account', async () => {
    vi.mocked(cfApi.getPreferences).mockResolvedValue({
      preferences: {
        theme: 'dark',
        color_scheme: 'default',
        atmosphere: 'meridian',
        motion: 'full',
      },
    });
    vi.mocked(cfApi.savePreferences).mockResolvedValue({
      preferences: {
        theme: 'dark',
        color_scheme: 'default',
        atmosphere: 'nebula',
        motion: 'full',
      },
    });
    const { bridge, setState } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);

    await sync.pull();
    setState({ ...BASE_STATE, atmosphere: 'nebula' });
    await sync.push();

    expect(cfApi.savePreferences).toHaveBeenCalledWith('a', {
      theme: 'dark',
      color_scheme: 'default',
      atmosphere: 'nebula',
      motion: 'full',
    });
  });

  it('never pushes a state that came from the server', async () => {
    vi.mocked(cfApi.getPreferences).mockResolvedValue({
      preferences: {
        theme: 'dark',
        color_scheme: 'default',
        atmosphere: 'meridian',
        motion: 'full',
      },
    });
    const { bridge } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);

    await sync.pull();
    await sync.push();

    expect(cfApi.savePreferences).not.toHaveBeenCalled();
  });

  it('keeps a signed-out guest on localStorage only', async () => {
    useAccountStore.setState({ account: null, status: 'anonymous' });
    const { bridge } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);

    await sync.push();

    expect(cfApi.getPreferences).not.toHaveBeenCalled();
    expect(cfApi.savePreferences).not.toHaveBeenCalled();
  });

  it('never breaks the UI when the server call fails', async () => {
    vi.mocked(cfApi.getPreferences).mockRejectedValue(new Error('offline'));
    const { bridge } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);

    await expect(sync.pull()).resolves.toBeUndefined();
  });

  it('retries a failed initial read on the next edit without replacing the edit', async () => {
    vi.mocked(cfApi.getPreferences).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ preferences: WIRE });
    vi.mocked(cfApi.savePreferences).mockResolvedValue({ preferences: WIRE });
    const { bridge, applied, setState } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);
    await sync.pull();
    setState({ ...BASE_STATE, atmosphere: 'nebula' });
    await sync.push();
    expect(cfApi.getPreferences).toHaveBeenCalledTimes(2);
    expect(applied).toEqual([]);
    expect(cfApi.savePreferences).toHaveBeenCalledWith('a', { ...WIRE, atmosphere: 'nebula' });
  });

  it('ignores a delayed pull after switching between authenticated accounts', async () => {
    const old = deferred<PreferencesResponse>();
    vi.mocked(cfApi.getPreferences).mockImplementation(id => id === 'a' ? old.promise : Promise.resolve({
      preferences: { ...WIRE, atmosphere: 'nebula' },
    }));
    const { bridge, applied } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);
    const first = sync.pull();
    signIn('b');
    await sync.pull();
    old.resolve({ preferences: WIRE });
    await first;
    expect(applied).toEqual([{ ...BASE_STATE, atmosphere: 'nebula' }]);
    expect(vi.mocked(cfApi.getPreferences).mock.calls).toEqual([['a'], ['b']]);
  });

  it('serializes writes and ignores their completion after an account switch', async () => {
    const old = deferred<PreferencesResponse>();
    vi.mocked(cfApi.getPreferences).mockResolvedValue({ preferences: WIRE });
    vi.mocked(cfApi.savePreferences).mockReturnValueOnce(old.promise);
    const { bridge, setState } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);
    await sync.pull();
    setState({ ...BASE_STATE, atmosphere: 'nebula' });
    const first = sync.push();
    await Promise.resolve();
    setState({ ...BASE_STATE, atmosphere: 'aurora' });
    const second = sync.push();
    expect(cfApi.savePreferences).toHaveBeenCalledTimes(1);
    signIn('b');
    await sync.pull();
    old.resolve({ preferences: { ...WIRE, atmosphere: 'nebula' } });
    await Promise.all([first, second]);
    expect(cfApi.savePreferences).toHaveBeenCalledTimes(1);
    expect(cfApi.savePreferences).toHaveBeenCalledWith('a', { ...WIRE, atmosphere: 'nebula' });
    await sync.push();
    expect(cfApi.savePreferences).toHaveBeenCalledTimes(1);
  });

  it('preserves a local edit made while the initial pull is delayed', async () => {
    const pending = deferred<PreferencesResponse>();
    vi.mocked(cfApi.getPreferences).mockReturnValue(pending.promise);
    vi.mocked(cfApi.savePreferences).mockResolvedValue({ preferences: WIRE });
    const { bridge, applied, setState } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);
    const pull = sync.pull();
    setState({ ...BASE_STATE, atmosphere: 'nebula' });
    await sync.push();
    pending.resolve({ preferences: WIRE });
    await pull;
    expect(applied).toEqual([]);
    expect(cfApi.savePreferences).toHaveBeenCalledWith('a', { ...WIRE, atmosphere: 'nebula' });
  });

  it('resets on sign-out and pulls on an authenticated account change', async () => {
    vi.mocked(cfApi.getPreferences).mockResolvedValue({ preferences: WIRE });
    const { bridge } = makeBridge(BASE_STATE);
    const sync = createAppearanceSync(bridge);
    const stop = startAppearanceSync(sync);
    signIn('b');
    useAccountStore.setState({ account: null, status: 'anonymous' });
    await sync.push();
    expect(vi.mocked(cfApi.getPreferences).mock.calls).toEqual([['a'], ['b']]);
    expect(cfApi.savePreferences).not.toHaveBeenCalled();
    stop();
  });
});
