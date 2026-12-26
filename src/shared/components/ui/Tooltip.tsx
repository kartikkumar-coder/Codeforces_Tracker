import { useState, useRef, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/shared/lib/utils';

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  offset?: number;
  className?: string;
}

export function Tooltip({
  content,
  children,
  position = 'bottom',
  delay = 200,
  offset = 8,
  className,
}: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [triggerRect, setTriggerRect] = useState<DOMRect | null>(null);
  const [tooltipRect, setTooltipRect] = useState<DOMRect | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showTooltip = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      setTriggerRect(rect);
    }
    timeoutRef.current = setTimeout(() => {
      setIsVisible(true);
    }, delay);
  };

  const hideTooltip = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setIsVisible(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      hideTooltip();
    }
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    const rect = tooltipRef.current?.getBoundingClientRect();
    if (rect) {
      setTooltipRect(rect);
    }
  }, [isVisible]);

  const triggerProps = {
    onMouseEnter: showTooltip,
    onMouseLeave: hideTooltip,
    onFocus: showTooltip,
    onBlur: hideTooltip,
    onKeyDown: handleKeyDown,
  };

  if (!isVisible || !triggerRect) {
    return <div ref={triggerRef} {...triggerProps}>{children}</div>;
  }

  const tooltipWidth = tooltipRect?.width || 200;
  const tooltipHeight = tooltipRect?.height || 40;

  let top = 0;
  let left = 0;

  switch (position) {
    case 'top':
      top = triggerRect.top - tooltipHeight - offset;
      left = triggerRect.left + triggerRect.width / 2 - tooltipWidth / 2;
      break;
    case 'bottom':
      top = triggerRect.bottom + offset;
      left = triggerRect.left + triggerRect.width / 2 - tooltipWidth / 2;
      break;
    case 'left':
      top = triggerRect.top + triggerRect.height / 2 - tooltipHeight / 2;
      left = triggerRect.left - tooltipWidth - offset;
      break;
    case 'right':
      top = triggerRect.top + triggerRect.height / 2 - tooltipHeight / 2;
      left = triggerRect.right + offset;
      break;
  }

  const viewportPadding = 8;
  if (left < viewportPadding) left = viewportPadding;
  if (left + tooltipWidth > window.innerWidth - viewportPadding) {
    left = window.innerWidth - tooltipWidth - viewportPadding;
  }
  if (top < viewportPadding) top = viewportPadding;

  const tooltipStyles: React.CSSProperties = {
    position: 'fixed',
    top,
    left,
    zIndex: 9999,
    pointerEvents: 'none',
  };

  return (
    <>
      <div ref={triggerRef} {...triggerProps}>{children}</div>
      {createPortal(
        <div
          ref={tooltipRef}
          style={tooltipStyles}
          className={cn(
            'glass-strong px-3 py-2 rounded-lg text-sm font-medium text-[rgb(var(--foreground))]',
            'whitespace-nowrap shadow-xl border border-[rgb(var(--card-border))]',
            'animate-in fade-in-0 zoom-in-95 duration-200',
            className
          )}
          role="tooltip"
        >
          {content}
          <div
            className={cn(
              'absolute w-0 h-0 border-4 border-transparent',
              'border-solid'
            )}
            style={{
              borderWidth: '6px',
              borderTopColor: position === 'top' ? 'rgb(var(--foreground))' : 'transparent',
              borderBottomColor: position === 'bottom' ? 'rgb(var(--foreground))' : 'transparent',
              borderLeftColor: position === 'left' ? 'rgb(var(--foreground))' : 'transparent',
              borderRightColor: position === 'right' ? 'rgb(var(--foreground))' : 'transparent',
              top: position === 'top' ? '100%' : 'auto',
              bottom: position === 'bottom' ? '100%' : 'auto',
              left: position === 'left' ? '100%' : 'auto',
              right: position === 'right' ? '100%' : 'auto',
              transform: position === 'top' || position === 'bottom' ? 'translateX(-50%)' : position === 'left' ? 'translateY(-50%)' : 'translateY(-50%)',
            }}
          />
        </div>,
        document.body
      )}
    </>
  );
}