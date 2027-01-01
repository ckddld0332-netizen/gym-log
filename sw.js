// 앱 파일을 저장해 두고 인터넷 없이 연다.
// 파일을 고친 뒤에는 `node tools/release.mjs`로 아래 두 줄을 갱신한다.
// 새 버전은 운동 중에 바뀌지 않도록 앱을 완전히 닫았다 열 때 적용된다.
const VERSION = 'v5';
const FILES = {"icon-192.png":"42b21fd0811cabfe","icon-512.png":"3a3192874491daf4","index.html":"66d2a5c6deb95ceb","js/calc.js":"8c84f162122bc0bc","js/catalog.js":"220903bdd7dfbcdf","js/food.js":"deedbdf8fb63ae1a","js/foods.js":"38dd1114d506326a","js/store.js":"176f3177b509c73f","js/ui-food.js":"977c720820a5ba7f","js/ui.js":"fe4e1caf4e900e0e","js/version.js":"ac1c3b4a2213e3ae","manifest.webmanifest":"bb7bd6924c3a28ce","style.css":"c41c5aab66f3a5ba"};
const CACHE = `gym-growth-${VERSION}`;

// 웹에 새 파일이 퍼지는 동안 옛 파일이 섞여 올 수 있다.
// 지문이 하나라도 다르면 설치하지 않고, 다음에 앱을 열 때 다시 받는다.
async function load(name, hash) {
  const r = await fetch(`${name}?v=${hash}`, { cache: 'reload' });
  if (!r.ok) throw new Error(`${name} ${r.status}`);
  const body = await r.arrayBuffer();
  const got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!got.startsWith(hash)) throw new Error(`${name} 이전 파일`);
  return [name, new Response(body, { headers: { 'content-type': r.headers.get('content-type') } })];
}
async function install() {
  const files = await Promise.all(Object.entries(FILES).map(([name, hash]) => load(name, hash)));
  const c = await caches.open(CACHE);
  for (const [name, res] of files) {
    if (name === 'index.html') await c.put('./', res.clone());
    await c.put(name, res);
  }
}

self.addEventListener('install', (e) => e.waitUntil(install()));
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('gym-growth-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
