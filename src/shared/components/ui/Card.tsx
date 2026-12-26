import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/shared/lib/utils';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'bordered' | 'elevated' | 'glass' | 'glass-strong' | 'glass-ethereal' | 'glass-premium' | 'glass-neon';
  padding?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
  hover?: boolean;
  borderGlow?: boolean;
  shimmer?: boolean;
  hoverGlow?: boolean;
}

const paddingStyles = {
  none: '',
  sm: 'p-4',
  md: 'p-4 sm:p-6',
  lg: 'p-4 sm:p-8',
  xl: 'p-10',
};

const variantStyles = {
  default: 'bg-[rgb(var(--card))] border border-[rgb(var(--card-border))]',
  bordered: 'bg-[rgb(var(--card))] border border-[rgb(var(--card-border))]/50',
  elevated: 'bg-[rgb(var(--card))] border border-[rgb(var(--card-border))]/50 shadow-xl shadow-[rgb(var(--primary))]/5',
  glass: 'glass bg-[rgb(var(--card))]/80 backdrop-blur-xl border border-[rgb(var(--card-border))]/30',
  'glass-strong': 'glass-strong bg-[rgb(var(--card))]/90 backdrop-blur-2xl border border-[rgb(var(--card-border))]/40',
  'glass-ethereal': 'glass-ethereal bg-[rgb(var(--card))]/70 backdrop-blur-3xl border border-[rgb(var(--primary))]/20',
  'glass-premium': 'glass-premium bg-[rgb(var(--card))]/85 backdrop-blur-3xl border border-[rgb(var(--accent))]/30',
  'glass-neon': 'glass-neon bg-[rgb(var(--card))]/80 backdrop-blur-2xl border border-[rgb(var(--primary))]/40',
};

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      className,
      variant = 'default',
      padding = 'md',
      hover = false,
      borderGlow = false,
      shimmer = false,
      hoverGlow = false,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={cn(
          'surface-card rounded-2xl transition-all duration-300 min-w-0',
          variantStyles[variant],
          paddingStyles[padding],
          hover && 'hover:shadow-[0_0_40px_rgb(var(--primary)/0.15)] hover:border-[rgb(var(--primary))]/30',
          hoverGlow && 'hover:shadow-[0_0_40px_rgb(var(--primary)/0.15)] hover:border-[rgb(var(--primary))]/30',
          borderGlow && 'borderGlow',
          shimmer && 'shimmer',
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = 'Card';

export interface CardHeaderProps extends HTMLAttributes<HTMLDivElement> {}

export const CardHeader = forwardRef<HTMLDivElement, CardHeaderProps>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('mb-4', className)}
      {...props}
    >
      {children}
    </div>
  )
);

CardHeader.displayName = 'CardHeader';

export interface CardTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  subtitle?: string;
}

export const CardTitle = forwardRef<HTMLHeadingElement, CardTitleProps>(
  ({ className, subtitle, children, ...props }, ref) => (
    <div {...props} ref={ref}>
      <h3 className={cn('text-lg font-semibold text-[rgb(var(--foreground))]', className)}>
        {children}
      </h3>
      {subtitle && (
        <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{subtitle}</p>
      )}
    </div>
  )
);

CardTitle.displayName = 'CardTitle';

export interface CardDescriptionProps extends HTMLAttributes<HTMLParagraphElement> {}

export const CardDescription = forwardRef<HTMLParagraphElement, CardDescriptionProps>(
  ({ className, children, ...props }, ref) => (
    <p
      ref={ref}
      className={cn('text-sm text-[rgb(var(--muted-foreground))]', className)}
      {...props}
    >
      {children}
    </p>
  )
);

CardDescription.displayName = 'CardDescription';

export interface CardContentProps extends HTMLAttributes<HTMLDivElement> {}

export const CardContent = forwardRef<HTMLDivElement, CardContentProps>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn('', className)} {...props}>
      {children}
    </div>
  )
);

CardContent.displayName = 'CardContent';

export interface CardFooterProps extends HTMLAttributes<HTMLDivElement> {}

export const CardFooter = forwardRef<HTMLDivElement, CardFooterProps>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('mt-4 pt-4 border-t border-[rgb(var(--card-border))]/50 flex items-center gap-2', className)}
      {...props}
    >
      {children}
    </div>
  )
);

CardFooter.displayName = 'CardFooter';
