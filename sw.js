const PREFIX = 'video-compressor:' + self.registration.scope + ':';
const SHELL = PREFIX + 'shell-v10';
const MEDIA = PREFIX + 'media-1.66.7';
const files = ['./','./index.html','./app.js','./assets/style.css','./assets/settings.js','./assets/timeline.js','./assets/media-worker.js','./assets/compatibility.js','./assets/pwa.js','./assets/help.js','./assets/icon.svg','./assets/icon-192.png','./assets/icon-512.png','./assets/icon-maskable.png','./manifest.webmanifest'];
const urls = new Set(files.map(path => new URL(path,self.registration.scope).href));
self.addEventListener('install', event => event.waitUntil(caches.open(SHELL).then(cache => cache.addAll(files.map(path => new Request(new URL(path,self.registration.scope), {cache:'reload'}))))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== SHELL && key !== MEDIA) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('message', event => { if (event.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.href.startsWith(self.registration.scope)) {
    event.respondWith(caches.open(SHELL).then(cache => cache.match('./index.html')).then(hit => hit || fetch(req)));
  } else if (urls.has(url.href)) {
    event.respondWith(caches.open(SHELL).then(cache => cache.match(req)).then(hit => hit || fetch(req)));
  } else if (url.origin === 'https://cdn.jsdelivr.net' && (url.pathname === '/npm/mediabunny@1.66.7/+esm' || ['/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.js','/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm'].includes(url.pathname))) {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA);
      const hit = await cache.match(req);
      if (hit) return hit;
      const response = await fetch(req);
      if (response.ok) await cache.put(req,response.clone());
      return response;
    })());
  }
});
