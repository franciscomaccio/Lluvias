// Avisos al celular (Web Push) para los usuarios habilitados.
// Agrega una campanita en la barra solo si la cuenta está habilitada (ClimaPrivado).
// La suscripción y las preferencias se guardan en Supabase (save_push_subscription);
// la Edge Function weather-alerts decide cuándo avisar.
(() => {
  'use strict';
  const KINDS = [
    ['lluvia', 'Lluvia', 'Cuando empieza a llover en la estación, y cuánto cayó cuando para.'],
    ['rafaga', 'Ráfaga fuerte', 'Ráfagas de 60 km/h o más.'],
    ['granizo', 'Riesgo de granizo alto', 'Estimación con el pronóstico de tormentas. Es el único que llega de noche.'],
    ['presion', 'Presión en baja rápida', 'Baja de 3 hPa o más en 3 horas: suele anticipar tormenta.'],
    ['helada', 'Helada', 'Cuando afuera baja de 0°. Si es de noche, se avisa a la mañana.'],
  ];
  const DEFAULTS = { lluvia: true, rafaga: true, granizo: true, presion: true, helada: true };
  const PREFS_KEY = 'climaAvisos';

  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  let client = null, btn = null, dlg = null, busy = false;

  function loadPrefs() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); }
    catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function storePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (e) { /* nada */ } }

  function keyBytes(b64) {
    const pad = '='.repeat((4 - b64.length % 4) % 4);
    const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }

  async function currentSub() {
    if (!supported) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? reg.pushManager.getSubscription() : null;
  }

  async function save(sub, prefs) {
    const j = sub.toJSON();
    const { error } = await client.rpc('save_push_subscription', {
      p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth,
      p_prefs: prefs, p_user_agent: navigator.userAgent.slice(0, 200),
    });
    if (error) throw error;
  }

  async function enable() {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('permiso');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      // Clave pública del servidor (la privada nunca sale de Supabase).
      const { data, error } = await client.functions.invoke('weather-alerts', { body: { clave: true } });
      if (error || !data || !data.publicKey) throw error || new Error('sin clave');
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) });
    }
    await save(sub, loadPrefs());
  }

  async function disable() {
    const sub = await currentSub();
    if (!sub) return;
    await client.rpc('delete_push_subscription', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  }

  // ---------- Interfaz ----------
  const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';

  function addButton() {
    if (btn) return;
    const bar = document.querySelector('.toolbar-actions');
    if (!bar) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tbtn icon-btn bell-btn';
    btn.title = 'Avisos al celular';
    btn.setAttribute('aria-label', 'Avisos al celular');
    btn.innerHTML = BELL;
    btn.addEventListener('click', open);
    bar.prepend(btn);
    refreshBell();
  }
  function removeButton() { if (btn) { btn.remove(); btn = null; } }

  async function refreshBell() {
    if (!btn) return;
    const on = !!(await currentSub().catch(() => null)) && Notification.permission === 'granted';
    btn.classList.toggle('on', on);
  }

  function setMsg(t) { const m = dlg && dlg.querySelector('.av-msg'); if (m) m.textContent = t || ''; }

  async function open() {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'info av-dlg';
      document.body.appendChild(dlg);
      dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('.info-close')) dlg.close(); });
    }
    await render();
    dlg.showModal();
  }

  async function render() {
    const prefs = loadPrefs();
    const sub = await currentSub().catch(() => null);
    const on = !!sub && Notification.permission === 'granted';
    let html = '<button class="info-close" type="button" aria-label="Cerrar">×</button><h2>Avisos al celular</h2>';

    if (!supported || (isIOS && !standalone)) {
      html += '<p class="av-p">' + (isIOS
        ? 'En iPhone los avisos funcionan solo con la app instalada: tocá Compartir y después “Agregar a inicio”. Abrila desde ese ícono y volvé acá.'
        : 'Este navegador no permite avisos. Probá con Chrome en el celular.') + '</p>';
      dlg.innerHTML = html;
      return;
    }
    if (Notification.permission === 'denied') {
      html += '<p class="av-p">Los avisos están bloqueados para esta página. Habilitalos en los permisos del sitio (el candado de la barra de direcciones) y volvé a intentar.</p>';
      dlg.innerHTML = html;
      return;
    }

    html += '<label class="av-row av-main"><span><b>Recibir avisos en este celular</b>' +
      '<small>Solo una vez por evento. De noche (23 a 7 h) solo granizo.</small></span>' +
      '<input type="checkbox" class="av-sw" id="av-on"' + (on ? ' checked' : '') + '></label>';
    html += '<div class="av-list' + (on ? '' : ' off') + '">';
    KINDS.forEach(([k, name, desc]) => {
      html += '<label class="av-row"><span>' + name + '<small>' + desc + '</small></span>' +
        '<input type="checkbox" class="av-sw" data-k="' + k + '"' + (prefs[k] ? ' checked' : '') + (on ? '' : ' disabled') + '></label>';
    });
    html += '</div>';
    html += '<div class="av-foot"><button type="button" class="tbtn" id="av-test"' + (on ? '' : ' disabled') + '>Mandar un aviso de prueba</button>' +
      '<span class="av-msg" role="status"></span></div>';
    dlg.innerHTML = html;

    dlg.querySelector('#av-on').addEventListener('change', async (e) => {
      if (busy) return;
      busy = true;
      setMsg(e.target.checked ? 'Activando…' : 'Desactivando…');
      try {
        if (e.target.checked) await enable(); else await disable();
        await render();
        setMsg(e.target.checked ? 'Listo, avisos activados.' : 'Avisos desactivados en este celular.');
      } catch (err) {
        e.target.checked = !e.target.checked;
        setMsg(err && err.message === 'permiso' ? 'Hace falta permitir las notificaciones.' : 'No se pudo. Revisá la conexión y probá de nuevo.');
        console.error(err);
      } finally { busy = false; refreshBell(); }
    });

    dlg.querySelectorAll('input[data-k]').forEach(inp => inp.addEventListener('change', async () => {
      const p = loadPrefs();
      p[inp.dataset.k] = inp.checked;
      storePrefs(p);
      try {
        const s = await currentSub();
        if (s) await save(s, p);
        setMsg('Guardado.');
      } catch (err) { setMsg('No se pudo guardar. Probá de nuevo.'); console.error(err); }
    }));

    dlg.querySelector('#av-test').addEventListener('click', async () => {
      setMsg('Mandando…');
      const { data, error } = await client.functions.invoke('weather-alerts', { body: { prueba: true } });
      setMsg(error || !data || !data.sent ? 'No llegó a salir. Probá desactivar y activar de nuevo.' : 'Enviado: debería llegar en unos segundos.');
    });
  }

  // Muestra u oculta la campanita según la cuenta.
  function sync() {
    if (window.ClimaPrivado && window.ClimaPrivado.allowed()) addButton(); else removeButton();
  }

  function init(c) {
    client = c;
    sync();
    window.addEventListener('clima-privado', sync);
    // Si las preferencias quedaron guardadas en el servidor, se toman de ahí.
    if (window.ClimaPrivado && window.ClimaPrivado.allowed()) {
      currentSub().then(async (s) => {
        if (!s) return;
        const { data } = await client.from('push_subscriptions').select('prefs').eq('endpoint', s.endpoint).maybeSingle();
        if (data && data.prefs) storePrefs(Object.assign({}, DEFAULTS, data.prefs));
      }).catch(() => {});
    }
  }

  window.ClimaAvisos = { init };
})();
