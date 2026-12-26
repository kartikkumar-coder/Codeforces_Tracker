import type { MetricTone } from '@/shared/types/metrics';
import { cn } from '@/shared/lib/utils';

export interface ProportionMeterProps {
  readonly value: number;
  readonly max: number;
  readonly tone: MetricTone;
  readonly label: string;
  readonly valueLabel?: string;
  readonly reference?: { readonly value: number; readonly label: string };
}

const toneClasses: Record<MetricTone, string> = {
  primary: 'bg-[rgb(var(--primary))]',
  success: 'bg-[rgb(var(--success))]',
  warning: 'bg-[rgb(var(--warning))]',
  destructive: 'bg-[rgb(var(--destructive))]',
  neutral: 'bg-[rgb(var(--muted-foreground))]',
};

/** A non-finite input is a broken measurement, never a measurement of infinity. */
function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * A proportion meter: a filled track that shows how much of a bounded total is
 * taken, with an optional reference marker for the target to beat.
 */
export function ProportionMeter({
  value,
  max,
  tone,
  label,
  valueLabel,
  reference,
}: ProportionMeterProps) {
  const safeMax = finiteOr(max, 1) > 0 ? finiteOr(max, 1) : 1;
  const clampedValue = Math.min(Math.max(finiteOr(value, 0), 0), safeMax);
  const fillPercent = (clampedValue / safeMax) * 100;
  const referencePercent = reference
    ? Math.min(Math.max((finiteOr(reference.value, 0) / safeMax) * 100, 0), 100)
    : 0;

  return (
    <div
      role="progressbar"
      aria-valuenow={clampedValue}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-label={label}
      data-meter={label}
      className="w-full"
    >
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[rgb(var(--chart-ladder-track))]">
        <div
          className={cn('h-full rounded-full transition-[width] duration-300 ease-out', toneClasses[tone])}
          style={{ width: `${fillPercent}%` }}
        />
        {reference ? (
          <span
            aria-hidden="true"
            data-reference={reference.label}
            title={reference.label}
            className="absolute top-0 h-full w-0.5 bg-[rgb(var(--foreground))]"
            style={{ left: `${referencePercent}%` }}
          />
        ) : null}
      </div>
      {valueLabel || reference ? (
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[rgb(var(--muted-foreground))]">
          {valueLabel ? (
            <span className="font-mono tabular-nums text-[rgb(var(--foreground))]">{valueLabel}</span>
          ) : null}
          {reference ? <span>{reference.label}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
