import { formatDelta } from '@/shared/components/charts/chartScales';
import { cn } from '@/shared/lib/utils';

export interface DeltaChipProps {
  readonly value: number;
  readonly tone: 'positive' | 'negative' | 'neutral';
  readonly suffix?: string;
  readonly label?: string;
  readonly format?: (value: number) => string;
}

const toneClasses: Record<'positive' | 'negative' | 'neutral', string> = {
  positive: 'text-[rgb(var(--success-text))]',
  negative: 'text-[rgb(var(--destructive-text))]',
  neutral: 'text-[rgb(var(--muted-foreground))]',
};

/** `formatDelta` has no arrow for a flat value, so the chip keeps a flat mark. */
const FLAT_GLYPH = '–';

function directionOf(value: number): 'increase' | 'decrease' | 'no change' {
  if (!Number.isFinite(value) || value === 0) return 'no change';
  return value > 0 ? 'increase' : 'decrease';
}

/**
 * A signed delta chip. The arrow glyph and the accessible name both carry the
 * direction, so the meaning never depends on the colour alone.
 */
export function DeltaChip({ value, tone, suffix, label, format }: DeltaChipProps) {
  const delta = formatDelta(value);
  const direction = directionOf(value);
  const text = format ? format(value) : delta.text;
  const accessibleText = `${label ? `${label} ` : ''}${direction} ${text}${suffix ? ` ${suffix}` : ''}`;

  return (
    <span
      data-delta={label ?? tone}
      aria-label={accessibleText}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-[rgb(var(--card-border))] bg-[rgb(var(--muted))] px-2 py-0.5 text-xs font-medium',
        toneClasses[tone]
      )}
    >
      <span aria-hidden="true" className="text-[0.7em] leading-none">
        {delta.glyph || FLAT_GLYPH}
      </span>
      <span className="font-mono text-[13px] tabular-nums">{text}</span>
      {suffix ? <span>{suffix}</span> : null}
    </span>
  );
}
