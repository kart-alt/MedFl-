const CACHE_NAME = 'queue-cure-cache-v2';
const ASSETS_TO_CACHE = [
  '/reception',
  '/wait',
  '/style.css',
  '/client.js',
  '/manifest.json'
];

// 1. Install SW & Cache App Shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('SW opened cache and added shell assets');
        return cache.addAll(ASSETS_TO_CACHE);
      })
      .then(() => self.skipWaiting())
  );
});

// 2. Activate SW & Remove Obsolete Caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('SW deleting obsolete cache:', cache);
            return caches.delete(cache);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Intercept Fetch Requests & Apply Cache-First / Stale-While-Revalidate Strategy
self.addEventListener('fetch', (event) => {
  // Intercept only standard HTTP GET requests (avoid socket traffic)
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Ignore WebSockets and socket polling calls
  if (url.pathname.includes('/socket.io/')) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        // Return cache instantly, update in background (Stale-While-Revalidate)
        fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkResponse));
            }
          })
          .catch((err) => console.log('SW background fetch update failed (offline):', err.message));
        return cachedResponse;
      }

      // Fetch from network if not cached
      return fetch(event.request).then((networkResponse) => {
        return networkResponse;
      });
    }).catch(() => {
      // Fallback offline handler for direct navigations
      if (event.request.mode === 'navigate') {
        if (url.pathname.includes('/reception')) return caches.match('/reception');
        if (url.pathname.includes('/wait')) return caches.match('/wait');
      }
    })
  );
});
