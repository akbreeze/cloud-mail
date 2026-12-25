// Service Worker：PWA 安装 + Web Push 通知（iOS 16.4+ 添加到主屏幕后可用）
// vite-plugin-pwa injectManifest 会注入 self.__WB_MANIFEST（当前为空，不做离线缓存）
self.addEventListener('message', (event) => {
  if (event.data === 'precache-manifest') {
    event.ports[0]?.postMessage(self.__WB_MANIFEST);
  }
});

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Cloud Mail', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Cloud Mail';
  const options = {
    body: data.body || '',
    icon: '/mail-pwa.png',
    badge: '/mail-pwa.png',
    tag: data.tag || 'cloud-mail',
    data: { url: data.url || '/inbox' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/inbox';
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) {
          try { await client.navigate(url); } catch (e) { /* ignore */ }
        }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
