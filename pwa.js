// Hace que la web se pueda instalar como app (Android/Chrome) y funcione sin conexión.
(() => {
  'use strict';
  if ('serviceWorker' in navigator) {
    // La app instalada puede quedar abierta en segundo plano por días: al volver a
    // primer plano se busca una versión nueva y, si llega, se recarga una vez sola.
    const habiaControlador = !!navigator.serviceWorker.controller;
    let recargado = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habiaControlador || recargado) return;
      recargado = true;
      location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
        let ultima = Date.now();
        const buscar = () => {
          if (Date.now() - ultima < 60000) return;
          ultima = Date.now();
          reg.update().catch(() => {});
        };
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') buscar(); });
        window.addEventListener('focus', buscar);
      }).catch(() => {});
    });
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

  // ---------- Widget de Android (APK) ----------
  // - Botón en la barra (solo Android) si el widget no está instalado, o con un
  //   puntito si hay una versión nueva.
  // - En el cuadro de info (i) siempre hay un enlace para bajarlo.
  // El widget abre la web con ?desde=widget&v=<versión>; eso se guarda con la fecha.
  // Si pasan 30 días sin que el widget abra la web, se lo da por desinstalado.
  const APK = 'https://github.com/franciscomaccio/Lluvias/releases/download/widget/clima-tejas-widget.apk';
  const API = 'https://api.github.com/repos/franciscomaccio/Lluvias/releases/tags/widget';
  const KEY = 'climaWidget';
  const KEY_ULTIMA = 'climaWidgetUltima';
  const KEY_AVISO = 'climaWidgetAvisado';
  const DIA = 864e5;
  const esAndroid = /Android/i.test(navigator.userAgent);

  const leer = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  const params = new URLSearchParams(location.search);
  if (params.get('desde') === 'widget') {
    guardar(KEY, { v: parseInt(params.get('v'), 10) || 0, t: Date.now() });
    params.delete('desde'); params.delete('v');
    const q = params.toString();
    history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
  }

  // Versión instalada conocida (0 = instalado pero versión vieja sin número), o null.
  async function instalado() {
    const w = leer(KEY);
    if (w && typeof w === 'object' && Date.now() - w.t < 30 * DIA) return w.v || 0;
    if (navigator.getInstalledRelatedApps) {
      try {
        const apps = await navigator.getInstalledRelatedApps();
        if (apps.some(a => a.id === 'ar.climatejas.widget')) return (w && w.v) || 0;
      } catch (e) {}
    }
    return null;
  }

  // Última versión publicada (número de compilación), consultada cada 6 horas como mucho.
  async function ultima() {
    const c = leer(KEY_ULTIMA);
    if (c && Date.now() - c.t < 6 * 3600e3) return c.v;
    try {
      const r = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw 0;
      const j = await r.json();
      const m = /#(\d+)/.exec(j.name || '');
      const v = m ? parseInt(m[1], 10) : 0;
      guardar(KEY_ULTIMA, { v, t: Date.now(), fecha: j.published_at || j.created_at });
      return v;
    } catch (e) { return c ? c.v : 0; }
  }

  function aviso(texto) {
    const t = document.createElement('div');
    t.className = 'widget-aviso';
    t.innerHTML = texto + ' <a href="' + APK + '">Bajar</a>';
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 7000);
  }

  function alBajar(v) {
    // Se da por actualizado al bajarlo; el widget lo confirma la próxima vez que abra la web.
    const w = leer(KEY);
    if (w && typeof w === 'object' && v) guardar(KEY, { v, t: w.t });
    document.querySelectorAll('.widget-btn').forEach(b => b.classList.remove('nuevo'));
  }

  function estilos() {
    if (document.getElementById('widget-css')) return;
    const st = document.createElement('style');
    st.id = 'widget-css';
    st.textContent =
      '.widget-btn{position:relative}' +
      '.widget-btn.nuevo{color:#7cc4ec}' +
      '.widget-btn.nuevo::after{content:"";position:absolute;top:5px;right:5px;width:8px;height:8px;border-radius:50%;background:#4fd18b;box-shadow:0 0 0 2px #0a131a}' +
      '.widget-aviso{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translate(-50%,20px);opacity:0;' +
      'transition:opacity .3s,transform .3s;z-index:1000;background:#12222d;color:#f2f6f8;border:1px solid rgba(124,196,236,.35);' +
      'border-radius:14px;padding:10px 16px;font:500 14px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.4);white-space:nowrap}' +
      '.widget-aviso.show{opacity:1;transform:translate(-50%,0)}' +
      '.widget-aviso a{color:#7cc4ec;font-weight:600;margin-left:6px}';
    document.head.appendChild(st);
  }

  async function widget() {
    estilos();
    const [tengo, hay] = await Promise.all([instalado(), ultima()]);
    const nueva = tengo !== null && hay > 0 && tengo < hay;

    // Enlace fijo en el cuadro de info.
    const dl = document.querySelector('dialog.info dl');
    if (dl && !dl.querySelector('.widget-info')) {
      const dt = document.createElement('dt');
      dt.textContent = 'Widget';
      const dd = document.createElement('dd');
      dd.className = 'widget-info';
      let estado = '';
      if (tengo !== null) estado = nueva ? ' Hay una versión nueva.' : ' Lo tenés instalado' + (tengo ? ' (versión ' + tengo + ').' : '.');
      dd.innerHTML = 'Widget de temperatura para la pantalla de inicio de Android: <a href="' + APK + '">bajar' +
        (hay ? ' la versión ' + hay : '') + '</a>. Se instala encima de la anterior.' + estado;
      dd.querySelector('a').addEventListener('click', () => alBajar(hay));
      const ver = [...dl.querySelectorAll('dt')].find(x => x.textContent === 'Versión');
      dl.insertBefore(dt, ver || null);
      dl.insertBefore(dd, ver || null);
    }

    if (!esAndroid || (tengo !== null && !nueva)) return;
    const bar = document.querySelector('.toolbar-actions, .topbar-right');
    if (!bar || bar.querySelector('.widget-btn')) return;
    const a = document.createElement('a');
    a.href = APK;
    a.className = 'tbtn icon-btn widget-btn' + (nueva ? ' nuevo' : '');
    const titulo = nueva ? 'Hay una versión nueva del widget' : 'Bajar el widget para Android';
    a.title = titulo;
    a.setAttribute('aria-label', titulo);
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="17" height="12" rx="3"/><path d="M7.5 10.5h4M7.5 13.5h2.5M14.5 10v4"/></svg>';
    a.addEventListener('click', () => alBajar(hay));
    bar.prepend(a);

    if (nueva && leer(KEY_AVISO) !== hay) {
      guardar(KEY_AVISO, hay);
      aviso('Hay una versión nueva del widget.');
    }
  }
  // Después de comun.js, que arma el cuadro de info.
  if (document.readyState === 'complete') widget();
  else window.addEventListener('load', widget);
})();
