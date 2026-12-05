import type { ComponentType } from 'react';

/** How a metric's magnitude is drawn. Every metric uses exactly one. */
export type MetricEncoding = 'meter' | 'stacked' | 'delta' | 'spark' | 'reference';

/** Tone vocabulary shared by every stat primitive. */
export type MetricTone = 'primary' | 'success' | 'warning' | 'destructive' | 'neutral';

export interface MeterSpec {
  readonly value: number;
  readonly max: number;
  readonly tone: MetricTone;
  /** Human label for the meter, e.g. "Solved of attempted problems". */
  readonly label: string;
  /** Optional reference marker drawn on the track. */
  readonly reference?: { readonly value: number; readonly label: string };
}

export interface DeltaSpec {
  readonly value: number;
  readonly tone: 'positive' | 'negative' | 'neutral';
  /** Unit suffix shown after the number, e.g. "rating". */
  readonly suffix?: string;
}

export interface SparkSpec {
  readonly points: readonly number[];
  readonly tone: MetricTone;
  readonly label: string;
  /** Optional zero/reference baseline drawn as a rule. */
  readonly baseline?: number;
}

export interface ReferenceSpec {
  readonly value: number;
  readonly max: number;
  readonly tone: MetricTone;
  readonly label: string;
}

export interface MetricSpec {
  /** Stable machine id, rendered as data-metric on the tile. */
  readonly id: string;
  readonly label: string;
  readonly value: number;
  /** Unit of the value, e.g. "problems", "rating", "%". Never empty. */
  readonly unit: string;
  /** Formats the value for display. Defaults to a locale-formatted number. */
  readonly format?: (value: number) => string;
  /** The comparison this number is read against. Never empty. */
  readonly baseline: string;
  readonly encoding: MetricEncoding;
  readonly meter?: MeterSpec;
  readonly delta?: DeltaSpec;
  readonly spark?: SparkSpec;
  readonly reference?: ReferenceSpec;
  readonly icon?: ComponentType<{ className?: string }>;
}
