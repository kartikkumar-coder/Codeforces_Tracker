import { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { useMotionPolicy } from '@/shared/hooks/useMotionPolicy';

interface UseCountUpOptions {
  duration?: number;
  delay?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  separator?: string;
  easing?: (t: number) => number;
  onComplete?: () => void;
}

interface UseCountUpReturn {
  count: string;
  rawValue: number;
  start: () => void;
  reset: () => void;
  isAnimating: boolean;
}

const easeOutCubic = (t: number): number => {
  return 1 - Math.pow(1 - t, 3);
};

const formatNumber = (
  value: number,
  decimals: number,
  prefix: string,
  suffix: string,
  separator: string
): string => {
  const fixed = value.toFixed(decimals);
  const [integer, decimal] = fixed.split('.');
  const formattedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  return `${prefix}${formattedInteger}${decimal ? `.${decimal}` : ''}${suffix}`;
};

export function useCountUp(
  endValue: number,
  options: UseCountUpOptions = {}
): UseCountUpReturn {
  const duration = options.duration ?? 2000;
  const delay = options.delay ?? 0;
  const decimals = options.decimals ?? 0;
  const prefix = options.prefix ?? '';
  const suffix = options.suffix ?? '';
  const separator = options.separator ?? ',';
  const easing = options.easing ?? easeOutCubic;
  const onComplete = options.onComplete;

  const { level } = useMotionPolicy();
  const prefersReducedMotion = level === 'off';
  const [count, setCount] = useState(() => formatNumber(0, decimals, prefix, suffix, separator));
  const [rawValue, setRawValue] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  const animationFrameRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const hasCompletedRef = useRef(false);
  const endValueRef = useRef(endValue);
  const optionsRef = useRef({ duration, delay, easing, onComplete });
  const isAnimatingRef = useRef(false);

  // Update refs in useLayoutEffect to avoid accessing during render
  useLayoutEffect(() => {
    endValueRef.current = endValue;
    optionsRef.current = { duration, delay, easing, onComplete };
  }, [endValue, duration, delay, easing, onComplete]);

  // Keep isAnimatingRef in sync with state
  useLayoutEffect(() => {
    isAnimatingRef.current = isAnimating;
  }, [isAnimating]);

  const animateRef = useRef<(timestamp: number) => void>(() => {});

  // Update animateRef in useLayoutEffect
  useLayoutEffect(() => {
    animateRef.current = (timestamp: number) => {
      const { duration: currentDuration, delay: currentDelay, easing: currentEasing, onComplete: currentOnComplete } = optionsRef.current;
      const currentEndValue = endValueRef.current;

      if (startTimeRef.current === null) {
        startTimeRef.current = timestamp;
      }

      const elapsed = timestamp - startTimeRef.current;

      if (elapsed < currentDelay) {
        animationFrameRef.current = requestAnimationFrame(animateRef.current);
        return;
      }

      const progress = Math.min((elapsed - currentDelay) / currentDuration, 1);
      const easedProgress = currentEasing(progress);
      const currentValue = easedProgress * currentEndValue;

      setRawValue(currentValue);
      setCount(formatNumber(currentValue, decimals, prefix, suffix, separator));

      if (progress < 1) {
        animationFrameRef.current = requestAnimationFrame(animateRef.current);
      } else {
        setRawValue(currentEndValue);
        setCount(formatNumber(currentEndValue, decimals, prefix, suffix, separator));
        setIsAnimating(false);
        hasCompletedRef.current = true;
        currentOnComplete?.();
      }
    };
  }, [decimals, prefix, suffix, separator]);

const start = useCallback((force = false) => {
    if (isAnimatingRef.current) return;

    // Skip auto-animation for zero values (likely from failed API)
    if (!force && endValueRef.current === 0) {
      setRawValue(0);
      setCount(formatNumber(0, decimals, prefix, suffix, separator));
      setIsAnimating(false);
      hasCompletedRef.current = true;
      optionsRef.current.onComplete?.();
      return;
    }

    hasCompletedRef.current = false;
    setIsAnimating(true);
    setRawValue(0);
    setCount(formatNumber(0, decimals, prefix, suffix, separator));
    startTimeRef.current = null;

    if (prefersReducedMotion) {
      setRawValue(endValueRef.current);
      setCount(formatNumber(endValueRef.current, decimals, prefix, suffix, separator));
      setIsAnimating(false);
      hasCompletedRef.current = true;
      optionsRef.current.onComplete?.();
      return;
    }

    animationFrameRef.current = requestAnimationFrame(animateRef.current);
  }, [prefersReducedMotion, decimals, prefix, suffix, separator]);

  const reset = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    startTimeRef.current = null;
    hasCompletedRef.current = false;
    setIsAnimating(false);
    setRawValue(0);
    setCount(formatNumber(0, decimals, prefix, suffix, separator));
  }, [decimals, prefix, suffix, separator]);

  // Auto-start animation on mount and when endValue changes
  useEffect(() => {
    hasCompletedRef.current = false;
    start();
  }, [endValue, start]);

  // Handle reduced motion preference changes
  useEffect(() => {
    if (prefersReducedMotion && !hasCompletedRef.current) {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      setRawValue(endValue);
      setCount(formatNumber(endValue, decimals, prefix, suffix, separator));
      setIsAnimating(false);
      hasCompletedRef.current = true;
      onComplete?.();
    }
  }, [prefersReducedMotion, endValue, onComplete, decimals, prefix, suffix, separator]);

  useEffect(() => {
    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  return { count, rawValue, start, reset, isAnimating };
}

export type { UseCountUpOptions, UseCountUpReturn };
