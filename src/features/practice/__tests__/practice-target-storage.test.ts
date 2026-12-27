import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { PRACTICE_TARGET_STORAGE_KEY as key, practiceTargetScope } from '@/features/practice/model/targets';
import { usePracticeTargets } from '@/features/practice/model/usePracticeTargets';

const stored = new Map<string, string>();
const alpha = practiceTargetScope('account-a', 'Alpha');
const beta = practiceTargetScope('account-b', 'Beta');

beforeEach(() => {
  stored.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => stored.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, v) => { stored.set(k, v); });
});
afterEach(() => vi.restoreAllMocks());

describe('difficulty target storage', () => {
  it('does not write on mount and rebases a stale tab on the latest saved map', () => {
    stored.set(key, JSON.stringify([[alpha, 1400]]));
    const { result } = renderHook(() => usePracticeTargets());
    expect(localStorage.setItem).not.toHaveBeenCalled();
    stored.set(key, JSON.stringify([[alpha, 1400], [beta, 1900]]));
    act(() => result.current.setTarget('account-a', 'Alpha', 1600));
    expect(JSON.parse(stored.get(key)!)).toEqual([[alpha, 1600], [beta, 1900]]);
    expect(result.current.targets.get(beta)).toBe(1900);
  });

  it('receives cross-tab changes and deletes only the selected target', () => {
    const { result } = renderHook(() => usePracticeTargets());
    stored.set(key, JSON.stringify([[alpha, 1500], [beta, 1800]]));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key })));
    expect(result.current.targets.get(alpha)).toBe(1500);
    act(() => result.current.setTarget('account-a', 'ALPHA', null));
    expect(JSON.parse(stored.get(key)!)).toEqual([[beta, 1800]]);
  });

  it('keeps a failed selection in the tab and retries without overwriting other changes', () => {
    stored.set(key, JSON.stringify([[alpha, 1400]]));
    const { result } = renderHook(() => usePracticeTargets());
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => result.current.setTarget('account-a', 'Alpha', 1700));
    expect(result.current.targets.get(alpha)).toBe(1700);
    expect(result.current.error).toMatch(/could not be saved/);
    expect(JSON.parse(stored.get(key)!)).toEqual([[alpha, 1400]]);
    stored.set(key, JSON.stringify([[alpha, 1400], [beta, 2000]]));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key })));
    expect(result.current.targets.get(alpha)).toBe(1700);
    act(() => result.current.retry());
    expect(JSON.parse(stored.get(key)!)).toEqual([[alpha, 1700], [beta, 2000]]);
    expect(result.current.error).toBeNull();
  });

  it('never overwrites malformed storage and can retry once it is repaired', () => {
    stored.set(key, '{broken');
    const { result } = renderHook(() => usePracticeTargets());
    act(() => result.current.setTarget('account-a', 'Alpha', 1700));
    expect(stored.get(key)).toBe('{broken');
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/left untouched/);
    stored.set(key, JSON.stringify([[beta, 1800]]));
    act(() => result.current.retry());
    expect(JSON.parse(stored.get(key)!)).toEqual([[beta, 1800], [alpha, 1700]]);
  });

  it('claims a legacy handle once and leaves another account scoped independently', () => {
    stored.set(key, JSON.stringify([['Alpha', 1700], [beta, 1900]]));
    const { result } = renderHook(() => usePracticeTargets());
    act(() => result.current.claim('account-a', 'Alpha'));
    act(() => result.current.claim('account-c', 'Alpha'));
    expect(result.current.targets.get(alpha)).toBe(1700);
    expect(result.current.targets.has(practiceTargetScope('account-c', 'Alpha'))).toBe(false);
    expect(result.current.targets.get(beta)).toBe(1900);
  });
});
