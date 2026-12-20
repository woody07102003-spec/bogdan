/* service worker: network-first со сбросом HTTP-кеша (Pages отдаёт max-age=600) */
const VERSION = 'bogdan-v8';
const PRECACHE = [
  './',
  './index.html',
  './assets/style.css',
  './assets/icon.svg',
  './assets/icon-180.png',
  './assets/icon-512.png',
  './assets/bogdan-photo.png',
  './assets/bogdan-club.jpg',
  './src/core.js',
  './src/girl.js',
  './src/audio.js',
  './src/main.js',
  './manifest.webmanifest'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return Promise.all(PRECACHE.map(function (u) {
        return fetch(new Request(u, { cache: 'reload' }))
          .then(function (res) { if (res && res.ok) return cache.put(u, res); })
          .catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'reload' })
      .then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(VERSION).then(function (cache) { cache.put(req, copy); }).catch(function () {});
        }
        return res;
      })
      .catch(function () { return caches.match(req); })
  );
});
