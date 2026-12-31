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
  const QUIERE_KEY = 'climaAvisosActivos';   // 'si' o 'no': lo último que se eligió en este celular
  const POSTERGADO_KEY = 'climaAvisosDespues'; // hasta cuándo no mostrar el cartelito ("Ahora no")
  const leer = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const poner = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* nada */ } };

  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  let client = null, busy = false;
  let caida = null; // suscripción de este celular que el servidor ya dio de baja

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

  // La fila de este celular en el servidor, o null si no está. El servidor la borra cuando el
  // celular rechaza un aviso (404/410), y el navegador no se entera: sigue mostrando la
  // suscripción como buena. Sin conexión tira error.
  async function enServidor(sub) {
    const { data, error } = await client.from('push_subscriptions').select('prefs').eq('endpoint', sub.endpoint).maybeSingle();
    if (error) throw error;
    return data;
  }

  async function enable() {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('permiso');
    await suscribir();
  }

  async function suscribir() {
    const reg = await Promise.race([navigator.serviceWorker.ready,
      new Promise((_, no) => setTimeout(() => no(new Error('sin service worker')), 10000))]);
    let sub = await reg.pushManager.getSubscription();
    // Una suscripción que el servidor dio de baja ya no sirve: hay que pedir otra.
    if (sub && !(await enServidor(sub))) { await sub.unsubscribe(); sub = null; }
    if (!sub) {
      // Clave pública del servidor (la privada nunca sale de Supabase).
      const { data, error } = await client.functions.invoke('weather-alerts', { body: { clave: true } });
      if (error || !data || !data.publicKey) throw error || new Error('sin clave');
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) });
    }
    await save(sub, loadPrefs());
    poner(QUIERE_KEY, 'si');
    poner(POSTERGADO_KEY, '0');
    caida = null;
    cerrarCartel();
  }

  async function disable() {
    poner(QUIERE_KEY, 'no');
    const sub = await currentSub();
    if (!sub) return;
    await client.rpc('delete_push_subscription', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  }

  const COMO_PERMITIR = standalone
    ? 'Para permitirlos: ajustes del celular, Aplicaciones, Chaparrón, Notificaciones. Después volvé acá.'
    : 'Para permitirlos: tocá el ícono a la izquierda de la dirección, Permisos, Notificaciones. Después volvé acá.';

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
    const on = !!sub && Notification.permission === 'granted' && sub.endpoint !== caida;
    let html = '<h3>Avisos al celular</h3>';

    if (!supported || (isIOS && !standalone)) {
      box.innerHTML = html + '<p class="av-p">' + (isIOS
        ? 'En iPhone los avisos funcionan solo con la app instalada: tocá Compartir y después “Agregar a inicio”. Abrila desde ese ícono y volvé acá.'
        : 'Este navegador no permite avisos. Probá con Chrome en el celular.') + '</p>';
      return;
    }
    if (Notification.permission === 'denied') {
      box.innerHTML = html + '<p class="av-p">Los avisos están bloqueados para esta página. ' + COMO_PERMITIR + '</p>';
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
    if (!error && data && data.sent) { setMsg('Enviado: debería llegar en unos segundos.'); return; }
    // Si el celular lo rechazó, el servidor ya lo dio de baja y el interruptor queda apagado.
    const s = await currentSub().catch(() => null);
    if (s && await enServidor(s).then(f => !f, () => false)) { caida = s.endpoint; await render(); }
    setMsg(caida ? 'Este celular ya no los recibía. Prendé los avisos de nuevo y volvé a probar.' : 'No llegó a salir. Probá de nuevo en un rato.');
  }

  // ---------- Cartelito cuando los avisos dejaron de andar ----------
  let cartel = null;
  function cerrarCartel() { if (cartel) { cartel.remove(); cartel = null; } }
  function mostrarCartel(texto, boton) {
    cerrarCartel();
    cartel = document.createElement('div');
    cartel.className = 'av-cartel';
    cartel.setAttribute('role', 'status');
    cartel.innerHTML = '<p></p>' + (boton ? '<div><button type="button" class="tbtn" data-no>Ahora no</button>' +
      '<button type="button" class="tbtn primary" data-si></button></div>' : '');
    cartel.querySelector('p').textContent = texto;
    if (boton) {
      cartel.querySelector('[data-si]').textContent = boton;
      cartel.querySelector('[data-no]').addEventListener('click', () => {
        poner(POSTERGADO_KEY, String(Date.now() + 3 * 864e5));
        cerrarCartel();
      });
      cartel.querySelector('[data-si]').addEventListener('click', reactivar);
    }
    document.body.appendChild(cartel);
    if (!boton) { const c = cartel; setTimeout(() => { if (cartel === c) cerrarCartel(); }, 8000); }
  }

  async function reactivar(e) {
    if (busy) return;
    busy = true;
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Reactivando…';
    try {
      await enable();
      mostrarCartel('Listo, este celular vuelve a recibir los avisos.');
      if (box && !box.hidden) render();
    } catch (err) {
      console.error(err);
      if (Notification.permission === 'denied') mostrarCartel('Los avisos están bloqueados en este celular. ' + COMO_PERMITIR, 'Ya los permití');
      else if (err && err.message === 'permiso') mostrarCartel('Para recibir los avisos hace falta permitir las notificaciones.', 'Reactivar');
      else mostrarCartel('No se pudieron reactivar los avisos. Revisá la conexión.', 'Probar de nuevo');
    } finally { busy = false; }
  }

  // Compara lo que se eligió en este celular con lo que hay de verdad (permiso del navegador,
  // suscripción y fila en el servidor). Si se cortó y el permiso sigue, se arregla solo.
  let ultima = 0, revisando = false;
  async function revisar() {
    if (busy || revisando || !supported || !client || !(window.ClimaPrivado && window.ClimaPrivado.allowed())) return;
    if (!cartel && Date.now() - ultima < 10 * 60e3) return;
    revisando = true;
    try {
      const { data: { session } } = await client.auth.getSession();
      if (!session) return;
      const permiso = Notification.permission;
      const sub = await currentSub();
      const fila = sub ? await enServidor(sub) : null; // sin conexión sale por el catch y no se toca nada
      ultima = Date.now();
      if (fila && permiso === 'granted') {
        caida = null;
        poner(QUIERE_KEY, 'si');
        cerrarCartel();
        if (fila.prefs) { storePrefs(Object.assign({}, DEFAULTS, fila.prefs)); if (box && !box.hidden) render(); }
        return;
      }
      caida = sub && !fila ? sub.endpoint : null;
      // En los celulares de antes de esta marca, tener preferencias guardadas indica que los usaba.
      const quiere = leer(QUIERE_KEY);
      if (quiere === 'no' || !(quiere === 'si' || sub || leer(PREFS_KEY))) return;
      if (permiso === 'granted' && (quiere === 'si' || sub)) {
        const arreglado = await suscribir().then(() => true, (err) => { console.error(err); return false; });
        if (arreglado) {
          mostrarCartel('Los avisos se habían cortado en este celular. Ya están andando de nuevo.');
          if (box && !box.hidden) render();
          return;
        }
      }
      if (cartel || Date.now() < Number(leer(POSTERGADO_KEY) || 0)) return;
      if (permiso === 'denied') mostrarCartel('Este celular dejó de recibir los avisos porque están bloqueados. ' + COMO_PERMITIR, 'Ya los permití');
      else mostrarCartel('Este celular dejó de recibir los avisos del clima.', 'Reactivar');
    } catch (err) { console.error(err); } finally { revisando = false; }
  }

  // La llama cada página con su cliente. La app puede quedar abierta por días: se revisa también al volver.
  let iniciado = false;
  function init(c) {
    if (c) client = c;
    if (!iniciado) {
      iniciado = true;
      document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar(); });
    }
    revisar();
  }

  window.ClimaAvisos = { init, montar };
})();
