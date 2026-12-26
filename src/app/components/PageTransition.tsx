import React, { forwardRef, useMemo } from 'react';
import { motion, AnimatePresence, type Transition, type Easing, type HTMLMotionProps, type TargetAndTransition } from 'framer-motion';
import { useReducedMotion } from '@/shared/hooks/useReducedMotion';
import { cn } from '@/shared/lib/utils';

type TransitionMode = 'pop' | 'slide' | 'fade' | 'premium' | 'zoom' | 'flip';

type PageVariants = {
  initial: TargetAndTransition;
  enter: TargetAndTransition;
  exit: TargetAndTransition;
};

type MotionDivProps = Omit<HTMLMotionProps<'div'>, 'ref' | 'initial' | 'animate' | 'exit' | 'transition' | 'variants' | 'key'>;

interface PageTransitionProps extends MotionDivProps {
  mode?: TransitionMode;
  duration?: number;
  ease?: Easing;
  children: React.ReactNode;
  custom?: React.Key;
}

const variants: Record<TransitionMode, PageVariants> = {
  pop: {
    initial: { opacity: 0, scale: 0.92, filter: 'blur(8px)' },
    enter: { opacity: 1, scale: 1, filter: 'blur(0px)' },
    exit: { opacity: 0, scale: 1.05, filter: 'blur(8px)' },
  },
  slide: {
    initial: { opacity: 0, x: 30, filter: 'blur(8px)' },
    enter: { opacity: 1, x: 0, filter: 'blur(0px)' },
    exit: { opacity: 0, x: -30, filter: 'blur(8px)' },
  },
  fade: {
    initial: { opacity: 0, filter: 'blur(8px)' },
    enter: { opacity: 1, filter: 'blur(0px)' },
    exit: { opacity: 0, filter: 'blur(8px)' },
  },
  premium: {
    initial: { opacity: 0, scale: 0.85, y: 40, rotateX: 15, filter: 'blur(16px)' },
    enter: { opacity: 1, scale: 1, y: 0, rotateX: 0, filter: 'blur(0px)' },
    exit: { opacity: 0, scale: 1.1, y: -20, rotateX: -10, filter: 'blur(16px)' },
  },
  zoom: {
    initial: { opacity: 0, scale: 0.5, filter: 'blur(16px)' },
    enter: { opacity: 1, scale: 1, filter: 'blur(0px)' },
    exit: { opacity: 0, scale: 1.5, filter: 'blur(16px)' },
  },
  flip: {
    initial: { opacity: 0, rotateY: 90, scale: 0.9, filter: 'blur(8px)' },
    enter: { opacity: 1, rotateY: 0, scale: 1, filter: 'blur(0px)' },
    exit: { opacity: 0, rotateY: -90, scale: 0.9, filter: 'blur(8px)' },
  },
};

const transition: Record<TransitionMode, Transition> = {
  pop: { type: 'spring', stiffness: 400, damping: 35 },
  slide: { type: 'spring', stiffness: 400, damping: 35 },
  fade: { duration: 0.3, ease: [0.16, 1, 0.3, 1] },
  premium: { type: 'spring', stiffness: 280, damping: 28, mass: 1.2 },
  zoom: { type: 'spring', stiffness: 350, damping: 30 },
  flip: { type: 'spring', stiffness: 300, damping: 25 },
};

export const PageTransition = forwardRef<HTMLDivElement, PageTransitionProps>(
  ({ className, mode = 'pop', duration = 300, ease, children, custom, ...props }, ref) => {
    const prefersReducedMotion = useReducedMotion();

    const resolvedVariants = useMemo<PageVariants>(() => {
      if (prefersReducedMotion) {
        return {
          initial: { opacity: 0 },
          enter: { opacity: 1 },
          exit: { opacity: 0 },
        };
      }
      return variants[mode];
    }, [mode, prefersReducedMotion]);

    const resolvedTransition = useMemo(() => {
      if (prefersReducedMotion) {
        return { duration: 0.01 };
      }
      const baseTransition = transition[mode];
      if (mode === 'fade') {
        return { ...baseTransition, duration: duration / 1000, ease: ease ?? baseTransition.ease };
      }
      return { ...baseTransition, duration: duration / 1000 };
    }, [mode, duration, ease, prefersReducedMotion]);

    return (
      <AnimatePresence mode="popLayout">
        <motion.div
          ref={ref}
          key={custom}
          initial={resolvedVariants.initial}
          animate={resolvedVariants.enter}
          exit={resolvedVariants.exit}
          transition={resolvedTransition as Transition}
          className={cn('w-full', className)}
          {...props}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    );
  }
);

PageTransition.displayName = 'PageTransition';

interface PageTransitionGroupProps extends MotionDivProps {
  mode?: TransitionMode;
  duration?: number;
  ease?: Easing;
  children: React.ReactNode;
}

export function PageTransitionGroup({
  className: _className,
  mode = 'pop',
  duration = 300,
  ease,
  children,
}: PageTransitionGroupProps) {
  const prefersReducedMotion = useReducedMotion();

  const resolvedVariants = useMemo<PageVariants>(() => {
    if (prefersReducedMotion) {
      return {
        initial: { opacity: 0 },
        enter: { opacity: 1 },
        exit: { opacity: 0 },
      };
    }
    return variants[mode];
  }, [mode, prefersReducedMotion]);

  const resolvedTransition = useMemo(() => {
    if (prefersReducedMotion) {
      return { duration: 0.01 };
    }
    const baseTransition = transition[mode];
    if (mode === 'fade') {
      return { ...baseTransition, duration: duration / 1000, ease: ease ?? baseTransition.ease };
    }
    return { ...baseTransition, duration: duration / 1000 };
  }, [mode, duration, ease, prefersReducedMotion]);

  return (
    <AnimatePresence mode="popLayout">
      {React.Children.map(children, (child, index) =>
        React.isValidElement(child) ? (
          React.cloneElement(
            child as React.ReactElement<{
              initial?: TargetAndTransition;
              animate?: TargetAndTransition;
              exit?: TargetAndTransition;
              transition?: Transition;
            }>,
            {
              key: (child as React.ReactElement).key ?? String(index),
              initial: resolvedVariants.initial,
              animate: resolvedVariants.enter,
              exit: resolvedVariants.exit,
              transition: resolvedTransition as Transition,
            }
          )
        ) : (
          child
        )
      )}
    </AnimatePresence>
  );
}

PageTransitionGroup.displayName = 'PageTransitionGroup';

export type { TransitionMode };