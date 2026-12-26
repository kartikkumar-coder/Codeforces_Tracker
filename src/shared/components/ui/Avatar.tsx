import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import { getInitials } from '@/shared/lib/utils';

export interface AvatarProps extends HTMLAttributes<HTMLDivElement> {
  src?: string | null;
  alt?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  shape?: 'circle' | 'square' | 'rounded';
  status?: 'online' | 'offline' | 'busy' | 'away';
  statusPosition?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  fallback?: ReactNode;
}

const sizeStyles = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
  '2xl': 'w-24 h-24 text-xl',
};

const shapeStyles = {
  circle: 'rounded-full',
  square: 'rounded-none',
  rounded: 'rounded-xl',
};

const statusStyles = {
  online: 'bg-[rgb(var(--success))]',
  offline: 'bg-[rgb(var(--muted-foreground))]',
  busy: 'bg-[rgb(var(--destructive))]',
  away: 'bg-[rgb(var(--warning))]',
};

const statusPositionStyles = {
  'bottom-right': 'bottom-0 right-0',
  'bottom-left': 'bottom-0 left-0',
  'top-right': 'top-0 right-0',
  'top-left': 'top-0 left-0',
};

const statusSize = {
  xs: 'w-1.5 h-1.5',
  sm: 'w-2 h-2',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
  xl: 'w-4 h-4',
  '2xl': 'w-5 h-5',
};

export const Avatar = forwardRef<HTMLDivElement, AvatarProps>(
  (
    {
      className,
      src,
      alt,
      name,
      size = 'md',
      shape = 'circle',
      status,
      statusPosition = 'bottom-right',
      fallback,
      ...props
    },
    ref
  ) => {
    const hasImage = src && src !== '';
    const initials = name ? getInitials(name) : '?';

    return (
      <div
        ref={ref}
        className={cn(
          'relative inline-flex items-center justify-center overflow-hidden bg-[rgb(var(--muted))] font-medium text-[rgb(var(--muted-foreground))]',
          'bg-gradient-to-br from-[rgb(var(--primary))]/20 to-[rgb(var(--accent))]/20',
          sizeStyles[size],
          shapeStyles[shape],
          className
        )}
        {...props}
      >
        {hasImage ? (
          <img
            src={src}
            alt={alt || name || 'Avatar'}
            className="w-full h-full object-cover"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <span aria-hidden="true">{fallback || initials}</span>
        )}

        {status && (
          <span
            className={cn(
              'absolute rounded-full border-2 border-[rgb(var(--background))]',
              statusStyles[status],
              statusSize[size],
              statusPositionStyles[statusPosition]
            )}
            aria-label={`Status: ${status}`}
          />
        )}
      </div>
    );
  }
);

Avatar.displayName = 'Avatar';

// Avatar group component
export interface AvatarGroupProps extends HTMLAttributes<HTMLDivElement> {
  avatars: Array<{ src?: string; name?: string; alt?: string }>;
  max?: number;
  size?: AvatarProps['size'];
  overlap?: number;
}

export const AvatarGroup = ({
  className,
  avatars,
  max = 5,
  size = 'md',
  overlap = -8,
  ...props
}: AvatarGroupProps) => {
  const visibleAvatars = avatars.slice(0, max);
  const remainingCount = avatars.length - max;

  return (
    <div className={cn('flex items-center', className)} {...props}>
      {visibleAvatars.map((avatar, index) => (
        <Avatar
          key={index}
          src={avatar.src}
          name={avatar.name}
          alt={avatar.alt}
          size={size}
          className={cn(index > 0 && `-ml-${Math.abs(overlap) / 4}`, 'ring-2 ring-[rgb(var(--background))]')}
          style={{ zIndex: visibleAvatars.length - index }}
        />
      ))}
      {remainingCount > 0 && (
        <Avatar
          name={remainingCount.toString()}
          size={size}
          className={cn(`-ml-${Math.abs(overlap) / 4}`, 'ring-2 ring-[rgb(var(--background))] bg-[rgb(var(--secondary))]')}
          style={{ zIndex: 0 }}
        />
      )}
    </div>
  );
};