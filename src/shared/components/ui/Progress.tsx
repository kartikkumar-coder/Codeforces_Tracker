import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/shared/lib/utils';
import { useChartIds } from '@/shared/components/charts/useChartIds';

export interface ProgressProps extends HTMLAttributes<HTMLDivElement> {
  value: number;
  max?: number;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'gradient';
  showLabel?: boolean;
  label?: string;
  ariaLabel?: string;
  animated?: boolean;
  stripes?: boolean;
}

const sizeStyles = {
  sm: 'h-1.5',
  md: 'h-2.5',
  lg: 'h-4',
};

const variantStyles = {
  default: 'bg-[rgb(var(--primary))]',
  primary: 'bg-[rgb(var(--primary))]',
  success: 'bg-[rgb(var(--success))]',
  warning: 'bg-[rgb(var(--warning))]',
  danger: 'bg-[rgb(var(--destructive))]',
  gradient: 'bg-gradient-to-r from-[rgb(var(--primary))] via-[rgb(var(--accent))] to-[rgb(var(--success))]',
};

function safePercentage(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(Math.max((value / max) * 100, 0), 100);
}

export const Progress = forwardRef<HTMLDivElement, ProgressProps>(
  (
    {
      className,
      value,
      max = 100,
      size = 'md',
      variant = 'default',
      showLabel = false,
      label,
      ariaLabel,
      animated = false,
      stripes = false,
      ...props
    },
    ref
  ) => {
    const percentage = safePercentage(value, max);
    const clampedValue = max > 0 ? Math.min(Math.max(value, 0), max) : 0;

    return (
      <div ref={ref} className={cn('w-full', className)} {...props}>
        {(showLabel || label) && (
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-sm font-medium text-[rgb(var(--foreground))]">
              {label || `${Math.round(percentage)}%`}
            </span>
            {showLabel && (
              <span className="text-sm font-mono tabular-nums text-[rgb(var(--muted-foreground))]">
                {value.toLocaleString()} / {max.toLocaleString()}
              </span>
            )}
          </div>
        )}
        <div
          className={cn(
            'relative overflow-hidden rounded-full bg-[rgb(var(--secondary))]',
            sizeStyles[size]
          )}
          role="progressbar"
          aria-valuenow={clampedValue}
          aria-valuemin={0}
          aria-valuemax={max > 0 ? max : 1}
          aria-label={ariaLabel ?? label ?? `Progress: ${Math.round(percentage)}%`}
        >
          <div
            className={cn(
              'h-full rounded-full transition-all duration-500 ease-out',
              variantStyles[variant],
              animated && 'animate-pulse',
              stripes && 'progress-stripes'
            )}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>
    );
  }
);

Progress.displayName = 'Progress';

export interface CircularProgressProps extends HTMLAttributes<HTMLDivElement> {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'gradient';
  showLabel?: boolean;
  label?: string;
  children?: React.ReactNode;
}

export const CircularProgress = forwardRef<HTMLDivElement, CircularProgressProps>(
  (
    {
      className,
      value,
      max = 100,
      size = 64,
      strokeWidth = 4,
      variant = 'default',
      showLabel = true,
      label,
      children,
      ...props
    },
    ref
  ) => {
    const percentage = safePercentage(value, max);
    const clampedValue = max > 0 ? Math.min(Math.max(value, 0), max) : 0;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (percentage / 100) * circumference;
    const gradientId = useChartIds('progress-gradient');

    const variantColors = {
      default: 'rgb(var(--primary))',
      primary: 'rgb(var(--primary))',
      success: 'rgb(var(--success))',
      warning: 'rgb(var(--warning))',
      danger: 'rgb(var(--destructive))',
      gradient: `url(#${gradientId})`,
    };

    return (
      <div
        ref={ref}
        className={cn('relative inline-flex items-center justify-center', className)}
        style={{ width: size, height: size }}
        {...props}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="progressbar"
          aria-valuenow={clampedValue}
          aria-valuemin={0}
          aria-valuemax={max > 0 ? max : 1}
          aria-label={label || `Progress: ${Math.round(percentage)}%`}
        >
          {variant === 'gradient' && (
            <defs>
              <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgb(var(--primary))" />
                <stop offset="50%" stopColor="rgb(var(--accent))" />
                <stop offset="100%" stopColor="rgb(var(--success))" />
              </linearGradient>
            </defs>
          )}
          <circle
            className="text-[rgb(var(--secondary))]"
            strokeWidth={strokeWidth}
            stroke="currentColor"
            fill="transparent"
            r={radius}
            cx={size / 2}
            cy={size / 2}
          />
          <circle
            className="transition-all duration-500 ease-out"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            stroke={variantColors[variant]}
            fill="transparent"
            r={radius}
            cx={size / 2}
            cy={size / 2}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ filter: variant === 'gradient' ? 'drop-shadow(0 0 4px rgb(var(--primary)/0.5))' : 'none' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          {children || (showLabel && (
            <span className="font-mono font-bold tabular-nums text-[rgb(var(--foreground))]" style={{ fontSize: size * 0.18 }}>
              {label || `${Math.round(percentage)}%`}
            </span>
          ))}
        </div>
      </div>
    );
  }
);

CircularProgress.displayName = 'CircularProgress';
