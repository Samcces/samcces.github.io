// Keeps the whole app on the phone, so that it opens without internet. A new version is used the next time the app opens.
const NAME = 'tradeslip-3e6364e65c17', FILES = ["./", "core.js", "render.js", "app.js", "style.css", "font.woff2", "font-ext.woff2", "manifest.webmanifest", "icon-192.png", "icon-180.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(n => n.startsWith('tradeslip-') && n !== NAME).map(n => caches.delete(n))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const page = e.request.mode === 'navigate';
  e.respondWith(caches.open(NAME).then(c => c.match(page ? './' : e.request)).then(hit => hit || fetch(e.request)));
});
