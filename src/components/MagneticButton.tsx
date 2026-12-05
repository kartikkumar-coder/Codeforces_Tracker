import { forwardRef, useState, useRef, useEffect, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { useReducedMotion } from '@/hooks/useReducedMotion';

interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline' | 'destructive' | 'brand' | 'holographic' | 'neon' | 'premium' | 'glass';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  magnetic?: boolean;
  magneticStrength?: number;
  ripple?: boolean;
  glow?: boolean;
  shimmer?: boolean;
}

const sizeStyles = {
  sm: { padding: '0.5rem 1rem', fontSize: '0.875rem', gap: '0.375rem', iconSize: '1rem', height: '2.5rem' },
  md: { padding: '0.75rem 1.5rem', fontSize: '1rem', gap: '0.5rem', iconSize: '1.25rem', height: '3rem' },
  lg: { padding: '1rem 2rem', fontSize: '1.125rem', gap: '0.625rem', iconSize: '1.5rem', height: '3.5rem' },
  xl: { padding: '1.25rem 2.5rem', fontSize: '1.25rem', gap: '0.75rem', iconSize: '1.75rem', height: '4rem' },
};

export const MagneticButton = forwardRef<HTMLButtonElement, MagneticButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      loading,
      leftIcon,
      rightIcon,
      disabled,
      children,
      onClick,
      magnetic = true,
      magneticStrength = 0.3,
      ripple = true,
      glow = false,
      shimmer = false,
      ...props
    },
    ref
  ) => {
    const prefersReducedMotion = useReducedMotion();
    const [ripples, setRipples] = useState<Array<{ x: number; y: number; id: number; scale: number }>>([]);
    const [mousePos, setMousePos] = useState({ x: 0, y: 0, inside: false });
    const rippleId = useRef(0);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const timeoutsRef = useRef<Set<number>>(new Set());
        const animationRef = useRef<number | null>(null);
        const glowPhase = useRef(0);

    const currentSize = sizeStyles[size];

    useEffect(() => {
      const timeouts = timeoutsRef.current;
      return () => {
        timeouts.forEach(id => clearTimeout(id));
      };
    }, []);

    useEffect(() => {
      if (!glow) return;
      let phase = 0;
      const animate = () => {
        phase += 0.02;
        glowPhase.current = phase;
        animationRef.current = requestAnimationFrame(animate);
      };
      animationRef.current = requestAnimationFrame(animate);
      return () => {
        if (animationRef.current) cancelAnimationFrame(animationRef.current);
      };
    }, [glow]);

    const setRef = useCallback((el: HTMLButtonElement | null) => {
      buttonRef.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) ref.current = el;
    }, [ref]);

    const handleMouseMove = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
      if (!magnetic || disabled || loading) return;
      const rect = buttonRef.current?.getBoundingClientRect();
      if (rect) {
        setMousePos({
          x: e.clientX - rect.left - rect.width / 2,
          y: e.clientY - rect.top - rect.height / 2,
          inside: true,
        });
      }
    }, [magnetic, disabled, loading]);

    const handleMouseLeave = useCallback(() => {
      if (!magnetic) return;
      setMousePos({ x: 0, y: 0, inside: false });
    }, [magnetic]);

    const handleClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled || loading) return;
      
      if (ripple) {
        const rect = buttonRef.current?.getBoundingClientRect();
        if (rect) {
          const newRipple = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            id: rippleId.current++,
            scale: 0,
          };
          setRipples(prev => [...prev, newRipple]);
          
          const timeoutId = window.setTimeout(() => {
            setRipples(prev => prev.filter(r => r.id !== newRipple.id));
            timeoutsRef.current.delete(timeoutId);
          }, 600);
          timeoutsRef.current.add(timeoutId);
        }
      }
      
      onClick?.(e);
    }, [disabled, loading, ripple, onClick]);

    // Magnetic physics animation
    useEffect(() => {
      if (!magnetic) return;
      
      const animate = () => {
        const btn = buttonRef.current;
        if (btn && btn.style.transform !== undefined) {
          const targetX = mousePos.inside ? mousePos.x * magneticStrength : 0;
          const targetY = mousePos.inside ? mousePos.y * magneticStrength : 0;
          
          // Spring physics
          const currentTransform = btn.style.transform;
          const match = currentTransform.match(/translate3d\(([^,]+),\s*([^,]+)/);
          const currentX = match ? parseFloat(match[1]) : 0;
          const currentY = match ? parseFloat(match[2]) : 0;
          
          const velocity = 0.15;
          const newX = currentX + (targetX - currentX) * velocity;
          const newY = currentY + (targetY - currentY) * velocity;
          
          if (Math.abs(newX) > 0.1 || Math.abs(newY) > 0.1 || mousePos.inside) {
            btn.style.transform = `translate3d(${newX}px, ${newY}px, 0) scale(${mousePos.inside ? 1.02 : 1})`;
          } else {
            btn.style.transform = 'translate3d(0, 0, 0) scale(1)';
          }
        }
        animationRef.current = requestAnimationFrame(animate);
      };
      
      animationRef.current = requestAnimationFrame(animate);
      return () => {
        if (animationRef.current) cancelAnimationFrame(animationRef.current);
      };
    }, [magnetic, mousePos.inside, mousePos.x, mousePos.y, magneticStrength]);

    const baseStyles = 'inline-flex items-center justify-center font-semibold rounded-2xl transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed relative overflow-hidden';
    
    const focusRingColors = {
      primary: 'focus-visible:ring-[rgb(var(--primary))]',
      secondary: 'focus-visible:ring-[rgb(var(--primary))]',
      ghost: 'focus-visible:ring-[rgb(var(--primary))]',
      outline: 'focus-visible:ring-[rgb(var(--primary))]',
      destructive: 'focus-visible:ring-[rgb(var(--destructive))]',
      brand: 'focus-visible:ring-[rgb(var(--primary))]',
      holographic: 'focus-visible:ring-[rgb(var(--primary))]',
      neon: 'focus-visible:ring-[rgb(var(--accent))]',
      premium: 'focus-visible:ring-[rgb(var(--primary))]',
      glass: 'focus-visible:ring-[rgb(var(--primary))]',
    };

    const variants = {
      primary: 'bg-gradient-to-r from-[rgb(var(--primary-action))] via-[rgb(var(--primary-action))] to-[rgb(var(--primary-action))]/80 text-white shadow-lg shadow-[rgb(var(--primary))]/30 hover:shadow-[rgb(var(--primary))]/50 hover:from-[rgb(var(--primary-action))]/90 hover:to-[rgb(var(--primary-action))]/70 disabled:opacity-100 disabled:bg-[rgb(var(--muted))] disabled:from-[rgb(var(--muted))] disabled:via-[rgb(var(--muted))] disabled:to-[rgb(var(--muted))] disabled:text-[rgb(var(--foreground))] disabled:shadow-none',
      secondary: 'bg-[rgb(var(--secondary))] text-[rgb(var(--foreground))] border border-[rgb(var(--card-border))] hover:bg-[rgb(var(--muted))] hover:border-[rgb(var(--primary))]/40',
      ghost: 'text-[rgb(var(--muted-foreground))] hover:bg-[rgb(var(--muted))] hover:text-[rgb(var(--foreground))]',
      outline: 'border-2 border-[rgb(var(--outline-border))] text-[rgb(var(--foreground))] hover:border-[rgb(var(--primary))]/60 hover:bg-[rgb(var(--primary))]/5 hover:shadow-[rgb(var(--primary))]/10',
      destructive: 'bg-gradient-to-r from-[rgb(var(--destructive-action))] via-[rgb(var(--destructive-action))] to-[rgb(var(--destructive-action))]/80 text-white shadow-lg shadow-[rgb(var(--destructive))]/30 hover:shadow-[rgb(var(--destructive))]/50 disabled:opacity-100 disabled:bg-[rgb(var(--muted))] disabled:from-[rgb(var(--muted))] disabled:via-[rgb(var(--muted))] disabled:to-[rgb(var(--muted))] disabled:text-[rgb(var(--foreground))] disabled:shadow-none',
      brand: 'bg-gradient-to-br from-[rgb(var(--primary))] via-[rgb(var(--primary))] to-[rgb(var(--accent))] text-white shadow-xl shadow-[rgb(var(--primary))]/40 hover:shadow-[rgb(var(--primary))]/60 hover:from-[rgb(var(--primary))]/90 hover:to-[rgb(var(--accent))]/90 disabled:opacity-100 disabled:bg-[rgb(var(--muted))] disabled:from-[rgb(var(--muted))] disabled:via-[rgb(var(--muted))] disabled:to-[rgb(var(--muted))] disabled:text-[rgb(var(--foreground))] disabled:shadow-none',
      holographic: 'bg-gradient-to-br from-[rgb(var(--card))]/90 via-[rgb(var(--primary))]/10 to-[rgb(var(--accent))]/10 text-[rgb(var(--foreground))] border border-[rgb(var(--primary))]/30 shadow-[0_0_30px_rgb(14_165_233/0.2)] hover:shadow-[0_0_50px_rgb(14_165_233/0.4),_0_0_100px_rgb(163_113_247/0.2)]',
      neon: 'bg-transparent text-[rgb(var(--accent))] border-2 border-[rgb(var(--accent))] shadow-[0_0_20px_rgb(163_113_247/0.5),_inset_0_0_20px_rgb(163_113_247/0.1)] hover:shadow-[0_0_40px_rgb(163_113_247/0.8),_inset_0_0_40px_rgb(163_113_247/0.2)] hover:border-[rgb(var(--accent))]',
      premium: 'bg-gradient-to-br from-[rgb(var(--primary))] via-[rgb(var(--primary))] to-[rgb(var(--accent))] text-white shadow-[var(--shadow-glow-brand)] hover:shadow-[var(--shadow-glow-brand-lg)] disabled:opacity-100 disabled:bg-[rgb(var(--muted))] disabled:from-[rgb(var(--muted))] disabled:via-[rgb(var(--muted))] disabled:to-[rgb(var(--muted))] disabled:text-[rgb(var(--foreground))] disabled:shadow-none',
      glass: 'glass-premium text-[rgb(var(--foreground))] border border-[rgb(var(--primary))]/30 hover:bg-[rgb(var(--primary))]/10 hover:border-[rgb(var(--primary))]/50 hover:shadow-[var(--shadow-glow-primary)]',
    };

    const glowStyle = glow && !loading ? {
      boxShadow: `
        0 0 ${20 + Math.sin(glowPhase.current) * 10}px rgb(14 165 233 / ${0.3 + Math.sin(glowPhase.current * 2) * 0.1}),
        0 0 ${40 + Math.sin(glowPhase.current) * 15}px rgb(163 113 247 / ${0.15 + Math.sin(glowPhase.current * 1.5) * 0.05}),
        ${variants[variant].includes('shadow') ? '' : '0 4px 20px rgb(0 0 0 / 0.2)'}
      `,
    } : {};

    return (
      <button
        ref={setRef}
        className={cn(baseStyles, variants[variant], focusRingColors[variant], className)}
        style={{
          padding: currentSize.padding,
          fontSize: currentSize.fontSize,
          gap: currentSize.gap,
          height: currentSize.height,
          position: 'relative',
          isolation: 'isolate',
          ...glowStyle,
        } as React.CSSProperties}
        disabled={disabled || loading}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onMouseEnter={() => setMousePos(p => ({ ...p, inside: true }))}
        aria-busy={loading}
        aria-disabled={disabled || loading}
        {...props}
      >
        {/* Magnetic field visualization */}
        {magnetic && !prefersReducedMotion && mousePos.inside && (
          <div
            className="absolute inset-0 pointer-events-none -z-10 opacity-0 transition-opacity duration-300"
            style={{
              opacity: 0.15,
              background: `radial-gradient(ellipse at ${50 + (mousePos.x / (buttonRef.current?.offsetWidth || 1) * 100)}% ${50 + (mousePos.y / (buttonRef.current?.offsetHeight || 1) * 100)}%, rgba(14,165,233,0.4) 0%, transparent 70%)`,
            }}
            aria-hidden="true"
          />
        )}

        {/* Ripple effect */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          {ripples.map(ripple => (
            <div
              key={ripple.id}
              className="absolute rounded-full bg-white/30 pointer-events-none"
              style={{
                left: ripple.x,
                top: ripple.y,
                transform: `translate(-50%, -50%) scale(${ripple.scale})`,
                width: '20px',
                height: '20px',
                animation: 'ripple 0.6s ease-out forwards',
              }}
            />
          ))}
        </div>

        {/* Shimmer effect */}
        {shimmer && !loading && (
          <div
            className="absolute inset-0 pointer-events-none -z-10"
            style={{
              background: `linear-gradient(120deg, transparent 40%, rgba(255,255,255,0.15) 50%, transparent 60%)`,
              animation: 'shimmer-skewed 2s ease-in-out infinite',
              transform: 'skewX(-15deg)',
            }}
            aria-hidden="true"
          />
        )}

        {/* Neon glow border */}
        {variant === 'neon' && (
          <div
            className="absolute inset-[-2px] rounded-[inherit] pointer-events-none -z-10 animate-pulse"
            style={{
              border: '2px solid rgb(163,113,247)',
              filter: 'blur(8px)',
              opacity: 0.6,
            }}
            aria-hidden="true"
          />
        )}

        {loading ? (
          <>
            <span className="inline-flex items-center justify-center w-full h-full" aria-hidden="true">
              <span className="bg-gradient-to-r from-[rgb(var(--muted))] via-[rgb(var(--muted))] to-[rgb(var(--muted))] shimmer rounded-xl" 
                    style={{ width: currentSize.iconSize, height: currentSize.iconSize }} />
            </span>
            <span className="sr-only">Loading</span>
          </>
        ) : (
          <>
            {leftIcon && <span className="flex-shrink-0 relative z-10" style={{ width: currentSize.iconSize, height: currentSize.iconSize }}>{leftIcon}</span>}
            <span className="relative z-10">{children}</span>
            {rightIcon && <span className="flex-shrink-0 relative z-10" style={{ width: currentSize.iconSize, height: currentSize.iconSize }}>{rightIcon}</span>}
          </>
        )}
      </button>
    );
  }
);

MagneticButton.displayName = 'MagneticButton';