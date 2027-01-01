// 앱 파일을 저장해 두고 인터넷 없이 연다. 파일을 고치면 VERSION을 올린다.
// 새 버전은 운동 중에 바뀌지 않도록 앱을 완전히 닫았다 열 때 적용된다.
const VERSION = 'v3';
const CACHE = `gym-growth-${VERSION}`;
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'js/ui.js', 'js/calc.js', 'js/store.js', 'js/catalog.js', 'js/ui-food.js', 'js/food.js', 'js/foods.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('gym-growth-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
