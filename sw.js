const CACHE_NAME = 'vetin-cache-v70';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './common.css',
  './desktop-layout.css',
  './mobile-layout.css',
  './controls-3d.css',
  './main.js',
  './app-update.js',
  './setup.js',
  './model.js',
  './localization.js',
  './translations.js',
  './translations-learning.js',
  './translations-i18n.js',
  './ui-handler.js',
  './learning-panel.js',
  './solution-steps.js',
  './practice.js',
  './cut-method.js',
  './canvas-view.js',
  './fullscreen-panels.js',
  './app.js',
  './solver.js',
  './calculations.js',
  './draw-structure.js',
  './draw-loads.js',
  './draw-utilities.js',
  './download.js',
  './actions.js',
  './load-dialog.js',
  './desktop-events.js',
  './mobile-events.js',
  './elastic-3d.js',
  './models-gallery.js',
  './models/models-data.js',
  './vendor/chart.umd.min.js',
  './vendor/three.min.js',
  './vendor/OrbitControls.js',
  './logo.svg',
  './icon.svg',
  './IUC.svg',
  './icon-192.png',
  './icon-512.png'
];

// Install: çekirdek varlıkları önbelleğe al, yeni SW'yi bekletmeden etkinleştir.
// Dosyalar tarayıcının HTTP önbelleği atlanarak sunucudan alınır (cache: 'reload'); yoksa sunucu
// önbellek başlığı gönderdiğinde yeni önbellek eski dosyalarla dolabiliyordu.
// Her dosya ayrı ayrı alınır: sunucuda eksik (404) ya da alınamayan bir dosya kurulumu DURDURMAZ.
// cache.addAll tek bir hatada tümden başarısız oluyor, yeni sürüm hiç devreye girmiyor ve kullanıcılar
// eski önbellekteki sürümde kalıyordu. Eksik dosya yalnız uyarı olarak yazılır; çevrimiçiyken kod
// dosyaları zaten önce ağdan alınır, eksik dosya yalnız çevrimdışı kullanımda bulunamaz.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(ASSETS.map((url) =>
        fetch(new Request(url, { cache: 'reload' }))
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return cache.put(url, response);
          })
          .catch((err) => console.warn(`[sw] Önbelleğe alınamadı: ${url} (${err.message})`))
      )))
      .then(() => self.skipWaiting())
  );
});

// Activate: eski önbellekleri temizle ve açık sekmeleri hemen devral
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// Fetch stratejisi:
// - Uygulama kodu (gezinme, .html, .js, .css, .json, manifest): ÖNCE AĞ. Sunucudaki güncel dosya her
//   zaman gelir (HTTP önbelleği yeniden doğrulanır: cache 'no-cache'); FTP ile yüklenen bir güncelleme
//   normal yenilemede görünür, CACHE_NAME artırılmasa bile. Çevrimdışıyken önbellekteki kopya kullanılır.
// - Diğerleri (vendor/ kitaplıkları, yazı tipleri, görseller): önce önbellek; yoksa ağdan alınıp
//   önbelleğe eklenir. Bunlar seyrek değişir ve büyüktür.
const NETWORK_FIRST = /\.(?:html|js|css|json|webmanifest)$/i;

function isAppCode(request, url) {
  if (request.mode === 'navigate') return true;
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.includes('/vendor/')) return false;
  return NETWORK_FIRST.test(url.pathname) || url.pathname.endsWith('/');
}

function putInCache(key, response) {
  if (response && response.ok && (response.type === 'basic' || response.type === 'cors')) {
    const copy = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(key, copy));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (isAppCode(request, url)) {
    // Gezinme istekleri tek anahtarda (index.html) tutulur: çevrimdışı açılış için
    const key = request.mode === 'navigate' ? './index.html' : request;
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => putInCache(key, response))
        .catch(() => caches.match(key).then((cached) => cached || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => putInCache(request, response))
        .catch(() => Response.error());
    })
  );
});
