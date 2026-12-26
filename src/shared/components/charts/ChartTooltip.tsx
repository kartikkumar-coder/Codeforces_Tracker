import { cn } from '@/shared/lib/utils';

export interface ChartTooltipRow {
  label: string;
  value: string;
  tone?: 'positive' | 'negative' | 'neutral';
  glyph?: string;
}

export interface ChartTooltipProps {
  title: string;
  rows: readonly ChartTooltipRow[];
  footer?: string;
}

const toneClasses: Record<'positive' | 'negative' | 'neutral', string> = {
  positive: 'text-[rgb(var(--success))]',
  negative: 'text-[rgb(var(--destructive))]',
  neutral: 'text-[rgb(var(--foreground))]',
};

export function ChartTooltip({ title, rows, footer }: ChartTooltipProps) {
  return (
    <div
      className="glass-strong pointer-events-none min-w-[9rem] max-w-[min(15rem,calc(100vw_-_3rem))] rounded-xl border border-[rgb(var(--card-border))] p-3 shadow-xl"
      role="status"
      aria-live="polite"
    >
      <p className="mb-1 wrap-anywhere text-xs text-[rgb(var(--muted-foreground))]">{title}</p>
      {rows.map((row) => (
        <div key={row.label} className="flex items-start justify-between gap-2">
          <span className="text-xs text-[rgb(var(--muted-foreground))]">
            {row.glyph && (
              <span aria-hidden="true" className="mr-1">
                {row.glyph}
              </span>
            )}
            {row.label}
          </span>
          <span className={cn('wrap-anywhere text-right font-mono text-sm tabular-nums', toneClasses[row.tone ?? 'neutral'])}>
            {row.value}
          </span>
        </div>
      ))}
      {footer && <p className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">{footer}</p>}
    </div>
  );
}
