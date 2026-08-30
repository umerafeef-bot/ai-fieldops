/**
 * Service Worker for AI FieldOps PWA.
 *
 * Responsibilities:
 * - Cache the app shell (HTML, CSS, JS) for offline access
 * - Cache static assets (fonts, icons, images)
 * - Serve cached content when offline
 * - Handle push notifications
 *
 * Strategy: Network-first for API calls, cache-first for static assets.
 * This gives the best UX: fresh data when online, instant loads when offline.
 */

const CACHE_NAME = 'ai-fieldops-v1';
const STATIC_CACHE = 'ai-fieldops-static-v1';

// Assets to pre-cache on install.
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/sign-in',
  '/favicon.ico',
];

// ============================ install =======================================

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch((err) => {
        console.warn('[SW] Pre-cache failed for some URLs:', err);
      });
    }),
  );
  // Activate immediately, don't wait for old SW to die.
  self.skipWaiting();
});

// ============================ activate ======================================

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME && name !== STATIC_CACHE)
          .map((name) => caches.delete(name)),
      );
    }),
  );
  // Take control of all open tabs immediately.
  self.clients.claim();
});

// ============================ fetch =========================================

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests.
  if (request.method !== 'GET') return;

  // Skip cross-origin requests (except same-origin API).
  if (url.origin !== self.location.origin) return;

  // API requests: network-first, fall back to cache.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Static assets: cache-first, fall back to network.
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.match(/\.(css|js|woff2?|png|jpg|svg|ico)$/)
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Navigation requests (HTML pages): network-first, fall back to cache.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  // Everything else: network-first.
  event.respondWith(networkFirst(request));
});

// ============================ strategies ====================================

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    // Return a basic offline page for navigation requests.
    if (request.mode === 'navigate') {
      return new Response(offlineHtml(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response('Offline', { status: 503 });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(STATIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Offline', { status: 503 });
  }
}

// ============================ push ==========================================

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    return;
  }

  const title = payload.title || 'AI FieldOps';
  const options = {
    body: payload.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: payload.data || {},
    tag: payload.notificationId || 'default',
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ============================ notification click ============================

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data;
  let url = '/notifications';

  // Navigate to the relevant page based on notification data.
  if (data?.jobReference) {
    url = `/jobs`;
  } else if (data?.requestReference) {
    url = `/requests`;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((clientList) => {
      // Focus existing window if open, otherwise open new one.
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.navigate(url);
          return;
        }
      }
      self.clients.openWindow(url);
    }),
  );
});

// ============================ helpers =======================================

function offlineHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Offline — AI FieldOps</title>
  <style>
    body { font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #fbfcfd; color: #111722; }
    .container { text-align: center; padding: 2rem; max-width: 400px; }
    h1 { font-size: 1.5rem; margin-bottom: 0.5rem; }
    p { color: #6b7280; margin-bottom: 1.5rem; }
    button { background: #111722; color: white; border: none; padding: 0.75rem 1.5rem; border-radius: 0.5rem; cursor: pointer; font-size: 0.875rem; }
    button:hover { background: #1f2937; }
  </style>
</head>
<body>
  <div class="container">
    <h1>You're offline</h1>
    <p>Check your internet connection and try again.</p>
    <button onclick="window.location.reload()">Retry</button>
  </div>
</body>
</html>`;
}
