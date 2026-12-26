import React, { forwardRef, useMemo, createContext, useContext, useCallback, useRef } from 'react';
import { motion, type HTMLMotionProps, type Easing, type Target, type Variants } from 'framer-motion';
import { useReducedMotion } from '@/shared/hooks/useReducedMotion';
import { cn } from '@/shared/lib/utils';
import type { StaggerConfig, StaggerDirection } from '@/shared/hooks/useStagger';

type MotionDivProps = Omit<HTMLMotionProps<'div'>, 'ref' | 'initial' | 'animate' | 'exit' | 'transition' | 'variants'>;

const directionVariants: Record<StaggerDirection, { initial: Target; animate: Target }> = {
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

interface StaggerContextValue {
  config: Required<StaggerConfig>;
  registerItem: () => number;
}

const StaggerContext = createContext<StaggerContextValue | null>(null);

function useStaggerContext() {
  const context = useContext(StaggerContext);
  if (!context) {
    throw new Error('StaggerItem must be used within a StaggerContainer');
  }
  return context;
}

interface StaggerContainerProps extends MotionDivProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  direction?: StaggerDirection;
  staggerDelay?: number;
  ease?: Easing;
  className?: string;
}

export const StaggerContainer = forwardRef<HTMLDivElement, StaggerContainerProps>(
  ({
    className,
    children,
    delay = 0,
    duration = 500,
    direction = 'up',
    staggerDelay = 100,
    ease = [0.25, 0.46, 0.45, 0.94],
    ...props
  }, ref) => {
    const prefersReducedMotion = useReducedMotion();

    const config = useMemo<Required<StaggerConfig>>(
      () => ({
        delay,
        duration,
        direction,
        staggerDelay,
        ease,
      }),
      [delay, duration, direction, staggerDelay, ease]
    );

    const indexRef = useRef(0);
    const registerItem = useCallback(() => {
      const currentIndex = indexRef.current;
      indexRef.current += 1;
      return currentIndex;
    }, []);

    const containerVariants = useMemo<Variants>(() => {
      if (prefersReducedMotion) {
        return {
          hidden: { opacity: 0 },
          visible: {
            opacity: 1,
            transition: { duration: 0.01, staggerChildren: 0 },
          },
        };
      }

      return {
        hidden: { opacity: 0 },
        visible: {
          opacity: 1,
          transition: {
            staggerChildren: config.staggerDelay / 1000,
            delayChildren: config.delay / 1000,
          },
        },
      };
    }, [config, prefersReducedMotion]);

    const itemVariants = useMemo<Variants>(() => {
      const dir = directionVariants[config.direction];
      if (prefersReducedMotion) {
        return {
          hidden: { opacity: 0 },
          visible: { opacity: 1, transition: { duration: 0.01 } },
        };
      }
      return {
        hidden: dir.initial,
        visible: {
          ...dir.animate,
          transition: {
            duration: config.duration / 1000,
            ease: config.ease,
          },
        },
      };
    }, [config, prefersReducedMotion]);

    return (
      <StaggerContext.Provider value={{ config, registerItem }}>
        <motion.div
          ref={ref}
          initial="hidden"
          animate="visible"
          variants={containerVariants}
          className={cn(className)}
          {...props}
        >
          {React.Children.map(children, (child) =>
            React.isValidElement(child)
              ? React.cloneElement(child as React.ReactElement<{ variants?: Variants }>, {
                  variants: itemVariants,
                })
              : child
          )}
        </motion.div>
      </StaggerContext.Provider>
    );
  }
);

StaggerContainer.displayName = 'StaggerContainer';

interface StaggerItemProps extends MotionDivProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

export const StaggerItem = forwardRef<HTMLDivElement, StaggerItemProps>(
  ({ className, children, delay = 0, ...props }, ref) => {
    const { config, registerItem } = useStaggerContext();
    const prefersReducedMotion = useReducedMotion();

    const itemIndex = registerItem();

    const itemVariants = useMemo<Variants>(() => {
      const dir = directionVariants[config.direction];
      if (prefersReducedMotion) {
        return {
          hidden: { opacity: 0 },
          visible: { opacity: 1, transition: { duration: 0.01 } },
        };
      }
      return {
        hidden: dir.initial,
        visible: {
          ...dir.animate,
          transition: {
            duration: config.duration / 1000,
            delay: delay / 1000 + itemIndex * (config.staggerDelay / 1000),
            ease: config.ease,
          },
        },
      };
    }, [config, itemIndex, delay, prefersReducedMotion]);

    return (
      <motion.div
        ref={ref}
        initial="hidden"
        animate="visible"
        variants={itemVariants}
        className={cn(className)}
        {...props}
      >
        {children}
      </motion.div>
    );
  }
);

StaggerItem.displayName = 'StaggerItem';

export type { StaggerConfig, StaggerDirection };