// FOCUS LAB service worker — network-first, so every change you push shows up immediately;
// the cache only serves as the offline fallback.
const CACHE = "focus-v3";
const PRECACHE = ["./", "index.html", "manifest.webmanifest", "favicon.svg", "firebase-config.js",
  "assets/css/app.css", "assets/css/polish.css", "assets/js/data.js", "assets/js/app.js", "assets/js/student.js",
  "assets/js/platform.js", "assets/js/cloud.js", "assets/js/pwa.js",
  "assets/img/founder.webp", "assets/img/founder-thumb.webp", "assets/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || r.headers.has("range")) return; // Firebase/Google calls bypass the worker
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(r);
    try {
      const net = fetch(r);
      const res = cached ? await Promise.race([net, new Promise((_, rej) => setTimeout(rej, 1200))]) : await net;
      if (res && res.status === 200 && res.type === "basic") e.waitUntil(cache.put(r, res.clone()));
      return res;
    } catch (err) {
      if (cached) return cached;
      if (r.mode === "navigate") return (await cache.match("index.html")) || Response.error();
      return Response.error();
    }
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow("./"))));
});
