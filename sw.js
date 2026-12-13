// Service worker de Garua finito.
// Regla: con internet todo viene SIEMPRE de la red (los datos en vivo nunca se guardan).
// Solo se guarda una copia de las páginas, estilos, scripts e íconos para que la app
// abra aunque no haya conexión.
const CACHE = 'clima-tejas-v42';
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
    // Si hay internet, un segundo intento simple (siguiendo redirecciones, por ejemplo
    // semanal.html -> /semanal) antes de recurrir a la copia: así nunca se cae al inicio
    // por un error pasajero.
    if (req.mode === 'navigate' && self.navigator.onLine !== false) {
      try { return await fetch(req.url, { credentials: 'same-origin' }); } catch (e2) { /* sigue */ }
    }
    // Sin conexión: se usa la última copia guardada.
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: sameSite }) ||
      (sameSite && /\.html$/.test(url0(req)) ? await cache.match(url0(req).replace(/\.html$/, ''), { ignoreSearch: true }) : null) ||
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

// ---------- Avisos al celular (Web Push) ----------
// El servidor (Edge Function weather-alerts) manda {title, body, url, tag}.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Garua finito', {
    body: d.body || '',
    tag: d.tag || 'clima',
    renotify: true,
    icon: 'icons/icono-192.png',
    badge: 'icons/badge-96.png',
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data && e.notification.data.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin && 'focus' in w) {
        await w.focus();
        if ('navigate' in w) await w.navigate(target).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

// Dirección sin parámetros (para buscar la copia de "pagina.html" guardada como "pagina").
function url0(req) { const u = new URL(req.url); return u.origin + u.pathname; }
