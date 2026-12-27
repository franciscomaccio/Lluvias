// Solo recibe los avisos con la app cerrada. No guarda copias de la página ni de los datos.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (err) { /* aviso sin texto */ }
  e.waitUntil(self.registration.showNotification(d.title || '4h0rr05', {
    body: d.body || 'Tenés un aviso.', tag: d.tag || 'dia', renotify: true, icon: 'icono-192.png',
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [abierta] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (abierta) await abierta.focus(); else await self.clients.openWindow('./');
  })());
});
