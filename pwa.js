// Hace que la web se pueda instalar como app (Android/Chrome) y funcione sin conexión.
(() => {
  'use strict';
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // Botón "Instalar" discreto: solo aparece si el navegador ofrece instalar
  // y la web todavía no está abierta como app.
  let prompt = null, btn = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    if (btn) return;
    const bar = document.querySelector('.toolbar-actions, .topbar-right');
    if (!bar) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tbtn icon-btn install-btn';
    btn.title = 'Instalar como app';
    btn.setAttribute('aria-label', 'Instalar como app');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19h14"/></svg>';
    btn.addEventListener('click', async () => {
      if (!prompt) return;
      prompt.prompt();
      await prompt.userChoice.catch(() => {});
      prompt = null;
      btn.remove(); btn = null;
    });
    bar.prepend(btn);
  });
  window.addEventListener('appinstalled', () => { if (btn) { btn.remove(); btn = null; } });

  // Botón para bajar el widget de Android (APK). Solo en Android y solo si
  // el widget no está instalado. Se detecta de dos maneras:
  // 1) getInstalledRelatedApps (Chrome, si la app declara este sitio);
  // 2) el widget abre la web con ?desde=widget y eso queda guardado.
  const APK = 'https://github.com/franciscomaccio/Lluvias/releases/download/widget/clima-tejas-widget.apk';
  const KEY = 'climaWidget';
  const params = new URLSearchParams(location.search);
  if (params.get('desde') === 'widget') {
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
    params.delete('desde');
    const q = params.toString();
    history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
  }
  const yaTiene = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };

  async function widgetInstalado() {
    if (yaTiene()) return true;
    if (!navigator.getInstalledRelatedApps) return false;
    try {
      const apps = await navigator.getInstalledRelatedApps();
      if (apps.some(a => a.id === 'ar.climatejas.widget')) {
        try { localStorage.setItem(KEY, '1'); } catch (e) {}
        return true;
      }
    } catch (e) {}
    return false;
  }

  async function botonWidget() {
    if (!/Android/i.test(navigator.userAgent)) return;
    if (await widgetInstalado()) return;
    const bar = document.querySelector('.toolbar-actions, .topbar-right');
    if (!bar || bar.querySelector('.widget-btn')) return;
    const a = document.createElement('a');
    a.href = APK;
    a.className = 'tbtn icon-btn widget-btn';
    a.title = 'Bajar el widget para Android';
    a.setAttribute('aria-label', 'Bajar el widget para Android');
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="17" height="12" rx="3"/><path d="M7.5 10.5h4M7.5 13.5h2.5M14.5 10v4"/></svg>';
    bar.prepend(a);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', botonWidget);
  else botonWidget();
})();
