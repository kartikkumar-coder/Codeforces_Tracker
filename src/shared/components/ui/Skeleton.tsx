import { cn } from '@/shared/lib/utils';
import { type HTMLAttributes } from 'react';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'circular' | 'rectangular' | 'card' | 'chart';
  width?: string | number;
  height?: string | number;
  lines?: number;
  animated?: boolean;
}

export function Skeleton({
  className,
  variant = 'text',
  width,
  height,
  lines = 1,
  animated = true,
  ...props
}: SkeletonProps) {
  const baseStyles = 'bg-gradient-to-r from-[rgb(var(--secondary))] via-[rgb(var(--muted))] to-[rgb(var(--secondary))] bg-[length:200%_100%] rounded';
    const animation = animated ? 'shimmer' : '';

  switch (variant) {
    case 'circular':
      return (
        <div
          className={cn(baseStyles, 'rounded-full', animation, className)}
          style={{
            width: width || '40px',
            height: height || '40px',
            backgroundSize: '200% 100%',
          }}
          {...props}
        />
      );

    case 'rectangular':
      return (
        <div
          className={cn(baseStyles, animation, className)}
          style={{
            width: width || '100%',
            height: height || '16px',
            backgroundSize: '200% 100%',
          }}
          {...props}
        />
      );

    case 'card':
      return (
        <div className={cn('space-y-3', className)} {...props}>
          <div className={cn(baseStyles, 'h-6 w-3/4 rounded', animation)} style={{ backgroundSize: '200% 100%' }} />
          <div className={cn(baseStyles, 'h-4 w-1/2 rounded', animation)} style={{ backgroundSize: '200% 100%' }} />
          <div className={cn(baseStyles, 'h-4 w-1/3 rounded', animation)} style={{ backgroundSize: '200% 100%' }} />
        </div>
      );

    case 'chart':
      return (
        <div
          className={cn(baseStyles, 'rounded-xl', animation, className)}
          style={{
            width: width || '100%',
            height: height || '300px',
            backgroundSize: '200% 100%',
          }}
          {...props}
        />
      );

    case 'text':
    default:
      if (lines === 1) {
        return (
          <div
            className={cn(baseStyles, 'h-4 rounded', animation, className)}
            style={{
              width: width || '100%',
              backgroundSize: '200% 100%',
            }}
            {...props}
          />
        );
      }

      return (
        <div className={cn('space-y-2', className)} {...props}>
          {Array.from({ length: lines }).map((_, i) => (
            <div
              key={i}
              className={cn(baseStyles, 'h-4 rounded', animation)}
              style={{
                width: i === lines - 1 ? (width || '60%') : '100%',
                backgroundSize: '200% 100%',
              }}
            />
          ))}
        </div>
      );
  }
}

export interface SkeletonStatCardProps extends HTMLAttributes<HTMLDivElement> {
  delay?: number;
}

export function SkeletonStatCard({ className, delay = 0, ...props }: SkeletonStatCardProps) {
  return (
    <div
      className={cn('stat-card overflow-hidden animate-in', className)}
      style={{ animationDelay: `${delay}ms` }}
      role="status"
      aria-busy="true"
      {...props}
    >
      <span className="sr-only">Loading statistics</span>
      <Skeleton variant="text" lines={3} width="80%" />
    </div>
  );
}

export interface SkeletonChartProps extends HTMLAttributes<HTMLDivElement> {
  height?: number;
  delay?: number;
}

export function SkeletonChart({ className, height = 300, delay = 0, ...props }: SkeletonChartProps) {
  return (
    <div
      className={cn('animate-in', className)}
      style={{ animationDelay: `${delay}ms` }}
      role="status"
      aria-busy="true"
      {...props}
    >
      <span className="sr-only">Loading chart</span>
      <Skeleton variant="chart" height={height} />
    </div>
  );
}

export interface SkeletonCardProps extends HTMLAttributes<HTMLDivElement> {
  hasImage?: boolean;
  hasHeader?: boolean;
  lines?: number;
  delay?: number;
  padding?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
}

export function SkeletonCard({
  className,
  hasImage = false,
  hasHeader = true,
  lines = 4,
  delay = 0,
  padding = 'md',
  ...props
}: SkeletonCardProps) {
  const paddingStyles = {
    none: '',
    sm: 'p-4',
    md: 'p-6',
    lg: 'p-8',
    xl: 'p-10',
  };

  return (
    <div
      className={cn('animate-in', paddingStyles[padding], className)}
      style={{ animationDelay: `${delay}ms` }}
      {...props}
    >
      {hasImage && <Skeleton variant="rectangular" height="160px" width="100%" />}
      {hasHeader && <Skeleton variant="text" lines={2} width="60%" />}
      <Skeleton variant="text" lines={lines} />
    </div>
  );
}

export interface SkeletonTableProps extends HTMLAttributes<HTMLDivElement> {
  rows?: number;
  cols?: number;
  delay?: number;
}

export function SkeletonTable({
  className,
  rows = 5,
  cols = 4,
  delay = 0,
  ...props
}: SkeletonTableProps) {
  return (
    <div className={cn('animate-in', className)} style={{ animationDelay: `${delay}ms` }} {...props}>
      <div className="space-y-3">
        <div className="flex space-x-4">
          {Array.from({ length: cols }).map((_, i) => (
            <Skeleton key={`header-${i}`} variant="rectangular" height="16px" width="80px" className="flex-1" />
          ))}
        </div>
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div key={`row-${rowIndex}`} className="flex space-x-4">
            {Array.from({ length: cols }).map((_, colIndex) => (
              <Skeleton key={`cell-${rowIndex}-${colIndex}`} variant="rectangular" height="14px" width="80px" className="flex-1" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}