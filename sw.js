// Service worker: offline-first app shell, runtime cache for web fonts.
const VERSION = 'cp-v3.4.1-1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/app.css',
  './css/report.css',
  './css/print.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './js/app.js',
  './js/i18n.js',
  './js/core/money.js',
  './js/core/dates.js',
  './js/core/accounting.js',
  './js/core/ledgers.js',
  './js/core/backup.js',
  './js/data/db.js',
  './js/data/store.js',
  './js/ui/dom.js',
  './js/ui/icons.js',
  './js/ui/overlay.js',
  './js/ui/chart.js',
  './js/ui/image.js',
  './js/ui/fit.js',
  './js/core/collections.js',
  './js/core/people.js',
  './js/report/engine.js',
  './js/report/pdf.js',
  './js/report/docs.js',
  './js/report/viewer.js',
  './js/views/shared.js',
  './js/views/home.js',
  './js/views/entry.js',
  './js/views/ledger.js',
  './js/views/banks.js',
  './js/views/staff.js',
  './js/views/partners.js',
  './js/views/people-ui.js',
  './js/views/analytics.js',
  './js/views/reports.js',
  './js/views/settings.js',
  './js/views/more.js',
];
const FONT_CACHE = 'cp-fonts-v2';

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never mixes in files from the old one
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== FONT_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts: stale-while-revalidate, so the typeface works offline after first visit.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        // Fetched in CORS mode so the cached copy is readable by the page too (PDF export embeds
        // the font); a CORS response also satisfies the stylesheet's own no-cors request.
        const hit = await cache.match(req.url);
        const net = fetch(new Request(req.url, { mode: 'cors', credentials: 'omit' })).then((res) => {
          if (res.ok) cache.put(req.url, res.clone());
          return res;
        }).catch(() => hit || Response.error());
        return hit || net;
      }),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Local development: network first so edits show immediately (cache is still the offline fallback).
  if (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') {
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))),
    );
    return;
  }

  // App shell: cache first, fall back to network, then to index for navigations.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    }),
  );
});
