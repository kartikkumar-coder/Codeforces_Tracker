import type { MotionLevel } from '@/shared/theme/appearance';

/** Shared timing for CSS and chart transitions. Values are in milliseconds. */
export const MOTION_TIMING = {
  quick: 120,
  control: 200,
  page: 260,
  chart: 650,
  feedback: 420,
} as const;

export type MotionPurpose = keyof typeof MOTION_TIMING;
export const MOTION_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)';

export function motionDuration(level: MotionLevel, purpose: MotionPurpose): number {
  if (level === 'off') return 0;
  return level === 'subtle' ? Math.round(MOTION_TIMING[purpose] * 0.55) : MOTION_TIMING[purpose];
}

export function applyMotionTokens(root: HTMLElement): void {
  for (const [name, duration] of Object.entries(MOTION_TIMING)) {
    root.style.setProperty(`--motion-${name}`, `${duration}ms`);
  }
  root.style.setProperty('--motion-ease', MOTION_EASING);
}
