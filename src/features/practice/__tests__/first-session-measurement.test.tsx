import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@/testing/setup';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as measurement from '@/features/practice/model/firstSessionMeasurement';
import * as landing from '@/features/practice/model/landingPage';
import { useFirstSessionMeasurement } from '@/features/practice/model/useFirstSessionMeasurement';
import { FirstSessionMeasurement } from '@/features/practice/components/FirstSessionMeasurement';

const storage = new Map<string, string>();
const now = 1_800_000_000_000;

beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
  vi.mocked(localStorage.removeItem).mockImplementation(key => { storage.delete(key); });
  vi.spyOn(Date, 'now').mockReturnValue(now);
  vi.spyOn(measurement, 'sendMeasurement').mockResolvedValue(204);
  vi.spyOn(measurement, 'newMeasurementToken').mockReturnValue('a'.repeat(64));
});
afterEach(() => { vi.restoreAllMocks(); });

describe('optional first session measurement', () => {
  it('keeps landing grouping off unless separately selected', () => {
    function Harness() {
      const m = useFirstSessionMeasurement(true, null, false);
      return <FirstSessionMeasurement measurement={m} started={false} />;
    }
    const first = render(<Harness />);
    expect(screen.getByRole('checkbox', { name: /group my start/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Agree to measure/ }));
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
    first.unmount();
    render(<Harness />);
    fireEvent.click(screen.getByRole('checkbox', { name: /group my start/ }));
    fireEvent.click(screen.getByRole('button', { name: /Agree to measure/ }));
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
  });

  it('sends the fixed landing category only after separate consent and preserves it on retry', async () => {
    vi.mocked(measurement.newMeasurementToken).mockReturnValue('v3' + 'a'.repeat(64));
    vi.spyOn(landing, 'currentLandingPage').mockReturnValue('topic:graphs');
    vi.mocked(measurement.sendMeasurement).mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useFirstSessionMeasurement(true, now, false));
    act(() => result.current.arm(true));
    act(() => result.current.start(now, true));
    await waitFor(() => expect(result.current.error).toMatch(/could not be sent/));
    expect(measurement.newMeasurementToken).toHaveBeenCalledWith(now, true);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.session?.startedSent).toBe(true));
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[3])).toEqual(['topic:graphs', 'topic:graphs']);
    expect(measurement.parseMeasurementSession(JSON.stringify(result.current.session))?.landingPage).toBe('topic:graphs');
    expect(measurement.parseMeasurementSession(JSON.stringify({ ...result.current.session, landingPage: '/private' }))).toBeNull();
  });

  it('sends nothing and stores no claim before consent or without a practice task', async () => {
    const { result } = renderHook(() => useFirstSessionMeasurement(true, null, false));
    act(() => result.current.start(now, true));
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
    act(() => result.current.arm());
    act(() => result.current.start(now, false));
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
    act(() => result.current.stop());
    expect(result.current.view).toBe('idle');
  });

  it('sends each event once, only for the sampled plan, and resumes the consented session', async () => {
    const { result, rerender, unmount } = renderHook(({ eligible, plan, complete }) =>
      useFirstSessionMeasurement(eligible, plan, complete), { initialProps: { eligible: true, plan: null as number | null, complete: false } });
    act(() => result.current.arm());
    act(() => result.current.start(now, true));
    await waitFor(() => expect(result.current.session?.startedSent).toBe(true));
    rerender({ eligible: true, plan: now + 1, complete: true });
    expect(measurement.sendMeasurement).toHaveBeenCalledTimes(1);
    rerender({ eligible: true, plan: now, complete: true });
    await waitFor(() => expect(result.current.session?.completedSent).toBe(true));
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started', 'completed']);
    unmount();
    const resumed = renderHook(() => useFirstSessionMeasurement(true, now, true));
    expect(resumed.result.current.session?.completedSent).toBe(true);
    expect(measurement.sendMeasurement).toHaveBeenCalledTimes(2);
  });

  it('withdraws while a start is delayed and ignores the stale response', async () => {
    let finish!: (status: number) => void;
    vi.mocked(measurement.sendMeasurement).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { result, rerender } = renderHook(({ complete }) => useFirstSessionMeasurement(true, now, complete),
      { initialProps: { complete: false } });
    act(() => result.current.arm());
    act(() => result.current.start(now, true));
    await waitFor(() => expect(measurement.sendMeasurement).toHaveBeenCalledTimes(1));
    act(() => result.current.stop());
    rerender({ complete: true });
    await waitFor(() => expect(result.current.session).toBeNull());
    await act(async () => { finish(204); });
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started', 'revoked']);
    expect(storage.get(measurement.MEASUREMENT_CLAIM)).toBe('revoked');
  });

  it('retries failed requests with the same token and stops when eligibility is lost', async () => {
    vi.mocked(measurement.sendMeasurement).mockRejectedValueOnce(new Error('offline'));
    const { result, rerender } = renderHook(({ eligible }) => useFirstSessionMeasurement(eligible, now, false),
      { initialProps: { eligible: true } });
    act(() => result.current.arm());
    act(() => result.current.start(now, true));
    await waitFor(() => expect(result.current.error).toMatch(/could not be sent/));
    rerender({ eligible: false });
    act(() => result.current.retry());
    expect(measurement.sendMeasurement).toHaveBeenCalledTimes(1);
    rerender({ eligible: true });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.session?.startedSent).toBe(true));
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[0])).toEqual(['a'.repeat(64), 'a'.repeat(64)]);
  });

  it('withdraws a cloned tab session when the browser claim is revoked elsewhere', async () => {
    const { result, rerender } = renderHook(({ complete }) => useFirstSessionMeasurement(true, now, complete),
      { initialProps: { complete: false } });
    act(() => result.current.arm());
    act(() => result.current.start(now, true));
    await waitFor(() => expect(result.current.session?.startedSent).toBe(true));
    storage.set(measurement.MEASUREMENT_CLAIM, 'revoked');
    const event = new Event('storage');
    Object.defineProperties(event, { key: { value: measurement.MEASUREMENT_CLAIM }, newValue: { value: 'revoked' } });
    act(() => { window.dispatchEvent(event); });
    rerender({ complete: true });
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started', 'revoked']);
  });

  it('does not resume collection after an unpersisted withdrawal and reload', async () => {
    const first = renderHook(() => useFirstSessionMeasurement(true, now, false));
    act(() => first.result.current.arm());
    act(() => first.result.current.start(now, true));
    await waitFor(() => expect(first.result.current.session?.startedSent).toBe(true));
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new Error('storage unavailable'); });
    vi.mocked(measurement.sendMeasurement).mockRejectedValueOnce(new Error('offline'));
    act(() => first.result.current.stop());
    await waitFor(() => expect(first.result.current.error).toMatch(/remove/));
    first.unmount();
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });
    const reloaded = renderHook(() => useFirstSessionMeasurement(true, now, true));
    expect(reloaded.result.current.view).toBe('paused');
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started', 'revoked']);
    act(() => reloaded.result.current.stop());
    await waitFor(() => expect(reloaded.result.current.view).toBe('removed'));
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started', 'revoked', 'revoked']);
  });

  it('requires an explicit resume for pending events restored in a tab', async () => {
    storage.set(measurement.MEASUREMENT_CLAIM, '1');
    storage.set(measurement.MEASUREMENT_SESSION, JSON.stringify({ token: 'a'.repeat(64), planCreatedAt: now,
      phase: 'active', startedSent: false, completionWanted: false, completedSent: false }));
    const restored = renderHook(() => useFirstSessionMeasurement(true, now, true));
    expect(restored.result.current.view).toBe('paused');
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
    act(() => restored.result.current.resume());
    await waitFor(() => expect(restored.result.current.session?.completedSent).toBe(true));
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started', 'completed']);
  });

  it('persists a failed completion transition before retrying its event', async () => {
    const { result, rerender } = renderHook(({ complete }) => useFirstSessionMeasurement(true, now, complete),
      { initialProps: { complete: false } });
    act(() => result.current.arm());
    act(() => result.current.start(now, true));
    await waitFor(() => expect(result.current.session?.startedSent).toBe(true));
    vi.mocked(sessionStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    rerender({ complete: true });
    await waitFor(() => expect(result.current.error).toMatch(/storage/));
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started']);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.session?.completedSent).toBe(true));
    expect(vi.mocked(measurement.sendMeasurement).mock.calls.map(call => call[1])).toEqual(['started', 'completed']);
  });

  it('fails closed on unavailable storage, another tab claim, and expired sessions', async () => {
    const first = renderHook(() => useFirstSessionMeasurement(true, null, false));
    act(() => first.result.current.arm());
    storage.set(measurement.MEASUREMENT_CLAIM, '1');
    act(() => first.result.current.start(now, true));
    expect(first.result.current.view).toBe('claimed');
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
    first.unmount();
    storage.clear();
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    const second = renderHook(() => useFirstSessionMeasurement(true, null, false));
    act(() => second.result.current.arm());
    act(() => second.result.current.start(now, true));
    expect(second.result.current.view).toBe('blocked');
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
    second.unmount();
    storage.set(measurement.MEASUREMENT_CLAIM, '1');
    storage.set(measurement.MEASUREMENT_SESSION, JSON.stringify({ token: 'a'.repeat(64), planCreatedAt: now - measurement.MEASUREMENT_WINDOW - 1,
      phase: 'active', startedSent: true, completionWanted: false, completedSent: false }));
    const expired = renderHook(() => useFirstSessionMeasurement(true, now - measurement.MEASUREMENT_WINDOW - 1, true));
    expect(expired.result.current.expired).toBe(true);
    expect(measurement.sendMeasurement).not.toHaveBeenCalled();
  });

  it('sends only bounded data without credentials or referrer', async () => {
    vi.mocked(measurement.sendMeasurement).mockRestore();
    vi.mocked(fetch).mockResolvedValue({ status: 204 } as Response);
    const controller = new AbortController();
    await measurement.sendMeasurement('a'.repeat(64), 'started', controller.signal);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('/api/general/first-session');
    expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'same-origin' });
    expect(JSON.parse(options!.body as string)).toEqual({ session: 'a'.repeat(64), event: 'started', consent: true });
    await measurement.sendMeasurement('v3' + 'a'.repeat(64), 'started', controller.signal, 'topic:graphs');
    expect(JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string)).toEqual({
      session: 'v3' + 'a'.repeat(64), event: 'started', consent: true, landing_page: 'topic:graphs',
    });
    await measurement.sendMeasurement('v3' + 'a'.repeat(64), 'revoked', controller.signal, 'topic:graphs');
    expect(JSON.parse(vi.mocked(fetch).mock.calls[2][1]!.body as string)).not.toHaveProperty('landing_page');
  });

  it('generates a versioned, time-bounded token with fresh random bytes', () => {
    vi.mocked(measurement.newMeasurementToken).mockRestore();
    const first = measurement.newMeasurementToken(now);
    const second = measurement.newMeasurementToken(now);
    expect(first).toMatch(/^v2[a-f0-9]{64}$/);
    expect(first.slice(2, 10)).toBe(Math.floor(now / 1000).toString(16));
    expect(second).not.toBe(first);
    expect(measurement.newMeasurementToken(now, true)).toMatch(/^v3[a-f0-9]{64}$/);
    expect(() => measurement.newMeasurementToken(-1)).toThrow();
  });
});
