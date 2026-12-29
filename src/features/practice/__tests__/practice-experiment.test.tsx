import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@/testing/setup';
import { waitFor } from '@testing-library/react';
import * as api from '@/features/practice/model/practiceExperiment';
import * as tokens from '@/features/practice/model/firstSessionMeasurement';
import { usePracticeExperiment } from '@/features/practice/model/usePracticeExperiment';
import { PracticeExperiment } from '@/features/practice/components/PracticeExperiment';

const now = 1_800_000_000_000;
const token = 'v2' + Math.floor(now / 1000).toString(16) + 'a'.repeat(56);
const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
  vi.mocked(localStorage.removeItem).mockImplementation(key => { storage.delete(key); });
  vi.spyOn(Date, 'now').mockReturnValue(now);
  vi.spyOn(tokens, 'newMeasurementToken').mockReturnValue(token);
  vi.spyOn(api, 'experimentAvailable').mockResolvedValue({ available: true, processing: true });
  vi.spyOn(api, 'sendExperiment').mockImplementation(async (_token, action) => action === 'assign' ? 'variant' : null);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('consented Practice experiment', () => {
  it('requires consent and counts only the matching full plan once', async () => {
    const { result, rerender } = renderHook(({ plan, complete }) => usePracticeExperiment(true, plan, complete),
      { initialProps: { plan: null as number | null, complete: false } });
    await waitFor(() => expect(result.current.available).toBe(true));
    act(() => result.current.start(now, true));
    expect(api.sendExperiment).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
    act(() => result.current.join());
    await waitFor(() => expect(result.current.session?.arm).toBe('variant'));
    act(() => result.current.expose());
    await waitFor(() => expect(result.current.session?.exposed).toBe(true));
    expect(api.sendExperiment).toHaveBeenCalledWith(token, 'exposed', expect.any(AbortSignal), 2);
    act(() => result.current.start(now, true));
    await waitFor(() => expect(result.current.session?.started).toBe(true));
    rerender({ plan: now + 1, complete: true });
    expect(api.sendExperiment).toHaveBeenCalledTimes(3);
    rerender({ plan: now, complete: true });
    await waitFor(() => expect(result.current.session?.completed).toBe(true));
    act(() => result.current.confusing());
    await waitFor(() => expect(result.current.session?.confusing).toBe(true));
    act(() => result.current.confusing());
    expect(vi.mocked(api.sendExperiment).mock.calls.map(call => call[1])).toEqual(['assign', 'exposed', 'started', 'completed', 'confusing']);
  });

  it('withdraws before a delayed assignment and ignores its response', async () => {
    let finish!: (value: api.ExperimentArm) => void;
    vi.mocked(api.sendExperiment).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { result } = renderHook(() => usePracticeExperiment(true, null, false));
    await waitFor(() => expect(result.current.available).toBe(true));
    act(() => result.current.join());
    await waitFor(() => expect(api.sendExperiment).toHaveBeenCalledTimes(1));
    act(() => result.current.start(now, true));
    await waitFor(() => expect(result.current.session).toBeNull());
    await act(async () => { finish('variant'); });
    expect(vi.mocked(api.sendExperiment).mock.calls.map(call => call[1])).toEqual(['assign', 'revoke']);
    expect(storage.get(api.EXPERIMENT_CLAIM)).toBe('revoked');
  });

  it('retries failures with the same token and withdraws on a profile change', async () => {
    vi.mocked(api.sendExperiment).mockRejectedValueOnce(new Error('offline'));
    const { result, rerender } = renderHook(({ eligible }) => usePracticeExperiment(eligible, null, false),
      { initialProps: { eligible: true } });
    await waitFor(() => expect(result.current.available).toBe(true));
    act(() => result.current.join());
    await waitFor(() => expect(result.current.error).toMatch(/failed/));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.session?.arm).toBe('variant'));
    rerender({ eligible: false });
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(vi.mocked(api.sendExperiment).mock.calls.map(call => [call[0], call[1]]))
      .toEqual([[token, 'assign'], [token, 'assign'], [token, 'revoke']]);
  });

  it('retries exposure before sending a pending start and completion', async () => {
    const { result, rerender } = renderHook(({ complete }) => usePracticeExperiment(true, complete ? now : null, complete),
      { initialProps: { complete: false } });
    await waitFor(() => expect(result.current.available).toBe(true));
    act(() => result.current.join());
    await waitFor(() => expect(result.current.session?.arm).toBe('variant'));
    vi.mocked(api.sendExperiment).mockRejectedValueOnce(new Error('offline'));
    act(() => result.current.expose());
    await waitFor(() => expect(result.current.error).toMatch(/failed/));
    act(() => result.current.start(now, true));
    rerender({ complete: true });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.session?.completed).toBe(true));
    expect(vi.mocked(api.sendExperiment).mock.calls.map(call => call[1]))
      .toEqual(['assign', 'exposed', 'exposed', 'started', 'completed']);
  });

  it('pauses on reload, preserves withdrawal across failure and retries removal', async () => {
    const session: api.ExperimentSession = { token, arm: 'control', revoking: false, planCreatedAt: null,
      completed: false, confusing: false, confusionWanted: false };
    storage.set(api.EXPERIMENT_CLAIM, '1');
    storage.set(api.EXPERIMENT_SESSION, JSON.stringify(session));
    const { result } = renderHook(() => usePracticeExperiment(true, null, false));
    await waitFor(() => expect(result.current.processing).toBe(true));
    expect(result.current.paused).toBe(true);
    expect(api.sendExperiment).not.toHaveBeenCalled();
    act(() => result.current.resume());
    vi.mocked(api.sendExperiment).mockRejectedValueOnce(new Error('offline'));
    act(() => result.current.stop());
    await waitFor(() => expect(result.current.error).toMatch(/Withdrawal/));
    expect(storage.get(api.EXPERIMENT_CLAIM)).toBe('revoked');
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(vi.mocked(api.sendExperiment).mock.calls.map(call => call[1])).toEqual(['revoke', 'revoke']);
  });

  it('withdraws a recovered session when its consent claim was removed', async () => {
    storage.set(api.EXPERIMENT_SESSION, JSON.stringify({ token, arm: 'control', revoking: false,
      planCreatedAt: null, completed: false, confusing: false, confusionWanted: false }));
    const { result } = renderHook(() => usePracticeExperiment(true, null, false));
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(api.sendExperiment).toHaveBeenCalledWith(token, 'revoke', expect.any(AbortSignal));
    expect(api.sendExperiment).toHaveBeenCalledTimes(1);
  });

  it('keeps an existing legacy session on its original protocol', async () => {
    storage.set(api.EXPERIMENT_CLAIM, '1');
    storage.set(api.EXPERIMENT_SESSION, JSON.stringify({ token, arm: 'control', revoking: false,
      planCreatedAt: null, completed: false, confusing: false, confusionWanted: false }));
    const { result } = renderHook(() => usePracticeExperiment(true, null, false));
    await waitFor(() => expect(result.current.processing).toBe(true));
    act(() => result.current.resume());
    act(() => result.current.expose());
    act(() => result.current.start(now, true));
    expect(api.sendExperiment).not.toHaveBeenCalled();
    act(() => result.current.stop());
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(api.sendExperiment).toHaveBeenCalledWith(token, 'revoke', expect.any(AbortSignal));
  });

  it('fails closed when storage or availability is unavailable', async () => {
    vi.mocked(api.experimentAvailable).mockResolvedValue({ available: false, processing: false });
    const { result } = renderHook(() => usePracticeExperiment(true, null, false));
    await waitFor(() => expect(api.experimentAvailable).toHaveBeenCalled());
    act(() => result.current.join());
    expect(api.sendExperiment).not.toHaveBeenCalled();
    vi.mocked(api.experimentAvailable).mockResolvedValue({ available: true, processing: true });
    act(() => result.current.refreshAvailability());
    await waitFor(() => expect(result.current.available).toBe(true));
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => result.current.join());
    expect(result.current.error).toMatch(/consent/);
    expect(api.sendExperiment).not.toHaveBeenCalled();
  });

  it('ignores an older availability response after a newer refresh', async () => {
    let finish!: (value: { available: boolean; processing: boolean }) => void;
    vi.mocked(api.experimentAvailable).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValue({ available: false, processing: false });
    const { result } = renderHook(() => usePracticeExperiment(true, null, false));
    act(() => { window.dispatchEvent(new Event('focus')); });
    await act(async () => { finish({ available: true, processing: true }); });
    expect(result.current.available).toBe(false);
    act(() => result.current.join());
    expect(api.sendExperiment).not.toHaveBeenCalled();
  });

  it('retries storage without sending events until consent can be saved', async () => {
    const { result } = renderHook(() => usePracticeExperiment(true, null, false));
    await waitFor(() => expect(result.current.available).toBe(true));
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => result.current.join());
    expect(result.current.error).toMatch(/consent/);
    act(() => result.current.retry());
    expect(result.current.error).toBeNull();
    expect(api.sendExperiment).not.toHaveBeenCalled();
    act(() => result.current.join());
    await waitFor(() => expect(result.current.session?.arm).toBe('variant'));
  });

  it('keeps consent and withdrawal available by keyboard', async () => {
    function Panel() {
      const experiment = usePracticeExperiment(true, null, false);
      return <PracticeExperiment experiment={experiment} started={false} />;
    }
    render(<Panel />);
    const join = await screen.findByRole('button', { name: 'Agree and join the study' });
    join.focus();
    expect(join).toHaveFocus();
    fireEvent.click(join);
    const withdraw = await screen.findByRole('button', { name: 'Withdraw from study' });
    withdraw.focus();
    fireEvent.click(withdraw);
    await waitFor(() => expect(api.sendExperiment).toHaveBeenCalledWith(token, 'revoke', expect.any(AbortSignal), 2));
  });

  it('rejects malformed stored sessions', () => {
    expect(api.parseExperimentSession('{')).toBeNull();
    expect(api.parseExperimentSession(JSON.stringify({ token, arm: 'other' }))).toBeNull();
  });
});
