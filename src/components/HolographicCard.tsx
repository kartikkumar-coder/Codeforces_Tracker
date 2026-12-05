import { forwardRef, useState, useRef, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { useReducedMotion } from '@/hooks/useReducedMotion';

interface HolographicCardProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'elevated' | 'bordered' | 'glow' | 'scanline';
  intensity?: 'subtle' | 'normal' | 'intense';
  interactive?: boolean;
  onClick?: () => void;
  padding?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
  borderRadius?: 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'full';
  style?: React.CSSProperties;
}

const paddingStyles = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8',
  xl: 'p-10',
};

const radiusStyles = {
  none: 'rounded-none',
  sm: 'rounded-lg',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  xl: 'rounded-3xl',
  '2xl': 'rounded-[2rem]',
  '3xl': 'rounded-[3rem]',
  full: 'rounded-full',
};

const variantStyles = {
  default: 'bg-gradient-to-br from-[rgb(var(--card))]/80 to-[rgb(var(--secondary))]/60 backdrop-blur-2xl border border-[rgb(var(--card-border))]/50',
  elevated: 'bg-gradient-to-br from-[rgb(var(--card))]/95 to-[rgb(var(--card))]/85 backdrop-blur-3xl border border-[rgb(var(--primary))]/20 shadow-[0_25px_50px_-12px_rgb(0_0_0/0.4),_0_0_60px_rgb(14_165_233/0.15)]',
  bordered: 'bg-[rgb(var(--card))]/90 backdrop-blur-xl border-2 border-[rgb(var(--primary))]/30',
  glow: 'bg-gradient-to-br from-[rgb(var(--card))]/90 to-[rgb(var(--secondary))]/70 backdrop-blur-2xl border border-[rgb(var(--primary))]/40 shadow-[0_0_40px_rgb(14_165_233/0.3),_0_0_80px_rgb(163_113_247/0.15)]',
  scanline: 'bg-[rgb(var(--card))]/85 backdrop-blur-2xl border border-[rgb(var(--card-border))]/60',
};

const intensityStyles = {
  subtle: { glowOpacity: 0.1, scanlineOpacity: 0.03, noiseOpacity: 0.02 },
  normal: { glowOpacity: 0.2, scanlineOpacity: 0.06, noiseOpacity: 0.04 },
  intense: { glowOpacity: 0.35, scanlineOpacity: 0.1, noiseOpacity: 0.07 },
};

export const HolographicCard = forwardRef<HTMLDivElement, HolographicCardProps>(
  (
    {
      children,
      className,
      variant = 'default',
      intensity = 'normal',
      interactive = true,
      onClick,
      padding = 'md',
      borderRadius = 'xl',
      style,
      ...props
    },
    ref
  ) => {
    const prefersReducedMotion = useReducedMotion();
    const [isHovered, setIsHovered] = useState(false);
    const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
    const cardRef = useRef<HTMLDivElement>(null);
    const shineRef = useRef<number | null>(null);

    const variantClass = variantStyles[variant];
    const intensityConfig = intensityStyles[intensity];
    const paddingClass = paddingStyles[padding];
    const radiusClass = radiusStyles[borderRadius];

    useEffect(() => {
      if (!interactive || prefersReducedMotion) return;
      
      const handleMouseMove = (e: MouseEvent) => {
        const rect = cardRef.current?.getBoundingClientRect();
        if (rect) {
          setMousePos({
            x: ((e.clientX - rect.left) / rect.width) * 100,
            y: ((e.clientY - rect.top) / rect.height) * 100,
          });
        }
      };
      
      const handleMouseLeave = () => {
        setMousePos({ x: 50, y: 50 });
      };
      
      const card = cardRef.current;
      if (card) {
        card.addEventListener('mousemove', handleMouseMove);
        card.addEventListener('mouseleave', handleMouseLeave);
      }
      return () => {
        if (card) {
          card.removeEventListener('mousemove', handleMouseMove);
          card.removeEventListener('mouseleave', handleMouseLeave);
        }
      };
    }, [interactive, prefersReducedMotion]);

    useEffect(() => {
      if (prefersReducedMotion) return;
      if (variant !== 'glow' && variant !== 'scanline') return;
      
      let pos = -100;
      const animate = () => {
        pos += 0.5;
        if (pos > 200) pos = -100;
        shineRef.current = pos;
        requestAnimationFrame(animate);
      };
      const id = requestAnimationFrame(animate);
      return () => cancelAnimationFrame(id);
    }, [variant, prefersReducedMotion]);

    const handleClick = () => {
      if (onClick) {
        const rect = cardRef.current?.getBoundingClientRect();
        if (rect) {
          const ripple = document.createElement('div');
          ripple.style.cssText = `
            position: absolute;
            left: 50%;
            top: 50%;
            width: 0;
            height: 0;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(14,165,233,0.4) 0%, transparent 70%);
            transform: translate(-50%, -50%);
            animation: ripple 0.6s ease-out forwards;
            pointer-events: none;
            z-index: 10;
          `;
          cardRef.current?.appendChild(ripple);
          setTimeout(() => ripple.remove(), 600);
        }
        onClick();
      }
    };

    return (
      <div
        ref={ref}
        className={cn(
          'relative overflow-hidden transition-all duration-500 ease-out',
          variantClass,
          'animate-pop-in',
          'transition-all duration-300',
          paddingClass,
          radiusClass,
          interactive && 'cursor-pointer',
          className
        )}
        onMouseEnter={() => interactive && setIsHovered(true)}
        onMouseLeave={() => interactive && setIsHovered(false)}
        onClick={interactive ? handleClick : undefined}
        style={{
          ...style,
          transform: interactive && !prefersReducedMotion && isHovered 
            ? 'translateY(-6px) scale(1.01) rotateX(2deg) rotateY(-2deg)' 
            : interactive && !prefersReducedMotion
            ? `perspective(1000px) rotateX(${((mousePos.y - 50) / 50) * 5}deg) rotateY(${((50 - mousePos.x) / 50) * 5}deg)`
            : 'none',
          boxShadow: isHovered 
            ? '0 35px 70px -15px rgb(0 0 0 / 0.4), 0 0 80px rgb(14 165 233 / 0.3), inset 0 1px 0 rgba(255,255,255,0.1)'
            : undefined,
        }}
        {...props}
      >
        {(['glow', 'scanline'].includes(variant) || intensity === 'intense') && (
          <div
            className="absolute inset-0 pointer-events-none -z-10"
            style={{
              background: `radial-gradient(ellipse ${mousePos.x}% ${mousePos.y}% at ${mousePos.x}% ${mousePos.y}%, rgba(14,165,233,${intensityConfig.glowOpacity * (isHovered ? 1.5 : 1)}) 0%, transparent 60%)`,
            }}
            aria-hidden="true"
          />
        )}

        {variant === 'scanline' && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: `repeating-linear-gradient(0deg, transparent, transparent 1px, rgba(14,165,233,${intensityConfig.scanlineOpacity * (isHovered ? 2 : 1)}) 1px, rgba(14,165,233,${intensityConfig.scanlineOpacity * (isHovered ? 2 : 1)}) 2px)`,
              backgroundSize: '100% 2px',
              animation: prefersReducedMotion ? 'none' : 'scanline-move 8s linear infinite',
            }}
            aria-hidden="true"
          />
        )}

        {intensity !== 'subtle' && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
              opacity: intensityConfig.noiseOpacity * (isHovered ? 1.5 : 1),
              pointerEvents: 'none' as const,
            }}
            aria-hidden="true"
          />
        )}

        {variant !== 'default' && (
          <>
            <div className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-[rgb(var(--primary))]/60 transition-opacity duration-300 opacity-0 hover:opacity-100" aria-hidden="true" />
            <div className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-[rgb(var(--primary))]/60 transition-opacity duration-300 opacity-0 hover:opacity-100" aria-hidden="true" />
            <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-[rgb(var(--primary))]/60 transition-opacity duration-300 opacity-0 hover:opacity-100" aria-hidden="true" />
            <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-[rgb(var(--primary))]/60 transition-opacity duration-300 opacity-0 hover:opacity-100" aria-hidden="true" />
          </>
        )}

        {(variant === 'glow' || variant === 'scanline') && !prefersReducedMotion && (
          <div
            className="absolute inset-0 pointer-events-none overflow-hidden"
            style={{
              background: `linear-gradient(${shineRef.current || -100}deg, transparent 30%, rgba(255,255,255,0.08) 50%, transparent 70%)`,
              transform: 'skewX(-15deg)',
            }}
            aria-hidden="true"
          />
        )}

        <div className="relative z-10">{children}</div>

        {(variant === 'glow' || variant === 'elevated') && (
          <div
            className="absolute inset-[-1px] rounded-[inherit] pointer-events-none"
            style={{
              background: `conic-gradient(from 0deg, transparent 0%, rgb(14,165,233) 20%, rgb(163,113,247) 40%, rgb(14,165,233) 60%, transparent 80%, transparent 100%)`,
              opacity: isHovered ? 0.6 : 0.3,
              filter: 'blur(8px)',
              animation: prefersReducedMotion ? 'none' : 'border-rotate 8s linear infinite',
            }}
            aria-hidden="true"
          />
        )}
      </div>
    );
  }
);

HolographicCard.displayName = 'HolographicCard';