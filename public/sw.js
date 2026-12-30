// The build (assets-pipeline/pwa-precache.ts) fills in the next two lines in dist/sw.js
const BUILD_ID = 'dev';
const BUILD_ASSETS = [];
const CACHE_NAME = `neuroatlas-3d-v4-${BUILD_ID}`;
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // All or nothing: a failed download fails the install, so the previous working cache is kept
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all([
        cache.addAll(CORE_ASSETS.map((url) => new Request(url, { cache: 'reload' }))),
        cache.addAll(
          BUILD_ASSETS.map((url) =>
            url.startsWith('/models/manifest.json') ? new Request(url, { cache: 'reload' }) : url,
          ),
        ),
      ]),
    ),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Offline navigation fallback for SPA shell
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || caches.match('/'))),
    );
    return;
  }

  // Cache-first for content-hashed 3D GLB packs, immutable bundles, icons & manifest
  if (
    url.pathname.startsWith('/models/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
