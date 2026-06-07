/**
 * NewsReader Service Worker v1.0
 * Caches static assets and API responses for offline reading
 */
const CACHE_NAME = 'newsreader-v1';
const STATIC_ASSETS = [
    '/',
    '/css/style.css',
    '/js/app.js',
    '/api/sources',
    '/manifest.json',
    '/offline.html',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
];

// Install: cache static assets
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            console.log('[SW] Caching static assets');
            return cache.addAll(STATIC_ASSETS).catch((err) => {
                console.warn('[SW] Some assets failed to cache:', err);
            });
        })
    );
    self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        )
    );
    self.clients.claim();
});

// Fetch: cache-first for static, network-first for API
self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Skip non-GET and chrome-extension requests
    if (event.request.method !== 'GET') return;
    if (url.protocol === 'chrome-extension:') return;

    // API responses: network-first, fallback to cache
    if (url.pathname.startsWith('/api/')) {
        event.respondWith(networkFirst(event.request));
        return;
    }

    // Static assets: cache-first
    if (
        url.pathname.endsWith('.css') ||
        url.pathname.endsWith('.js') ||
        url.pathname.endsWith('.svg') ||
        url.pathname.endsWith('.png') ||
        url.pathname.endsWith('.ico') ||
        url.pathname.endsWith('.woff2') ||
        url.pathname === '/' ||
        url.pathname.startsWith('/static/')
    ) {
        event.respondWith(cacheFirst(event.request));
        return;
    }

    // HTML navigation: network-first, fallback to offline page
    if (event.request.mode === 'navigate') {
        event.respondWith(navigateFallback(event.request));
        return;
    }

    // Other: network-first
    event.respondWith(networkFirst(event.request));
});

async function navigateFallback(request) {
    try {
        const response = await fetch(request);
        if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, response.clone());
        }
        return response;
    } catch (e) {
        // Try to serve the cached app shell first
        const cached = await caches.match(request);
        if (cached) return cached;
        // Fallback to offline page
        const offlinePage = await caches.match('/offline.html');
        return offlinePage || new Response('You are offline', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' }
        });
    }
});

async function cacheFirst(request) {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
        const response = await fetch(request);
        if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, response.clone());
        }
        return response;
    } catch (e) {
        return cached || new Response('Offline', { status: 503 });
    }
}

async function networkFirst(request) {
    try {
        const response = await fetch(request);
        if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, response.clone());
        }
        return response;
    } catch (e) {
        const cached = await caches.match(request);
        return cached || new Response(
            JSON.stringify({ error: 'You are offline', cached: !!cached }),
            { headers: { 'Content-Type': 'application/json' }, status: cached ? 200 : 503 }
        );
    }
}

// Handle messages from main thread
self.addEventListener('message', (event) => {
    if (event.data === 'skipWaiting') {
        self.skipWaiting();
    }
});
