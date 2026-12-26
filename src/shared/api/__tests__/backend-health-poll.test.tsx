import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfApi } from '@/shared/api/api';
import {
  resetBackendHealthForTests,
  subscribeBackendHealth,
} from '@/shared/api/backendHealthStore';
import type { BackendHealthResponse } from '@/shared/types';

vi.mock('@/shared/api/api', () => ({
  cfApi: {
    getHealth: vi.fn(),
  },
}));

const HEALTHY_RESPONSE: BackendHealthResponse = {
  status: 'healthy',
  version: '1.0.0',
  timestamp: 0,
  uptime_seconds: 0,
};

const originalDocumentHidden = Object.getOwnPropertyDescriptor(document, 'hidden');

function setDocumentHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    value: hidden,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  resetBackendHealthForTests();
  setDocumentHidden(false);
  vi.mocked(cfApi.getHealth).mockResolvedValue(HEALTHY_RESPONSE);
});

afterEach(() => {
  resetBackendHealthForTests();
  vi.useRealTimers();
  if (originalDocumentHidden) {
    Object.defineProperty(document, 'hidden', originalDocumentHidden);
  } else {
    Reflect.deleteProperty(document, 'hidden');
  }
});

describe('backend health polling schedule', () => {
  it('fires exactly one scheduled probe after 60 seconds', async () => {
    const unsubscribe = subscribeBackendHealth(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(cfApi.getHealth).mockClear();

    await vi.advanceTimersByTimeAsync(60_000);

    expect(cfApi.getHealth).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('pauses while hidden and probes immediately when visible again', async () => {
    const unsubscribe = subscribeBackendHealth(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(cfApi.getHealth).mockClear();

    setDocumentHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(cfApi.getHealth).not.toHaveBeenCalled();

    setDocumentHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);

    expect(cfApi.getHealth).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
