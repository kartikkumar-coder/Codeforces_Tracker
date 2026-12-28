import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Settings2, X } from 'lucide-react';
import { useAccountStore } from '@/shared/state/accountStore';
import { cfApi } from '@/shared/api/api';
import { toApiError } from '@/shared/api/apiError';
import { inboxKey, useNotificationInbox } from '@/shared/hooks/useNotifications';

function dateLabel(seconds: number): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    .format(new Date(seconds * 1000));
}

export function NotificationCenter() {
  const accountId = useAccountStore(state => state.account?.id ?? null);
  const inbox = useNotificationInbox(accountId, true);
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    close.current?.focus();
    const outside = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  async function markRead(id?: string) {
    if (!accountId) return false;
    try {
      await cfApi.readNotifications(accountId, id);
      setError(null);
      await client.invalidateQueries({ queryKey: inboxKey(accountId) });
      return true;
    } catch (err) {
      setError(toApiError(err).message);
      return false;
    }
  }
  if (!accountId) return null;
  const unread = inbox.data?.unread ?? 0;
  return (
    <div ref={container} className="relative">
      <button ref={trigger} type="button" className="notification-trigger" aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open} aria-controls="notification-inbox" onClick={() => setOpen(value => !value)}>
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && <span className="notification-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <section id="notification-inbox" role="dialog" aria-label="Notification inbox" className="notification-popover">
          <header className="notification-popover__header">
            <div><h2>Notifications</h2><p>{unread} unread</p></div>
            <button ref={close} type="button" className="notification-icon-button" aria-label="Close notifications"
              onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={18} /></button>
          </header>
          <div className="notification-popover__actions">
            <button type="button" disabled={!unread} onClick={() => void markRead()}><CheckCheck size={15} /> Mark all read</button>
            <a href="/settings#notifications"><Settings2 size={15} /> Preferences</a>
          </div>
          {(error || inbox.error) && <p role="alert" className="notification-message">{error ?? 'Could not load notifications.'}
            <button type="button" onClick={() => { setError(null); void inbox.refetch(); }}>Retry</button></p>}
          {inbox.isPending && <p className="notification-message" role="status">Loading notifications…</p>}
          {!inbox.isPending && !inbox.error && inbox.data?.items.length === 0 &&
            <p className="notification-message">Your inbox is clear. New activity will appear here.</p>}
          <ul className="notification-list">
            {inbox.data?.items.map(item => (
              <li key={item.id} data-unread={item.read_at === null}>
                <a href={item.href.startsWith('/') && !item.href.startsWith('//') ? item.href : '/settings'}
                  onClick={event => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                      void markRead(item.id);
                      return;
                    }
                    event.preventDefault();
                    void markRead(item.id).then(success => {
                      if (success) window.location.assign(
                        item.href.startsWith('/') && !item.href.startsWith('//') ? item.href : '/settings'
                      );
                    });
                  }}>
                  <strong>{item.title}</strong><span>{item.body}</span><time>{dateLabel(item.created_at)}</time>
                </a>
                {item.read_at === null && <button type="button" className="notification-icon-button"
                  aria-label={`Mark ${item.title} as read`} onClick={() => void markRead(item.id)}><CheckCheck size={16} /></button>}
              </li>
            ))}
          </ul>
          {inbox.hasNextPage && <div className="notification-popover__actions">
            <button type="button" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>
              {inbox.isFetchingNextPage ? 'Loading…' : 'Load older notifications'}
            </button>
          </div>}
        </section>
      )}
    </div>
  );
}
