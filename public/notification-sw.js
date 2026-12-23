// Display opted-in browser alerts on platforms that require a service worker.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data?.href;
  const url = new URL(typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : '/settings', self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async windows => {
    const windowClient = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (windowClient) {
      await windowClient.navigate(url.href);
      return windowClient.focus();
    }
    return clients.openWindow(url.href);
  }));
});
