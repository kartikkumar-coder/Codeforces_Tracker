import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { render } from '@/testing/setup';
import { Practice } from '@/features/practice/Practice';
import { PerformanceDiagnosticsSettings } from '@/shared/performance/PerformanceDiagnosticsSettings';
import { cfApi } from '@/shared/api/api';
import { usePracticeTaskMeasurement } from '@/features/practice/model/usePracticeTaskMeasurement';
import { PRACTICE_TASK_CONSENT_KEY, practiceTaskConsent, sendPracticeTaskTiming, setPracticeTaskConsent } from '@/shared/performance/practiceTask';

let consent: string | null;
beforeEach(() => {
  consent = null;
  vi.spyOn(localStorage, 'getItem').mockImplementation(key => key === PRACTICE_TASK_CONSENT_KEY ? consent : null);
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => { if (key === PRACTICE_TASK_CONSENT_KEY) consent = value; });
  vi.spyOn(localStorage, 'removeItem').mockImplementation(key => { if (key === PRACTICE_TASK_CONSENT_KEY) consent = null; });
  vi.mocked(fetch).mockReset().mockResolvedValue(new Response(null, { status: 204 }));
});
afterEach(() => { vi.restoreAllMocks(); });

describe('anonymous Practice readiness measurement', () => {
  it('sends one bounded sample after a new plan becomes ready with separate consent', () => {
    expect(practiceTaskConsent()).toBe(false);
    expect(setPracticeTaskConsent(true)).toBe(true);
    const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
    const { rerender } = renderHook(({ state }) => usePracticeTaskMeasurement(state), {
      initialProps: { state: 'pending' as 'pending' | 'ready' | 'unavailable' | 'skip' },
    });
    clock.mockReturnValue(820);
    rerender({ state: 'ready' });
    rerender({ state: 'unavailable' });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('/api/general/performance');
    expect(options).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(JSON.parse(String(options?.body))).toEqual({
      route: 'practice', device: window.innerWidth < 640 ? 'small' : window.innerWidth < 1024 ? 'medium' : 'large',
      consent: true, task_consent: true, metrics: { PRACTICE_READY: 720 },
    });
  });

  it('does not collect saved plans, unconsented visits, withdrawn consent or out-of-range times', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10);
    const first = renderHook(({ state }) => usePracticeTaskMeasurement(state), {
      initialProps: { state: 'pending' as 'pending' | 'ready' | 'unavailable' | 'skip' },
    });
    setPracticeTaskConsent(true);
    first.rerender({ state: 'ready' });
    first.unmount();
    const second = renderHook(({ state }) => usePracticeTaskMeasurement(state), {
      initialProps: { state: 'pending' as 'pending' | 'ready' | 'unavailable' | 'skip' },
    });
    setPracticeTaskConsent(false);
    setPracticeTaskConsent(true);
    second.rerender({ state: 'unavailable' });
    second.unmount();
    setPracticeTaskConsent(true);
    const third = renderHook(() => usePracticeTaskMeasurement('skip'));
    third.unmount();
    for (const value of [-1, Infinity, NaN, 60001]) sendPracticeTaskTiming('ready', value);
    expect(fetch).not.toHaveBeenCalled();
    clock.mockRestore();
  });

  it('keeps the two settings independent', () => {
    render(<PerformanceDiagnosticsSettings />);
    const task = screen.getByRole('checkbox', { name: 'Share anonymous Practice readiness measurements' });
    const vitals = screen.getByRole('checkbox', { name: 'Share anonymous performance measurements' });
    expect(task).not.toBeChecked();
    fireEvent.click(task);
    expect(task).toBeChecked();
    expect(vitals).not.toBeChecked();
    fireEvent.click(task);
    expect(task).not.toBeChecked();
  });

  it.each(['ready', 'unavailable'] as const)('reports the actual Practice %s outcome once', async outcome => {
    setPracticeTaskConsent(true);
    const problem = { contestId: 2001, index: 'A', name: 'Fixture', type: 'PROGRAMMING', rating: 800, tags: ['implementation'] };
    vi.spyOn(cfApi, 'getPracticeCatalogPage').mockImplementation(async () => {
      if (outcome === 'unavailable') throw new Error('offline');
      return { problems: [problem], nextOffset: null, version: 'test', total: 1 };
    });
    vi.spyOn(cfApi, 'getProblems').mockRejectedValue(new Error('offline'));
    render(<Practice accountId={null} handle="" rating={800} selectedTarget={null}
      onTargetChange={vi.fn()} submissions={[]} canLoadOlder={false} />);
    await waitFor(() => expect(vi.mocked(fetch).mock.calls
      .filter(([url]) => url === '/api/general/performance')).toHaveLength(1));
    const samples = vi.mocked(fetch).mock.calls.filter(([url]) => url === '/api/general/performance');
    expect(samples).toHaveLength(1);
    expect(Object.keys(JSON.parse(String(samples[0][1]?.body)).metrics)).toEqual([
      outcome === 'ready' ? 'PRACTICE_READY' : 'PRACTICE_UNAVAILABLE',
    ]);
  });

  it('records unavailable once and fails closed when storage is blocked', () => {
    setPracticeTaskConsent(true);
    const clock = vi.spyOn(performance, 'now').mockReturnValue(5);
    const { rerender } = renderHook(({ state }) => usePracticeTaskMeasurement(state), {
      initialProps: { state: 'pending' as 'pending' | 'ready' | 'unavailable' | 'skip' },
    });
    clock.mockReturnValue(25);
    rerender({ state: 'unavailable' });
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).metrics).toEqual({ PRACTICE_UNAVAILABLE: 20 });
    vi.mocked(localStorage.getItem).mockImplementation(() => { throw new Error('blocked'); });
    expect(practiceTaskConsent()).toBe(false);
    sendPracticeTaskTiming('ready', 10);
    expect(fetch).toHaveBeenCalledOnce();
  });
});
