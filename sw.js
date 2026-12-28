// Al publicar una versión nueva, sube este número: es lo que avisa a los móviles de que hay cambios.
const C = "voleibol-v37";
const FILES = ["./", "index.html", "manifest.json", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "crest.png", "fonts/barlow-700i.woff2", "fonts/barlow-800i.woff2", "fonts/barlow-900i.woff2"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
// Primero lo guardado (abre al instante aunque no haya cobertura) y, por detrás, se refresca la copia.
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const key = e.request.mode === "navigate" ? new URL("index.html", self.registration.scope).href : u.origin + u.pathname;
  const net = fetch(e.request.mode === "navigate" ? key : e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const cp = r.clone(); return caches.open(C).then(c => c.put(key, cp)).then(() => r); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.open(C).then(c => c.match(key)).then(hit => hit || net));
});
