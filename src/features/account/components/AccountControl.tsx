import { useEffect, useRef, useState } from 'react';
import { Bell, LogOut, UserRound } from 'lucide-react';
import { MagneticButton } from '@/shared/components/MagneticButton';
import { useAccountStore } from '@/shared/state/accountStore';
import { openAuthDialog } from '@/shared/events/authDialogEvents';

const LOGOUT_EVENT = 'cf-tracker:logout';

export function AccountControl() {
  const account = useAccountStore((state) => state.account);
  const status = useAccountStore((state) => state.status);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuItemsRef = useRef<HTMLDivElement>(null);
  const openAtEnd = useRef(false);

  useEffect(() => {
    if (!menuOpen) return;
    const menuItems = menuItemsRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    (openAtEnd.current ? menuItems?.[menuItems.length - 1] : menuItems?.[0])?.focus();
    openAtEnd.current = false;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
        return;
      }
      const items = Array.from(menuItemsRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
      if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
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
        className="h-11! w-11 shrink-0 gap-0! p-0! sm:w-auto sm:px-4!"
        magnetic={false}
        onClick={() => openAuthDialog()}
        aria-label="Sign in to your account"
      >
        <span className="flex items-center gap-2">
          <UserRound className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden whitespace-nowrap sm:inline">Sign in</span>
        </span>
      </MagneticButton>
    );
  }

  return (
    <div ref={menuRef} className="relative shrink-0" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenuOpen(false);
    }}>
      <MagneticButton
        variant="outline"
        size="sm"
        className="h-11! w-11 max-w-[180px] gap-0! p-0! sm:w-auto sm:px-4!"
        magnetic={false}
        ref={triggerRef}
        onClick={() => setMenuOpen((open) => !open)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openAtEnd.current = event.key === 'ArrowUp';
            setMenuOpen(true);
          }
        }}
        aria-label={`Account menu for ${account.email}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        <span className="flex items-center gap-2">
          <UserRound className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden max-w-[120px] truncate text-sm sm:block">{account.email}</span>
        </span>
      </MagneticButton>

      {menuOpen && (
        <div
          ref={menuItemsRef}
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-[rgb(var(--card-border))]/60 bg-[rgb(var(--card))]/95 p-2 shadow-xl backdrop-blur-xl"
        >
          <div className="px-3 py-2">
            <p className="text-xs text-[rgb(var(--muted-foreground))]">Signed in as</p>
            <p className="truncate text-sm font-medium text-[rgb(var(--foreground))]">{account.email}</p>
          </div>
          <a href="/settings#notifications" role="menuitem"
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[rgb(var(--foreground))] hover:bg-[rgb(var(--muted))]"
            onClick={() => setMenuOpen(false)}>
            <Bell className="w-4 h-4" aria-hidden="true" /> Notification settings
          </a>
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
