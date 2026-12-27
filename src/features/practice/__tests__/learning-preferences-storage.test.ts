import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { EMPTY_LEARNING_PREFERENCES, type LearningPreferences } from '@/features/practice/model/learning';
import { useLearningPreferences } from '@/features/practice/model/useLearningPreferences';

const key = 'fixture-learning';
const storage = new Map<string, string>();
const state = (changes: Partial<LearningPreferences> = {}): LearningPreferences => ({ ...EMPTY_LEARNING_PREFERENCES, ...changes });
beforeEach(() => {
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation(k => storage.get(k) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((k, v) => { storage.set(k, v); });
});
afterEach(() => vi.restoreAllMocks());

describe('learning progress storage', () => {
  it('does not write on mount and applies edits to the newest saved progress', () => {
    storage.set(key, JSON.stringify(state({ studied: ['sorting:foundation'] })));
    const { result } = renderHook(() => useLearningPreferences(key, null));
    expect(localStorage.setItem).not.toHaveBeenCalled();
    storage.set(key, JSON.stringify(state({ studied: ['sorting:foundation', 'graphs:foundation'] })));
    act(() => { result.current.setPreferences(current => ({ ...current, selectedTopic: 'greedy' })); });
    expect(result.current.preferences.studied).toEqual(['sorting:foundation', 'graphs:foundation']);
    expect(JSON.parse(storage.get(key)!).selectedTopic).toBe('greedy');
  });

  it('preserves malformed or future data and retries after repair', () => {
    storage.set(key, JSON.stringify({ ...state(), futureField: 'keep' }));
    const { result } = renderHook(() => useLearningPreferences(key, null));
    expect(result.current.error).toMatch(/left untouched/);
    act(() => { result.current.setPreferences(current => ({ ...current, selectedTopic: 'greedy' })); });
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(JSON.parse(storage.get(key)!).futureField).toBe('keep');
    storage.set(key, JSON.stringify(state({ skipped: ['sorting'] })));
    act(() => { result.current.retry(); });
    expect(result.current.error).toBeNull();
    expect(result.current.preferences).toMatchObject({ selectedTopic: 'greedy', skipped: ['sorting'] });
  });

  it('retains failed changes across navigation and merges another tab on retry', () => {
    storage.set(key, JSON.stringify(state()));
    const first = renderHook(() => useLearningPreferences(key, null));
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    act(() => { first.result.current.setPreferences(current => ({ ...current, studied: [...new Set([...(current.studied ?? []), 'sorting:foundation'])] })); });
    expect(first.result.current.error).toMatch(/could not be saved/);
    first.unmount();
    storage.set(key, JSON.stringify(state({ studied: ['graphs:foundation'] })));
    const second = renderHook(() => useLearningPreferences(key, null));
    act(() => { second.result.current.retry(); });
    expect(second.result.current.preferences.studied).toEqual(['graphs:foundation', 'sorting:foundation']);
    expect(second.result.current.error).toBeNull();
  });

  it('receives storage changes and saves an explicit deep link without removing other progress', () => {
    storage.set(key, JSON.stringify(state({ studied: ['sorting:foundation'] })));
    const { result } = renderHook(() => useLearningPreferences(key, 'graphs'));
    expect(result.current.preferences).toMatchObject({ selectedTopic: 'graphs', studied: ['sorting:foundation'] });
    storage.set(key, JSON.stringify(state({ skipped: ['greedy'] })));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key })));
    expect(result.current.preferences.skipped).toEqual(['greedy']);
  });
});
