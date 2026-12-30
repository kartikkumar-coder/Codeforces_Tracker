import { type ReactNode } from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { ChartDataTable, type ChartTableData } from '@/shared/components/charts/ChartDataTable';

export type ChartState = 'ready' | 'empty' | 'error';

export interface ChartFrameProps {
  chartId: string;
  title: string;
  description?: string;
  state: ChartState;
  errorMessage?: string;
  onRetry?: () => void;
  emptyMessage?: string;
  height: number;
  className?: string;
  tableData?: ChartTableData;
  children: (a11y: { title: string; description: string }) => ReactNode;
}

function requestDataRefresh(): void {
  window.dispatchEvent(new CustomEvent('cf-tracker:refresh'));
}

export function ChartFrame({
  chartId,
  title,
  description,
  state,
  errorMessage,
  onRetry,
  emptyMessage,
  height,
  className,
  tableData,
  children,
}: ChartFrameProps) {
  return (
    <figure
      data-chart-id={chartId}
      role="group"
      aria-label={title}
      className={cn('w-full min-w-0', className)}
    >
      <figcaption className="sr-only">{title}</figcaption>

      {state === 'error' && (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[rgb(var(--destructive))]/30 bg-[rgb(var(--destructive))]/10 p-6 text-center"
          style={{ height }}
        >
          <AlertTriangle className="h-6 w-6 text-[rgb(var(--destructive))]" aria-hidden="true" />
          <p className="text-sm font-medium text-[rgb(var(--foreground))]">
            {errorMessage ?? 'This chart could not be loaded.'}
          </p>
          <button
            type="button"
            onClick={onRetry ?? requestDataRefresh}
            className="rounded-lg border border-[rgb(var(--destructive))]/40 bg-[rgb(var(--destructive))]/15 px-3 py-1.5 text-sm font-medium text-[rgb(var(--foreground))] transition-colors hover:bg-[rgb(var(--destructive))]/25"
          >
            Retry
          </button>
        </div>
      )}

      {state === 'empty' && (
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-6 text-center"
          style={{ height }}
        >
          <Inbox className="h-6 w-6 text-[rgb(var(--muted-foreground))]" aria-hidden="true" />
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            {emptyMessage ?? `No data to show for ${title}.`}
          </p>
        </div>
      )}

      {state === 'ready' && children({ title, description: description ?? title })}
      {state === 'ready' && tableData && <ChartDataTable title={title} {...tableData} />}
    </figure>
  );
}
