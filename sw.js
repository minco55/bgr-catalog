const APP_CACHE = 'bgr-app-v2';
const IMG_CACHE = 'bgr-img-v1';
const APP_SHELL = ['./', './index.html', './manifest.json', './logo.jpg', './logo-white.jpg', './icon-512.png'];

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

  // Apps Script API는 항상 최신 네트워크 사용
  if (url.includes('script.google.com') || url.includes('script.googleusercontent.com')) return;

  // 카탈로그 제품 이미지 처리
  if (url.includes('next.gempro.kr/attach/')) {
    // 강제 새로고침 요청은 캐시 무시
    if (url.includes('refresh=')) {
      event.respondWith(fetch(req));
      return;
    }
    event.respondWith(
      caches.open(IMG_CACHE).then(cache =>
        cache.match(url).then(cached => {
          if (cached) return cached;
          // 새 이미지·수정 이미지는 즉시 네트워크에서 불러오고 패드 캐시에도 자동 저장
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

  // 앱 껍데기는 네트워크 우선, 오프라인 시 캐시
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
