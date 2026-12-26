import { cn } from '@/shared/lib/utils';

export interface ChartLegendItem {
  label: string;
  color: string;
  shape?: 'circle' | 'square' | 'triangle-up' | 'triangle-down' | 'star';
}

export interface ChartLegendProps {
  items: readonly ChartLegendItem[];
  title?: string;
  className?: string;
}

function LegendShape({ shape, color }: { shape: ChartLegendItem['shape']; color: string }) {
  if (shape === 'triangle-up') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <polygon points="5,1 9,9 1,9" fill={color} />
      </svg>
    );
  }
  if (shape === 'triangle-down') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <polygon points="5,9 9,1 1,1" fill={color} />
      </svg>
    );
  }
  if (shape === 'star') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <text x="5" y="9" textAnchor="middle" fontSize="10" fill={color}>
          ★
        </text>
      </svg>
    );
  }
  if (shape === 'square') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <rect x="1" y="1" width="8" height="8" rx="2" fill={color} />
      </svg>
    );
  }
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <circle cx="5" cy="5" r="4" fill={color} />
    </svg>
  );
}

export function ChartLegend({ items, title, className }: ChartLegendProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[rgb(var(--muted-foreground))]',
        className
      )}
    >
      {title && <span className="font-semibold">{title}</span>}
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          <LegendShape shape={item.shape ?? 'circle'} color={item.color} />
          {item.label}
        </span>
      ))}
    </div>
  );
}
