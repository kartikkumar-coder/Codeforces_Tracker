import { cn } from '@/shared/lib/utils';

/**
 * The six atmosphere identities. Kept local to this module so the component
 * never depends on `@/shared/theme/appearance` (which owns the canonical vocabulary
 * and may still be under construction); the values are frozen and identical.
 */
export type { AtmosphereId } from '@/shared/theme/appearance';
import type { AtmosphereId } from '@/shared/theme/appearance';

/** The three motion levels. Frozen vocabulary, identical to `@/shared/theme/appearance`. */
export type MotionLevel = 'full' | 'subtle' | 'off';

export interface AtmosphereProps {
  atmosphere: AtmosphereId;
  motion: MotionLevel;
  className?: string;
}

/**
 * Per-atmosphere layer count. The CSS layer for every atmosphere is bound to
 * `.atmosphere__layer[data-layer='<index>']`, so the count is part of the
 * frozen contract rather than a rendering detail.
 */
const LAYER_COUNTS: Record<AtmosphereId, number> = {
  meridian: 4,
  strata: 4,
  blueprint: 3,
  nebula: 4,
  contour: 3,
  aurora: 2,
  circuit: 2,
  prism: 2,
  paper: 2,
  void: 0,
};

/**
 * Pure, stateless atmosphere renderer.
 *
 * The DOM it produces is the CSS contract:
 *
 * ```html
 * <div class="atmosphere" data-atmosphere="meridian" data-motion="full" aria-hidden="true">
 *   <div class="atmosphere__layer" data-layer="0"></div>
 *   ...
 * </div>
 * ```
 *
 * All art lives in `src/features/appearance/styles/atmosphere.css`; this component contributes structure only.
 */
export function Atmosphere({ atmosphere, motion, className }: AtmosphereProps) {
  const layerCount = LAYER_COUNTS[atmosphere];
  const layers = Array.from({ length: layerCount }, (_, index) => index);

  return (
    <div
      className={cn('atmosphere', className)}
      data-atmosphere={atmosphere}
      data-motion={motion}
      aria-hidden="true"
    >
      {layers.map((index) => (
        <div key={index} className="atmosphere__layer" data-layer={index} />
      ))}
    </div>
  );
}
