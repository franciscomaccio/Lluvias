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
})();
