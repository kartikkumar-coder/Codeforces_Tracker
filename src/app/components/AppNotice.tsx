import { MagneticButton } from '@/shared/components/MagneticButton';

export type AppNoticeTone = 'error' | 'warning' | 'info';

export interface AppNoticeProps {
  tone: AppNoticeTone;
  message: string;
  onRetry?: () => void;
}

const TONE_STYLES: Record<AppNoticeTone, { surface: string; icon: string; text: string }> = {
  error: {
    surface: 'bg-[rgb(var(--destructive))]/10 border-[rgb(var(--destructive))]/30',
    icon: 'bg-[rgb(var(--destructive))]/20',
    text: 'text-[rgb(var(--destructive))]',
  },
  warning: {
    surface: 'bg-[rgb(var(--warning))]/10 border-[rgb(var(--warning))]/30',
    icon: 'bg-[rgb(var(--warning))]/20',
    text: 'text-[rgb(var(--warning))]',
  },
  info: {
    surface: 'bg-[rgb(var(--info))]/10 border-[rgb(var(--info))]/30',
    icon: 'bg-[rgb(var(--info))]/20',
    text: 'text-[rgb(var(--info))]',
  },
};

export function AppNotice({ tone, message, onRetry }: AppNoticeProps) {
  const styles = TONE_STYLES[tone];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mb-6">
      <div className={`mb-6 p-4 rounded-2xl ${styles.surface} flex items-center gap-3 animate-in slide-up`}>
        <div className={`w-8 h-8 rounded-lg ${styles.icon} flex items-center justify-center`}>
          <svg className={`w-5 h-5 ${styles.text}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <p className={`${styles.text} flex-1`}>{message}</p>
        {onRetry && (
          <MagneticButton variant="ghost" size="sm" onClick={onRetry} magnetic={false}>
            Retry
          </MagneticButton>
        )}
      </div>
    </div>
  );
}
