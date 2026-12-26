import { useEffect } from 'react';
import { useTheme } from '@/shared/hooks/useTheme';
import { motionDuration, type MotionPurpose } from '@/shared/theme/motion';

export function useMotionPolicy() {
  const { effectiveMotion } = useTheme();
  return {
    level: effectiveMotion,
    duration: (purpose: MotionPurpose) => motionDuration(effectiveMotion, purpose),
  };
}

/** Stop decorative CSS animations while the document is in the background. */
export function useMotionVisibility(): void {
  useEffect(() => {
    const root = document.documentElement;
    const update = () => root.setAttribute('data-page-visibility', document.visibilityState);
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      root.removeAttribute('data-page-visibility');
    };
  }, []);
}
