import { DeltaChip } from '@/components/stats/DeltaChip';
import { ProportionMeter } from '@/components/stats/ProportionMeter';
import { SparkBars } from '@/components/stats/SparkBars';
import type { MetricSpec } from '@/components/stats/types';
import { useCountUp } from '@/hooks/useCountUp';

export interface MetricTileProps {
  readonly spec: MetricSpec;
  readonly index?: number;
}

const MISSING_TEXT = '—';

const STAGGER_MS = 60;

function visibleText(text: string): string {
  return text.trim().length > 0 ? text : MISSING_TEXT;
}

/** A non-finite input is a broken measurement, never a measurement of infinity. */
function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function EncodingSlot({ spec }: { readonly spec: MetricSpec }) {
  switch (spec.encoding) {
    case 'meter': {
      const meter = spec.meter;
      if (!meter) return null;
      return (
        <ProportionMeter
          value={meter.value}
          max={meter.max}
          tone={meter.tone}
          label={meter.label}
          {...(meter.reference ? { reference: meter.reference } : {})}
        />
      );
    }
    case 'stacked': {
      const meter = spec.meter;
      if (!meter) return null;
      const numerator = meter.value.toLocaleString();
      const denominator = meter.max.toLocaleString();
      return (
        <ProportionMeter
          value={meter.value}
          max={meter.max}
          tone={meter.tone}
          label={meter.label}
          valueLabel={`${numerator} of ${denominator}`}
        />
      );
    }
    case 'reference': {
      const reference = spec.reference ?? spec.meter;
      if (!reference) return null;
      return (
        <ProportionMeter
          value={reference.value}
          max={reference.max}
          tone={reference.tone}
          label={reference.label}
          valueLabel={reference.label}
          {...(spec.meter?.reference ? { reference: spec.meter.reference } : {})}
        />
      );
    }
    case 'delta': {
      const delta = spec.delta;
      if (!delta) return null;
      return (
        <DeltaChip
          value={delta.value}
          tone={delta.tone}
          {...(delta.suffix ? { suffix: delta.suffix } : {})}
          {...(spec.format ? { format: spec.format } : {})}
        />
      );
    }
    case 'spark': {
      const spark = spec.spark;
      if (!spark) return null;
      return (
        <SparkBars
          points={spark.points}
          tone={spark.tone}
          label={spark.label}
          {...(spark.baseline !== undefined ? { baseline: spark.baseline } : {})}
        />
      );
    }
  }
}

/**
 * A metric tile: a label, a value with its unit, the comparison the value is
 * read against, and exactly one visual encoding of the magnitude.
 */
export function MetricTile({ spec, index = 0 }: MetricTileProps) {
  const target = finiteOr(spec.value, 0);
  // The hook's count is already rounded and formatted, so an integer metric
  // never shows a fractional value while it animates to the final number.
  const { count } = useCountUp(target, { delay: index * STAGGER_MS });
  const formattedValue = spec.format ? spec.format(spec.value) : count;
  const unit = visibleText(spec.unit);
  const Icon = spec.icon;

  return (
    <article
      data-metric={spec.id}
      data-unit={spec.unit}
      data-baseline={spec.baseline}
      aria-label={`${spec.label}: ${formattedValue} ${unit}`}
      className="flex h-full flex-col rounded-lg border border-[rgb(var(--card-border))] p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[15px] font-medium text-[rgb(var(--muted-foreground))] sm:text-sm">
          {spec.label}
        </span>
        {Icon ? (
          <span
            data-metric-icon
            className="flex size-8 shrink-0 items-center justify-center rounded-md border border-[rgb(var(--card-border))] bg-[rgb(var(--muted))] text-[rgb(var(--muted-foreground))]"
          >
            <Icon className="size-4" />
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="font-mono tabular-nums text-3xl font-semibold leading-tight text-[rgb(var(--foreground))]">
          {formattedValue}
        </span>
        <span className="text-sm text-[rgb(var(--muted-foreground))]">{unit}</span>
      </div>

      <p className="mt-2 text-[15px] text-[rgb(var(--muted-foreground))] sm:text-sm">
        {visibleText(spec.baseline)}
      </p>

      <div className="mt-auto pt-4">
        <EncodingSlot spec={spec} />
      </div>
    </article>
  );
}
