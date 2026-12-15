// Arcade Blitz Checkers - service worker.
// Registered from index.html as ./sw.js. Network-first for same-origin
// requests with a cached app-shell fallback, so the game still opens
// offline while online responses never go stale. Cross-origin requests
// (Tailwind/FontAwesome/Google Fonts CDNs) pass through untouched;
// the game still needs the network for those styles/fonts.
const CACHE_NAME = 'arcade-blitz-v1';
const APP_SHELL = [
    './',
    './index.html',
    './manifest.json',
    './privacy.html',
    './icon-192.png',
    './icon-512.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                const copy = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                return response;
            })
            .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
});
