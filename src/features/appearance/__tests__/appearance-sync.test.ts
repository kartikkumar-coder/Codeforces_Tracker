import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cfApi } from '@/shared/api/api';
import { useAccountStore } from '@/shared/state/accountStore';
import { createAppearanceSync, type AppearanceSyncBridge } from '@/shared/theme/appearanceSync';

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

describe('the appearance sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAccountStore.setState({ account: null, status: 'anonymous', error: null });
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

    expect(cfApi.getPreferences).toHaveBeenCalledTimes(1);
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

    expect(cfApi.savePreferences).toHaveBeenCalledWith({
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
});
