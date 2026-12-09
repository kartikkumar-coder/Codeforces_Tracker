import { useEffect, useRef, useState } from 'react';
import { LogOut, UserRound } from 'lucide-react';
import { MagneticButton } from '@/components/MagneticButton';
import { useAccountStore } from '@/stores/accountStore';
import { openAuthDialog } from '@/components/account/authDialogEvents';

const LOGOUT_EVENT = 'cf-tracker:logout';

export function AccountControl() {
  const account = useAccountStore((state) => state.account);
  const status = useAccountStore((state) => state.status);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  if (status === 'loading') return null;

  if (!account) {
    return (
      <MagneticButton
        variant="outline"
        size="sm"
        className="h-11 px-4"
        magnetic={false}
        onClick={() => openAuthDialog()}
        aria-label="Sign in to your account"
      >
        <UserRound className="w-4 h-4 mr-2" aria-hidden="true" />
        Sign in
      </MagneticButton>
    );
  }

  return (
    <div ref={menuRef} className="relative">
      <MagneticButton
        variant="outline"
        size="sm"
        className="h-11 max-w-[220px] px-4"
        magnetic={false}
        onClick={() => setMenuOpen((open) => !open)}
        aria-label={`Account menu for ${account.email}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        <UserRound className="w-4 h-4 mr-2 shrink-0" aria-hidden="true" />
        <span className="truncate text-sm">{account.email}</span>
      </MagneticButton>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-[rgb(var(--card-border))]/60 bg-[rgb(var(--card))]/95 p-2 shadow-xl backdrop-blur-xl"
        >
          <div className="px-3 py-2">
            <p className="text-xs text-[rgb(var(--muted-foreground))]">Signed in as</p>
            <p className="truncate text-sm font-medium text-[rgb(var(--foreground))]">{account.email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[rgb(var(--foreground))] transition-colors hover:bg-[rgb(var(--muted))]"
            onClick={() => {
              setMenuOpen(false);
              window.dispatchEvent(new CustomEvent(LOGOUT_EVENT));
            }}
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
