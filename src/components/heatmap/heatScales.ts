const HEAT_BUCKET_ALPHAS: readonly number[] = [0, 0.3, 0.5, 0.72, 1];

export function heatFill(bucket: number): string {
  if (!Number.isFinite(bucket) || bucket <= 0) return 'rgb(var(--chart-heat-empty))';
  const alpha = HEAT_BUCKET_ALPHAS[bucket] ?? 1;
  return `rgb(var(--chart-heat-${bucket}) / ${alpha})`;
}

export function heatFutureFill(): string {
  return 'rgb(var(--chart-heat-future))';
}
