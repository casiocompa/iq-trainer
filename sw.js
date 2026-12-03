// Service worker: precaches every file of the app and serves cache-first,
// so the app works offline after the first visit.
//
// RELEASE RULE: bump CACHE_VERSION on every release and add every new app
// file to PRECACHE. Without a bump, installed copies keep the old files.

const CACHE_PREFIX = 'iq-trainer-';
const CACHE_VERSION = `${CACHE_PREFIX}v17`;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'data/letters-uk.js',
  'data/logic-uk.js',
  'data/memory-uk.js',
  'data/words-uk.js',
  'i18n/uk.js',
  'js/analytics.js',
  'js/app.js',
  'js/attention.js',
  'js/backup.js',
  'js/catalog.js',
  'js/config.js',
  'js/dom.js',
  'js/donateView.js',
  'js/drills.js',
  'js/gen/arithmetic.js',
  'js/gen/core.js',
  'js/gen/index.js',
  'js/gen/logic.js',
  'js/gen/matrix.js',
  'js/gen/series.js',
  'js/gen/verbal.js',
  'js/i18n.js',
  'js/icons.js',
  'js/modes.js',
  'js/qr.js',
  'js/render/chartSvg.js',
  'js/render/matrixSvg.js',
  'js/rng.js',
  'js/router.js',
  'js/screens.js',
  'js/session.js',
  'js/settingsView.js',
  'js/stats.js',
  'js/statsView.js',
  'js/store.js',
  'js/ui.js',
  'js/version.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      // cache: 'reload' skips the HTTP cache, so a new version gets new files.
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        // Only our own old caches: other sites of the same <user>.github.io
        // origin keep theirs.
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_VERSION).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(respond(event));
});

// The test runner (tests.html) must always see fresh code, so its page and
// everything it loads go to the network first; the app itself is cache-first.
async function isTestRunner(event) {
  if (new URL(event.request.url).pathname.endsWith('/tests.html')) return true;
  const id = event.clientId || event.resultingClientId;
  if (!id) return false;
  const client = await self.clients.get(id);
  return !!client && new URL(client.url).pathname.endsWith('/tests.html');
}

async function respond(event) {
  const request = event.request;
  const cache = await caches.open(CACHE_VERSION);

  if (await isTestRunner(event)) {
    try {
      // no-store: skip the browser's HTTP cache too, or a module edited a
      // minute ago may still come back in its old version.
      return await fetch(request, { cache: 'no-store' });
    } catch (err) {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      throw err;
    }
  }

  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;

  try {
    return await fetch(request);
  } catch (err) {
    // Offline and not precached: a navigation still gets the app shell.
    if (request.mode === 'navigate') {
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }
    throw err;
  }
}
