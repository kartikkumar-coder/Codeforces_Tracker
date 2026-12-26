import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { applyMotionTokens, MOTION_TIMING, motionDuration } from '@/shared/theme/motion';
import { useMotionVisibility } from '@/shared/hooks/useMotionPolicy';
import { useChartMotion } from '@/shared/hooks/useChartMotion';

describe('workspace motion', () => {
  it('uses shared timings and respects motion levels', () => {
    expect(motionDuration('full', 'chart')).toBe(MOTION_TIMING.chart);
    expect(motionDuration('subtle', 'chart')).toBeLessThan(MOTION_TIMING.chart);
    expect(motionDuration('off', 'page')).toBe(0);
    const root = document.createElement('div');
    applyMotionTokens(root);
    expect(root.style.getPropertyValue('--motion-page')).toBe('260ms');
  });

  it('tracks visibility and removes the listener on unmount', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { unmount } = renderHook(() => useMotionVisibility());
    expect(document.documentElement.dataset.pageVisibility).toBe('hidden');
    visibility.mockReturnValue('visible');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(document.documentElement.dataset.pageVisibility).toBe('visible');
    unmount();
    expect(document.documentElement.dataset.pageVisibility).toBeUndefined();
    visibility.mockRestore();
  });

  it('keeps equivalent polling data stable and accepts actual changes', () => {
    const initial = [{ rating: 1200 }];
    const { result, rerender } = renderHook(({ data }) => useChartMotion(data), { initialProps: { data: initial } });
    rerender({ data: [{ rating: 1200 }] });
    expect(result.current.data).toBe(initial);
    rerender({ data: [{ rating: 1250 }] });
    expect(result.current.data).toEqual([{ rating: 1250 }]);
    expect(result.current.data).not.toBe(initial);
  });
});
