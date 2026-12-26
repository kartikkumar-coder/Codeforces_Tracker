import { cn } from '@/shared/lib/utils';
import { Atmosphere, type AtmosphereId } from '@/features/appearance/components/Atmosphere';

export interface AtmospherePreviewProps {
  atmosphere: AtmosphereId;
  className?: string;
}

/**
 * A small, clipped, live swatch of an atmosphere.
 *
 * The swatch renders the real `<Atmosphere>` component — never a hand-drawn
 * approximation — inside a fixed-height, overflow-hidden frame. The inner
 * atmosphere is laid out at twice the frame size and scaled back down, so the
 * preview shows the same CSS art the page shows, cropped to a swatch.
 *
 * Motion is always `off`: six simultaneously animating previews would be a
 * performance problem, and a still frame communicates the composition better.
 */
export function AtmospherePreview({ atmosphere, className }: AtmospherePreviewProps) {
  return (
    <div
      className={cn('relative h-16 w-full overflow-hidden rounded-lg', className)}
      data-atmosphere-preview={atmosphere}
      aria-hidden="true"
    >
      <div className="absolute left-0 top-0 h-[200%] w-[200%] origin-top-left scale-50">
        <Atmosphere atmosphere={atmosphere} motion="off" className="h-full w-full" />
      </div>
    </div>
  );
}
