import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, NetworkOnly, StaleWhileRevalidate } from 'workbox-strategies';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// Прекэш статики, собранной Vite
precacheAndRoute(self.__WB_MANIFEST);

// SPA fallback для внутренних маршрутов (/menu, /staff, /manage, /order/:id)
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//, /^\/admin\//, /^\/media\//, /^\/static\//],
  }),
);

// Заказы, вызовы официанта, авторизация, push-подписки и управление — строго NetworkOnly
registerRoute(
  ({ url, request }) =>
    request.method !== 'GET' ||
    url.pathname.startsWith('/api/orders/') ||
    url.pathname.startsWith('/api/waiter-call/') ||
    url.pathname.startsWith('/api/staff/') ||
    url.pathname.startsWith('/api/manage/') ||
    url.pathname.startsWith('/api/push/'),
  new NetworkOnly(),
);

// Меню и список кофеен — NetworkFirst (сначала свежие данные, офлайн — из кэша)
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    (url.pathname.startsWith('/api/menu/') || url.pathname.startsWith('/api/cafes/')),
  new NetworkFirst({
    cacheName: 'ariya-api-menu',
    networkTimeoutSeconds: 4,
    plugins: [
      new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// Картинки блюд (/media/menu/) — StaleWhileRevalidate
registerRoute(
  ({ url, request }) => request.method === 'GET' && url.pathname.startsWith('/media/menu/'),
  new StaleWhileRevalidate({
    cacheName: 'ariya-media-menu',
    plugins: [
      new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 14 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// Google Fonts — CacheFirst
registerRoute(
  ({ url }) =>
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'ariya-fonts',
    plugins: [
      new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// ============================================================
// Web Push уведомления о статусе гостевого заказа
// ============================================================

self.addEventListener('push', (event) => {
  let payload = {
    title: 'АРИЯ',
    body: 'Статус вашего заказа обновился',
    url: '/',
    icon: '/icon-192.png?v=2',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || '/icon-192.png?v=2',
      badge: '/favicon-32.png?v=2',
      vibrate: [200, 100, 200],
      tag: payload.tag || 'ariya-order-update',
      renotify: true,
      data: {
        url: payload.url || '/',
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = event.notification.data?.url || '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if ('navigate' in client) {
            return client.navigate(targetUrl).then((navigated) => (navigated || client).focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
