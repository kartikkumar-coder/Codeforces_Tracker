import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      label,
      error,
      hint,
      leftIcon,
      rightIcon,
      fullWidth = true,
      id,
      type = 'text',
      disabled,
      required,
      'aria-describedby': _ariaDescribedBy,
      ...props
    },
    ref
  ) => {
    const inputId = id || generateId();
    const errorId = error ? `${inputId}-error` : undefined;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

    return (
      <div className={cn('w-full', fullWidth && 'w-full')}>
        {label && (
          <label
            htmlFor={inputId}
            className="block text-sm font-medium text-[rgb(var(--foreground))] mb-1.5"
          >
            {label}
            {required && <span className="text-[rgb(var(--destructive))] ml-1" aria-hidden="true">*</span>}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted-foreground))] pointer-events-none">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            type={type}
            disabled={disabled}
            required={required}
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={describedBy}
            className={cn(
              'w-full px-4 py-3 bg-[rgb(var(--background))]/80 backdrop-blur-xl',
              'border border-[rgb(var(--card-border))]/50',
              'rounded-xl text-[rgb(var(--foreground))] placeholder-[rgb(var(--muted-foreground))]',
              'focus:border-[rgb(var(--primary))]/50 focus:ring-2 focus:ring-[rgb(var(--primary))]/20 focus:ring-offset-0',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              'transition-[border-color,box-shadow,background-color] duration-300',
              leftIcon && 'pl-11',
              rightIcon && 'pr-11',
              error && 'border-[rgb(var(--destructive))]/50 focus:border-[rgb(var(--destructive))] focus:ring-[rgb(var(--destructive))]/20',
              className
            )}
            {...props}
          />
          {rightIcon && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted-foreground))] pointer-events-none">
              {rightIcon}
            </div>
          )}
        </div>
        {error && (
          <p id={errorId} className="mt-1.5 text-sm text-[rgb(var(--destructive))]" role="alert">
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={hintId} className="mt-1.5 text-sm text-[rgb(var(--muted-foreground))]">
            {hint}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

function generateId(): string {
  return Math.random().toString(36).substring(2, 15);
}