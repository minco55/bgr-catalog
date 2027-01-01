const APP_CACHE = 'bgr-app-v29';
const IMG_CACHE = 'bgr-img-v1';
const APP_SHELL = [
  './', './index.html', './style.css?v=28',
  './app-core.js?v=28', './app-api.js?v=28', './app-catalog.js?v=28',
  './app-audio.js?v=28', './app-slideshow.js?v=28', './app-burnin.js?v=28', './app-pwa.js?v=28', './app-battery.js?v=28', './app-autorefresh.js?v=28', './app-away.js?v=28', './app-exit.js?v=28', './app-vip.js?v=28',
  './manifest.json?v=28', './icon-192.png', './icon-512.png',
  './ci-full-pink.png', './ci-crest-pink.png', './ci-crest-pink-light.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(APP_CACHE).then(cache => cache.addAll(APP_SHELL).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== APP_CACHE && k !== IMG_CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  if (
    url.includes('script.google.com') ||
    url.includes('script.googleusercontent.com') ||
    url.includes('youtube.com') ||
    url.includes('youtube-nocookie.com') ||
    url.includes('ytimg.com') ||
    url.includes('googlevideo.com') ||
    url.includes('srg-ssr.ch') ||
    url.includes('somafm.com') ||
    url.includes('radioparadise.com') ||
    url.includes('version.json') ||
    url.includes('drive.google.com/uc') ||
    url.includes('dropbox.com') ||
    req.destination === 'audio'
  ) return;

  if (url.includes('next.gempro.kr/attach/') || url.includes('lh3.googleusercontent.com/d/')) {
    if (url.includes('refresh=')) {
      event.respondWith(fetch(req));
      return;
    }
    event.respondWith(
      caches.open(IMG_CACHE).then(cache =>
        cache.match(url).then(cached => {
          if (cached) return cached;
          return fetch(req).then(netRes => {
            if (netRes && (netRes.ok || netRes.type === 'opaque')) {
              cache.put(url, netRes.clone()).catch(() => {});
            }
            return netRes;
          });
        })
      )
    );
    return;
  }

  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
