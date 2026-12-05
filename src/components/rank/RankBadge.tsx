import { cn } from '@/lib/utils';
import { getRankInfo } from '@/types';
import { useState, useEffect, useRef } from 'react';
import { rankGlowVar, rankGradientVar, rankInkVar } from './rankTokens';

interface RankBadgeProps {
  rating: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showIcon?: boolean;
  showText?: boolean;
  className?: string;
  animated?: boolean;
}

const starIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
  </svg>
);

const tierIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
    <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
  </svg>
);

const rankIcons: Record<string, React.ReactNode> = {
  'Legendary Grandmaster': starIcon,
  'International Grandmaster': starIcon,
  'Grandmaster': starIcon,
  'International Master': starIcon,
  'Master': starIcon,
  'Candidate Master': starIcon,
  'Expert': tierIcon,
  'Specialist': tierIcon,
  'Pupil': tierIcon,
  'Newbie': tierIcon,
};

const sizes = {
  sm: { padding: 'px-2 py-0.5', text: 'text-xs', gap: 'gap-1', icon: 'w-3 h-3', fontSize: '0.7rem' },
  md: { padding: 'px-3 py-1', text: 'text-sm', gap: 'gap-1.5', icon: 'w-4 h-4', fontSize: '0.875rem' },
  lg: { padding: 'px-4 py-1.5', text: 'text-base', gap: 'gap-2', icon: 'w-5 h-5', fontSize: '1rem' },
  xl: { padding: 'px-6 py-2.5', text: 'text-xl', gap: 'gap-3', icon: 'w-7 h-7', fontSize: '1.25rem' },
};

export function RankBadge({
  rating,
  size = 'md',
  showIcon = true,
  showText = true,
  className,
  animated = true
}: RankBadgeProps) {
  const rank = getRankInfo(rating);
  const gradient = rankGradientVar(rank.name);
  const glowColor = rankGlowVar(rank.name);
  const currentSize = sizes[size];

  const [shinePosition, setShinePosition] = useState(-150);
  const animationRef = useRef<number>(0);

  useEffect(() => {
    if (!animated) return;

    const animate = () => {
      setShinePosition(prev => {
        const next = prev + 2;
        if (next > 150) return -150;
        return next;
      });
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [animated]);

  return (
    <span
      className={cn(
        'inline-flex items-center font-bold tracking-wider rounded-full relative overflow-hidden',
        'shadow-xl',
        'animate-pop-in',
        'transition-[background-color,box-shadow] duration-300',
        currentSize.padding,
        currentSize.gap,
        className
      )}
      style={{
        background: gradient,
        backgroundSize: '300% 300%',
        backgroundPosition: animated ? '50% 50%' : '0% 50%',
        boxShadow: `0 6px 20px ${glowColor}40, 0 0 30px ${glowColor}30, inset 0 1px 0 rgba(255,255,255,0.3)`,
        fontSize: currentSize.fontSize,
      } as React.CSSProperties}
    >
      <span className="relative z-10" style={{ color: `rgb(${rankInkVar()})` }}>
        {showIcon && <span className={cn('flex-shrink-0', currentSize.icon)}>{rankIcons[rank.name]}</span>}
        {showText && <span className="whitespace-nowrap">{rank.abbreviation}</span>}
      </span>
      {animated && (
        <span
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `linear-gradient(${shinePosition}deg, transparent 40%, rgba(255,255,255,0.5) 50%, transparent 60%)`,
            transform: 'skewX(-20deg)',
          }}
          aria-hidden="true"
        />
      )}
    </span>
  );
}
