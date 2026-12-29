// Laat de app ook zonder internet openen. Bewaart alleen de lege app en het lettertype, nooit gegevens.
const NAAM = 'tuin-ee061d7a731b', LIJST = ["./","app.js","taken.js","samen.js","kluis.js","style.css","vendor/three.module.min.js","vendor/OrbitControls.js","vendor/BufferGeometryUtils.js","config.js","index.html","app.webmanifest","icoon-180.png","icoon-192.png","icoon-512.png","letters/schibsted-grotesk.woff2","letters/spline-sans-mono.woff2"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAAM).then((c) => c.addAll(LIJST.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ns) => Promise.all(ns.filter((n) => n.startsWith('tuin-') && n !== NAAM).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), eigen = u.origin === location.origin;
  if (e.request.method !== 'GET' || !eigen) return;
  e.respondWith((async () => {
    const c = await caches.open(NAAM), hier = await c.match(e.request, { ignoreSearch: true });
    // De app zelf hoort als geheel bij één versie; een nieuwe versie komt binnen via install.
    if (hier) return hier;
    return fetch(e.request);
  })());
});
