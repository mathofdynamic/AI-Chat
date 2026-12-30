/* Shows notifications, also when no window of the app is open. It stores nothing and changes no request. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* an empty message still has to show something */ }
  const path = typeof d.path === 'string' && d.path.startsWith('/') && !d.path.startsWith('//') ? d.path : '/';
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Whoever is looking at that chat right now sees the answer itself.
    if (open.some((c) => c.visibilityState === 'visible' && c.focused && new URL(c.url).pathname === path && path.startsWith('/c/'))) return;
    await self.registration.showNotification(d.title || 'AI Chat', { body: d.body || '', icon: '/icon-192.png', badge: '/badge.png', tag: path, renotify: true, dir: 'auto', data: { path } });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const path = e.notification.data?.path || '/';
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const one = open.find((c) => new URL(c.url).pathname === path) || open[0];
    if (one) { await one.focus().catch(() => {}); one.postMessage({ go: path }); } else await self.clients.openWindow(path);
  })());
});
