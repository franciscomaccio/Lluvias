// Service worker de Clima Tejas.
// Regla: con internet todo viene SIEMPRE de la red (los datos en vivo nunca se guardan).
// Solo se guarda una copia de las páginas, estilos, scripts e íconos para que la app
// abra aunque no haya conexión.
const CACHE = 'clima-tejas-v6';
// Las otras tarjetas se guardan la primera vez que se abren (Cloudflare las sirve
// sin ".html", así que no conviene pedirlas de antemano).
const SHELL = ['./', 'manifest.webmanifest', 'icons/icono-192.png', 'icons/icono-512.png'];
// Recursos de otros sitios que conviene tener sin conexión (librerías y tipografías).
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameSite = url.origin === self.location.origin;
  // Supabase, Ecowitt, INA, etc.: no se tocan, van directo a la red.
  if (!sameSite && !CDN.test(req.url)) return;
  e.respondWith(networkFirst(e, req, sameSite));
});

async function networkFirst(e, req, sameSite) {
  try {
    const res = await fetch(req);
    if ((res.ok && !res.redirected) || res.type === 'opaque') e.waitUntil(store(req, res.clone(), sameSite));
    return res;
  } catch (err) {
    // Sin conexión: se usa la última copia guardada.
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: sameSite }) ||
      (req.mode === 'navigate' ? await cache.match('./', { ignoreSearch: true }) : null);
    if (hit) return hit;
    throw err;
  }
}

async function store(req, res, sameSite) {
  const cache = await caches.open(CACHE);
  // Si el archivo cambió de versión (?v=...), se borra la copia vieja.
  if (sameSite) for (const old of await cache.keys(req, { ignoreSearch: true })) await cache.delete(old);
  await cache.put(req, res);
}
