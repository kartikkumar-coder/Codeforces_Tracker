import { useEffect, useRef } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { cfApi } from '@/shared/api/api';
import type { NotificationInbox } from '@/shared/types/notificationTypes';

const BROWSER_ALERTS_KEY = 'cf-browser-alerts';
export const inboxKey = (accountId: string | null) => ['notifications', 'inbox', accountId] as const;
export const notificationSettingsKey = (accountId: string | null) => ['notifications', 'settings', accountId] as const;

export function browserAlertsEnabled(): boolean {
  try {
    return typeof Notification !== 'undefined' && Notification.permission === 'granted'
      && localStorage.getItem(BROWSER_ALERTS_KEY) === '1';
  } catch {
    return false;
  }
}

export async function setBrowserAlerts(enabled: boolean): Promise<boolean> {
  if (!enabled) {
    localStorage.removeItem(BROWSER_ALERTS_KEY);
    return false;
  }
  if (typeof Notification === 'undefined') return false;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return false;
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('/notification-sw.js'); } catch { /* Desktop fallback below. */ }
  }
  localStorage.setItem(BROWSER_ALERTS_KEY, '1');
  return true;
}

async function showBrowserAlert(item: NotificationInbox['items'][number]): Promise<void> {
  const href = item.href.startsWith('/') && !item.href.startsWith('//') ? item.href : '/settings';
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (registration?.active?.scriptURL.endsWith('/notification-sw.js')) {
      await registration.showNotification(item.title, { body: item.body, tag: item.id, data: { href } });
      return;
    }
  }
  const alert = new Notification(item.title, { body: item.body, tag: item.id });
  alert.onclick = () => { window.focus(); window.location.assign(href); alert.close(); };
}

export function useNotificationInbox(accountId: string | null, showBrowserAlerts = false) {
  const query = useInfiniteQuery({
    queryKey: inboxKey(accountId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const data = await cfApi.getNotificationInbox(accountId!, pageParam);
      if (!Array.isArray(data?.items) || typeof data.unread !== 'number') {
        throw new Error('The notification inbox returned an invalid response.');
      }
      return data;
    },
    getNextPageParam: lastPage => lastPage.next_offset ?? undefined,
    enabled: accountId !== null,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const seen = useRef<{ account: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!accountId || !query.data) return;
    // Older pages are explicitly requested and should never trigger system alerts.
    const items = query.data.pages[0]?.items ?? [];
    if (!seen.current || seen.current.account !== accountId) {
      seen.current = { account: accountId, ids: new Set(items.map(item => item.id)) };
      return;
    }
    for (const item of items) {
      if (!seen.current.ids.has(item.id) && item.read_at === null && showBrowserAlerts && browserAlertsEnabled()) {
        try {
          void showBrowserAlert(item).catch(() => { /* Browser may prohibit system alerts. */ });
        } catch {
          // Some mobile browsers only support notifications through a service worker.
        }
      }
      seen.current.ids.add(item.id);
    }
    const current = new Set(items.map(item => item.id));
    seen.current.ids = current;
  }, [accountId, query.data, showBrowserAlerts]);
  const items = Array.from(new Map((query.data?.pages ?? []).flatMap(page => page.items)
    .map(item => [item.id, item] as const)).values());
  return { ...query, data: query.data ? { items, unread: query.data.pages[0]?.unread ?? 0 } : undefined };
}
