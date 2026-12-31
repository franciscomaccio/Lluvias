// Avisos al celular (Web Push) para los usuarios habilitados.
// Se configuran en la sección "Avisos al celular" del cuadro de Configuración (configuracion.js),
// que solo aparece si la cuenta está habilitada (ClimaPrivado).
// La suscripción y las preferencias se guardan en Supabase (save_push_subscription);
// la Edge Function weather-alerts decide cuándo avisar.
(() => {
  'use strict';
  const KINDS = [
    ['resumen', 'Resumen de la mañana', 'Todos los días a las 8: máxima, mínima, chance de lluvia y a qué hora, viento y UV.'],
    ['lluvia', 'Lluvia', 'Cuando empieza a llover en la estación, y cuánto cayó cuando para.'],
    ['rafaga', 'Ráfaga fuerte', 'Ráfagas de 60 km/h o más.'],
    ['granizo', 'Riesgo de granizo alto', 'Estimación con el pronóstico de tormentas. Es el único que llega de noche.'],
    ['presion', 'Presión en baja rápida', 'Baja de 3 hPa o más en 3 horas: suele anticipar tormenta.'],
    ['helada', 'Helada', 'Cuando afuera baja de 0°. Si es de noche, se avisa a la mañana.'],
    ['smn', 'Alerta del SMN', 'Cuando el Servicio Meteorológico Nacional emite una alerta (tormenta, viento, calor...) que incluye tu zona.'],
    ['cielo', 'Eventos del cielo', 'Solsticios, equinoccios, eclipses, lluvias de estrellas, superluna y planetas.'],
    ['clima', 'Fechas del clima', 'Santa Rosa, veranito de San Juan, comienzo de la época de tormentas y de incendios.'],
  ];
  const DEFAULTS = { resumen: true, lluvia: true, rafaga: true, granizo: true, presion: true, helada: true, smn: true, cielo: true, clima: true };
  const PREFS_KEY = 'climaAvisos';

  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  let client = null, busy = false;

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

  // ---------- Interfaz: sección "Avisos al celular" dentro de Configuración ----------
  let box = null;

  function setMsg(t) { const m = box && box.querySelector('.av-msg'); if (m) m.textContent = t || ''; }

  // La llama configuracion.js al abrir el cuadro y cuando cambia la sesión o la habilitación.
  function montar(seccion, c) {
    if (c && c.client) client = c.client;
    if (box !== seccion) {
      box = seccion;
      box.addEventListener('change', onChange);
      box.addEventListener('click', onClick);
    }
    const ok = !!(window.ClimaPrivado && window.ClimaPrivado.allowed());
    box.hidden = !ok;
    if (!ok) { box.innerHTML = ''; return; }
    render();
  }

  async function render() {
    if (!box) return;
    const prefs = loadPrefs();
    const sub = await currentSub().catch(() => null);
    const on = !!sub && Notification.permission === 'granted';
    let html = '<h3>Avisos al celular</h3>';

    if (!supported || (isIOS && !standalone)) {
      box.innerHTML = html + '<p class="av-p">' + (isIOS
        ? 'En iPhone los avisos funcionan solo con la app instalada: tocá Compartir y después “Agregar a inicio”. Abrila desde ese ícono y volvé acá.'
        : 'Este navegador no permite avisos. Probá con Chrome en el celular.') + '</p>';
      return;
    }
    if (Notification.permission === 'denied') {
      box.innerHTML = html + '<p class="av-p">Los avisos están bloqueados para esta página. Habilitalos en los permisos del sitio (el candado de la barra de direcciones) y volvé a intentar.</p>';
      return;
    }

    html += '<label class="av-row av-main"><span><b>Recibir avisos en este celular</b>' +
      '<small>Solo una vez por evento. De noche (23 a 7 h) solo granizo y alertas naranjas o rojas del SMN.</small></span>' +
      '<input type="checkbox" class="av-sw" id="av-on"' + (on ? ' checked' : '') + '></label>';
    html += '<div class="av-list' + (on ? '' : ' off') + '">';
    KINDS.forEach(([k, name, desc]) => {
      html += '<label class="av-row"><span>' + name + '<small>' + desc + '</small></span>' +
        '<input type="checkbox" class="av-sw" data-k="' + k + '"' + (prefs[k] ? ' checked' : '') + (on ? '' : ' disabled') + '></label>';
    });
    html += '</div>';
    html += '<div class="av-foot"><button type="button" class="tbtn" id="av-test"' + (on ? '' : ' disabled') + '>Mandar un aviso de prueba</button>' +
      '<span class="av-msg" role="status"></span></div>';
    box.innerHTML = html;
  }

  async function onChange(e) {
    const inp = e.target;
    if (inp.id === 'av-on') {
      if (busy) return;
      busy = true;
      const want = inp.checked;
      setMsg(want ? 'Activando…' : 'Desactivando…');
      try {
        if (want) await enable(); else await disable();
        await render();
        setMsg(want ? 'Listo, avisos activados.' : 'Avisos desactivados en este celular.');
      } catch (err) {
        inp.checked = !want;
        setMsg(err && err.message === 'permiso' ? 'Hace falta permitir las notificaciones.' : 'No se pudo. Revisá la conexión y probá de nuevo.');
        console.error(err);
      } finally { busy = false; }
      return;
    }
    if (inp.dataset && inp.dataset.k) {
      const p = loadPrefs();
      p[inp.dataset.k] = inp.checked;
      storePrefs(p);
      try {
        const s = await currentSub();
        if (s) await save(s, p);
        setMsg('Guardado.');
      } catch (err) { setMsg('No se pudo guardar. Probá de nuevo.'); console.error(err); }
    }
  }

  async function onClick(e) {
    if (e.target.id !== 'av-test') return;
    setMsg('Mandando…');
    const { data, error } = await client.functions.invoke('weather-alerts', { body: { prueba: true } });
    setMsg(error || !data || !data.sent ? 'No llegó a salir. Probá desactivar y activar de nuevo.' : 'Enviado: debería llegar en unos segundos.');
  }

  // Trae las preferencias guardadas en el servidor para este celular (una vez por página).
  let synced = false;
  function init(c) {
    if (c) client = c;
    if (synced || !client || !(window.ClimaPrivado && window.ClimaPrivado.allowed())) return;
    synced = true;
    currentSub().then(async (s) => {
      if (!s) return;
      const { data } = await client.from('push_subscriptions').select('prefs').eq('endpoint', s.endpoint).maybeSingle();
      if (data && data.prefs) { storePrefs(Object.assign({}, DEFAULTS, data.prefs)); if (box && !box.hidden) render(); }
    }).catch(() => {});
  }

  window.ClimaAvisos = { init, montar };
})();
