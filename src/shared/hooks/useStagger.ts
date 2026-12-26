import { useMemo, useCallback } from 'react';
import type { Easing } from 'framer-motion';
import { useReducedMotion } from '@/shared/hooks/useReducedMotion';

type StaggerDirection = 'up' | 'down' | 'left' | 'right';

interface StaggerConfig {
  delay?: number;
  duration?: number;
  direction?: StaggerDirection;
  staggerDelay?: number;
  ease?: Easing;
}

const directionVariants: Record<StaggerDirection, { initial: { opacity: number; x?: number; y?: number }; animate: { opacity: number; x?: number; y?: number } }> = {
  up: {
    initial: { opacity: 0, y: 30 },
    animate: { opacity: 1, y: 0 },
  },
  down: {
    initial: { opacity: 0, y: -30 },
    animate: { opacity: 1, y: 0 },
  },
  left: {
    initial: { opacity: 0, x: 30 },
    animate: { opacity: 1, x: 0 },
  },
  right: {
    initial: { opacity: 0, x: -30 },
    animate: { opacity: 1, x: 0 },
  },
};

interface UseStaggerReturn {
  getItemProps: (index: number, itemDelay?: number) => {
    initial: { opacity: number; x?: number; y?: number };
    animate: { opacity: number; x?: number; y?: number };
    transition: { duration: number; delay: number; ease: Easing };
  };
  getContainerProps: () => {
    initial: string;
    animate: string;
    variants: {
      hidden: { opacity: number };
      visible: { opacity: number; transition: { staggerChildren: number; delayChildren: number } };
    };
  };
  config: Required<StaggerConfig>;
}

export function useStagger(config?: Partial<StaggerConfig>): UseStaggerReturn {
  const prefersReducedMotion = useReducedMotion();

  const resolvedConfig = useMemo<Required<StaggerConfig>>(
    () => ({
      delay: config?.delay ?? 0,
      duration: config?.duration ?? 500,
      direction: config?.direction ?? 'up',
      staggerDelay: config?.staggerDelay ?? 100,
      ease: config?.ease ?? [0.25, 0.46, 0.45, 0.94],
    }),
    [config?.delay, config?.duration, config?.direction, config?.staggerDelay, config?.ease]
  );

  const getItemProps = useCallback(
    (index: number, itemDelay = 0) => {
      const dir = directionVariants[resolvedConfig.direction];
      if (prefersReducedMotion) {
        return {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          transition: { duration: 0.01, delay: 0, ease: 'linear' as const },
        };
      }
      return {
        initial: dir.initial,
        animate: dir.animate,
        transition: {
          duration: resolvedConfig.duration / 1000,
          delay: resolvedConfig.delay / 1000 + itemDelay / 1000 + index * (resolvedConfig.staggerDelay / 1000),
          ease: resolvedConfig.ease,
        },
      };
    },
    [resolvedConfig, prefersReducedMotion]
  );

  const getContainerProps = useCallback(() => {
    if (prefersReducedMotion) {
      return {
        initial: 'hidden',
        animate: 'visible',
        variants: {
          hidden: { opacity: 0 },
          visible: { opacity: 1, transition: { duration: 0.01, staggerChildren: 0, delayChildren: 0 } },
        },
      };
    }
    return {
      initial: 'hidden',
      animate: 'visible',
      variants: {
        hidden: { opacity: 0 },
        visible: {
          opacity: 1,
          transition: {
            staggerChildren: resolvedConfig.staggerDelay / 1000,
            delayChildren: resolvedConfig.delay / 1000,
          },
        },
      },
    };
  }, [resolvedConfig, prefersReducedMotion]);

  return { getItemProps, getContainerProps, config: resolvedConfig };
}

export type { StaggerConfig, StaggerDirection };