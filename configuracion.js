// Configuración: cuenta (entrar, crear cuenta, cambiar u olvidé mi clave, salir), estación (ver estaciones.js) y tarjetas
// (orden y cuáles se muestran). Agrega un botón con engranaje en la barra de cada tarjeta.
// Las tarjetas se recuerdan en este dispositivo (localStorage) y, con sesión iniciada,
// también en la cuenta (tabla user_settings de Supabase, cada uno ve solo la suya).
// Se carga antes de comun.js, que usa ClimaAjustes.aplicar() para armar la lista.
(() => {
  'use strict';
  const KEY = 'climaTarjetas';
  const FIJA = 'station'; // la Estación es la pantalla de inicio: siempre primera y visible

  // ---------- Preferencias de tarjetas ----------
  function limpiar(p) {
    const lista = (v) => Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 40) : [];
    return { orden: lista(p && p.orden), ocultas: lista(p && p.ocultas) };
  }
  function leer() {
    try { return limpiar(JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { return limpiar({}); }
  }
  const vacio = (p) => !p.orden.length && !p.ocultas.length;
  const igual = (a, b) => JSON.stringify(limpiar(a)) === JSON.stringify(limpiar(b));
  function escribirLocal(p) {
    try { vacio(p) ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, JSON.stringify(limpiar(p))); }
    catch (e) { /* sin localStorage */ }
    window.dispatchEvent(new CustomEvent('clima-tarjetas'));
  }
  // Ordena según la preferencia; las tarjetas nuevas (que no están en el orden guardado)
  // quedan en su lugar de siempre, detrás de la anterior en la lista original.
  function ordenadas(todas, p) {
    const ids = todas.map(t => t.id);
    const orden = p.orden.filter((id, i) => ids.includes(id) && p.orden.indexOf(id) === i && id !== FIJA);
    ids.forEach((id, i) => {
      if (id === FIJA || orden.includes(id)) return;
      const prev = ids.slice(0, i).reverse().find(x => orden.includes(x));
      orden.splice(prev ? orden.indexOf(prev) + 1 : 0, 0, id);
    });
    return [FIJA, ...orden].map(id => todas.find(t => t.id === id)).filter(Boolean);
  }
  // Usada por comun.js. 'estoy' dice si la tarjeta es la que está abierta: esa no se
  // saca de la lista aunque esté oculta, para que los puntitos tengan sentido.
  function aplicar(todas, estoy) {
    const p = leer();
    return ordenadas(todas, p).filter(t => t.id === FIJA || !p.ocultas.includes(t.id) || (estoy && estoy(t)));
  }
  window.ClimaAjustes = { leer, aplicar };

  // ---------- Supabase ----------
  let client = null;
  if (window.supabase && typeof SUPABASE_URL !== 'undefined') {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  let session = null, recovering = false, saveTimer = null;

  async function traerDeLaCuenta() {
    if (!client || !session) return;
    const { data, error } = await client.from('user_settings').select('cards, station_id').eq('user_id', session.user.id).maybeSingle();
    if (error) return; // sin red: queda lo del dispositivo
    // Estación elegida: manda la de la cuenta; si la cuenta no tiene, se sube la del dispositivo.
    if (est()) {
      const localEst = est().elegida();
      if (data && data.station_id) { if (data.station_id !== localEst) est().elegir(data.station_id, true); }
      else if (localEst) await client.from('user_settings').upsert({ user_id: session.user.id, station_id: localEst, updated_at: new Date().toISOString() });
    }
    const local = leer();
    if (data && data.cards) {
      if (!igual(data.cards, local)) { escribirLocal(data.cards); pintarTarjetas(); }
    } else if (!vacio(local)) {
      guardarEnLaCuenta(local);
    }
  }
  async function guardarEnLaCuenta(p) {
    if (!client || !session) return;
    await client.from('user_settings').upsert({ user_id: session.user.id, cards: limpiar(p), updated_at: new Date().toISOString() });
  }
  function guardar(p) {
    escribirLocal(p);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => guardarEnLaCuenta(p), 500);
    pintarNota();
  }

  // ---------- Botón y cuadro ----------
  const actions = document.querySelector('.toolbar-actions');
  if (!actions) return;
  const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tbtn icon-btn cfg-btn';
  btn.setAttribute('aria-label', 'Cuenta y configuración');
  btn.title = 'Cuenta y configuración';
  btn.innerHTML = GEAR + '<span class="cfg-badge" hidden></span>';
  actions.prepend(btn);

  const dlg = document.createElement('dialog');
  dlg.className = 'info cfg-dlg';
  dlg.innerHTML =
    '<form method="dialog"><button class="info-close" aria-label="Cerrar">×</button></form>' +
    '<h2>Configuración</h2>' +
    '<section class="cfg-sec" id="cfg-cuenta"></section>' +
    '<section class="cfg-sec" id="cfg-estacion" hidden></section>' +
    '<section class="cfg-sec" id="cfg-avisos" hidden></section>' +
    '<section class="cfg-sec" id="cfg-eventos" hidden></section>' +
    '<section class="cfg-sec" id="cfg-stats" hidden></section>' +
    '<section class="cfg-sec">' +
      '<h3>Tarjetas</h3>' +
      '<p class="cfg-hint">Prendé o apagá las que querés ver. Para cambiar el orden, arrastrá desde las rayitas o usá las flechas. Las pestañas siguen ese orden: cada una aparece donde está su primera tarjeta.</p>' +
      '<ol class="cfg-list" id="cfg-list"></ol>' +
      '<div class="cfg-foot"><span class="cfg-note" id="cfg-note"></span><button type="button" class="cfg-link" id="cfg-reset">Restablecer</button></div>' +
    '</section>';
  document.body.appendChild(dlg);
  const $ = (id) => dlg.querySelector('#' + id);
  btn.addEventListener('click', () => abrir());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const est = () => window.ClimaEstaciones;
  function pintarEstacion() { if (est() && client) est().montar($('cfg-estacion'), { client, session }); }
  function pintarAvisos() { if (window.ClimaAvisos && client) window.ClimaAvisos.montar($('cfg-avisos'), { client, session }); }
  function pintarEventos() { if (window.ClimaEventos) window.ClimaEventos.montar($('cfg-eventos')); }
  function pintarStats() { if (window.ClimaEstadisticas && client) window.ClimaEstadisticas.montar($('cfg-stats'), { client, session }); }
  function abrir(foco) {
    pintarCuenta(); pintarEstacion(); pintarAvisos(); pintarEventos(); pintarStats(); pintarTarjetas();
    if (!dlg.open) dlg.showModal();
    const f = foco && dlg.querySelector(foco);
    if (f) f.focus();
  }

  // ---------- Lista de tarjetas ----------
  const todas = () => (window.ClimaTarjetas ? window.ClimaTarjetas.todas() : []);
  const puedePrivado = () => !!(window.ClimaPrivado && window.ClimaPrivado.allowed());
  const visibles = () => todas().filter(t => !t.privado || puedePrivado());
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function pintarNota() {
    $('cfg-note').textContent = session ? 'Se guarda en tu cuenta.' : 'Se guarda en este dispositivo.';
  }
  function pintarTarjetas() {
    if (!dlg.open && !dlg.isConnected) return;
    const p = leer();
    const lista = ordenadas(visibles(), p);
    $('cfg-list').innerHTML = lista.map((t, i) => {
      const fija = t.id === FIJA;
      const on = fija || !p.ocultas.includes(t.id);
      return '<li class="cfg-row' + (on ? '' : ' off') + '" data-id="' + esc(t.id) + '">' +
        '<span class="cfg-grip' + (fija ? ' fija' : '') + '" aria-hidden="true"></span>' +
        '<span class="cfg-name">' + esc(t.name) + (fija ? '<small>Inicio · siempre primera</small>' :
          '<small>' + esc(t.id === 'smn' ? 'Franja arriba si hay alerta' : 'Pestaña ' + (t.pestana || '')) + (t.privado ? ' · privada' : '') + '</small>') + '</span>' +
        (fija ? '' :
          '<button type="button" class="cfg-arrow" data-mv="-1" aria-label="Subir ' + esc(t.name) + '"' + (i <= 1 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="cfg-arrow" data-mv="1" aria-label="Bajar ' + esc(t.name) + '"' + (i === lista.length - 1 ? ' disabled' : '') + '>↓</button>') +
        '<label class="cfg-switch"><input type="checkbox"' + (on ? ' checked' : '') + (fija ? ' disabled' : '') +
          ' aria-label="Mostrar ' + esc(t.name) + '"><span></span></label>' +
        '</li>';
    }).join('');
    pintarNota();
  }
  // El orden guardado incluye todas las tarjetas (también la privada si no se ve ahora).
  function ordenActual(idsVisibles) {
    const todasIds = ordenadas(todas(), leer()).map(t => t.id).filter(id => id !== FIJA);
    const resto = todasIds.filter(id => !idsVisibles.includes(id));
    // Las que no se ven (privada sin permiso) mantienen su lugar relativo.
    const out = idsVisibles.filter(id => id !== FIJA);
    resto.forEach(id => {
      const i = todasIds.indexOf(id);
      const prev = todasIds.slice(0, i).reverse().find(x => out.includes(x));
      out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, id);
    });
    return out;
  }
  function idsEnPantalla() { return [...$('cfg-list').children].map(li => li.dataset.id); }

  $('cfg-list').addEventListener('change', (e) => {
    const li = e.target.closest('.cfg-row');
    if (!li) return;
    const p = leer();
    const set = new Set(p.ocultas);
    e.target.checked ? set.delete(li.dataset.id) : set.add(li.dataset.id);
    guardar({ orden: p.orden, ocultas: [...set] });
    li.classList.toggle('off', !e.target.checked);
  });
  $('cfg-list').addEventListener('click', (e) => {
    const b = e.target.closest('.cfg-arrow');
    if (!b) return;
    const ids = idsEnPantalla();
    const i = ids.indexOf(b.closest('.cfg-row').dataset.id), j = i + +b.dataset.mv;
    if (j < 1 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    guardar({ orden: ordenActual(ids), ocultas: leer().ocultas });
    pintarTarjetas();
    const again = $('cfg-list').querySelector('[data-id="' + ids[j] + '"] .cfg-arrow[data-mv="' + b.dataset.mv + '"]');
    if (again && !again.disabled) again.focus();
  });
  $('cfg-reset').addEventListener('click', () => { guardar({ orden: [], ocultas: [] }); pintarTarjetas(); });

  // Arrastrar desde las rayitas.
  let drag = null;
  $('cfg-list').addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.cfg-grip');
    if (!grip || grip.classList.contains('fija')) return;
    e.preventDefault();
    const li = grip.closest('.cfg-row');
    drag = { li, id: e.pointerId };
    li.classList.add('drag');
    grip.setPointerCapture(e.pointerId);
  });
  $('cfg-list').addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const list = $('cfg-list');
    const rows = [...list.children].filter(r => r !== drag.li);
    let before = null;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      if (e.clientY < b.top + b.height / 2) { before = r; break; }
    }
    // Nunca por encima de la Estación.
    if (before === list.firstElementChild) before = list.children[1] === drag.li ? list.children[2] : list.children[1];
    if (before !== drag.li.nextElementSibling || !before) list.insertBefore(drag.li, before);
  });
  function soltar(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag.li.classList.remove('drag');
    drag = null;
    guardar({ orden: ordenActual(idsEnPantalla()), ocultas: leer().ocultas });
    pintarTarjetas();
  }
  $('cfg-list').addEventListener('pointerup', soltar);
  $('cfg-list').addEventListener('pointercancel', soltar);

  // ---------- Cuenta ----------
  const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  const pw = (id, ac, texto = 'Contraseña') => '<span class="cfg-pw"><input id="' + id + '" type="password" required' + (ac === 'new-password' ? ' minlength="6"' : '') +
    ' autocomplete="' + ac + '" placeholder="' + texto + '" aria-label="' + texto + '">' +
    '<button type="button" class="cfg-eye" aria-label="Mostrar contraseña" aria-pressed="false">' + EYE + '</button></span>';
  let modo = 'entrar';
  let cambiando = false; // con sesión: está abierto el formulario para cambiar la contraseña
  const volverA = () => location.href.split('#')[0].split('?')[0];

  function pintarCuenta() {
    const box = $('cfg-cuenta');
    if (!client) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    if (recovering) {
      box.innerHTML = '<h3>Nueva contraseña</h3>' +
        '<form class="cfg-form" id="cfg-f-rec">' + pw('cfg-r-pw', 'new-password') +
        '<button class="tbtn primary" type="submit">Guardar</button><p class="cfg-msg" id="cfg-msg"></p></form>';
    } else if (session && cambiando) {
      // El email va oculto para que el administrador de contraseñas sepa qué cuenta actualizar.
      box.innerHTML = '<h3>Cambiar contraseña</h3>' +
        '<form class="cfg-form" id="cfg-f-cambiar">' +
        '<input type="email" autocomplete="username" value="' + esc(session.user.email || '') + '" readonly hidden>' +
        pw('cfg-p-actual', 'current-password', 'Contraseña actual') +
        pw('cfg-p-nueva', 'new-password', 'Contraseña nueva (mínimo 6)') +
        '<p class="cfg-hint">Al cambiarla se cierra la sesión en tus otros dispositivos.</p>' +
        '<div class="cfg-botones"><button class="tbtn primary" type="submit">Guardar</button>' +
        '<button type="button" class="tbtn" id="cfg-p-cancelar">Cancelar</button></div>' +
        '<p class="cfg-msg" id="cfg-msg" role="status"></p>' +
        '<p class="cfg-alt"><button type="button" class="cfg-link" id="cfg-p-olvide">No me acuerdo de la actual</button></p></form>';
    } else if (session) {
      box.innerHTML = '<h3>Cuenta</h3><div class="cfg-user"><span>Entraste como <b>' + esc(session.user.email || '') + '</b></span>' +
        '<button type="button" class="tbtn" id="cfg-salir">Salir</button></div>' +
        '<p class="cfg-alt"><button type="button" class="cfg-link" id="cfg-cambiar">Cambiar contraseña</button></p>' +
        '<p class="cfg-msg" id="cfg-msg" role="status"></p>';
    } else if (modo === 'crear') {
      box.innerHTML = '<h3>Crear cuenta</h3>' +
        '<form class="cfg-form" id="cfg-f-crear">' +
        '<input id="cfg-c-name" type="text" required maxlength="60" autocomplete="name" placeholder="Nombre">' +
        '<input id="cfg-c-email" type="email" required autocomplete="email" placeholder="Email">' + pw('cfg-c-pw', 'new-password') +
        '<button class="tbtn primary" type="submit">Crear cuenta</button><p class="cfg-msg" id="cfg-msg"></p>' +
        '<p class="cfg-alt">¿Ya tenés cuenta? <button type="button" class="cfg-link" data-modo="entrar">Entrar</button></p></form>';
    } else {
      box.innerHTML = '<h3>Cuenta</h3>' +
        '<p class="cfg-hint">Iniciá sesión para guardar tus tarjetas en tu cuenta y usarlas en otros dispositivos.</p>' +
        '<form class="cfg-form" id="cfg-f-entrar">' +
        '<input id="cfg-l-email" type="email" required autocomplete="email" placeholder="Email">' + pw('cfg-l-pw', 'current-password') +
        '<button class="tbtn primary" type="submit">Entrar</button><p class="cfg-msg" id="cfg-msg"></p>' +
        '<p class="cfg-alt"><button type="button" class="cfg-link" id="cfg-olvide">¿Olvidaste tu contraseña?</button> · ' +
        '<button type="button" class="cfg-link" data-modo="crear">Crear cuenta</button></p></form>';
    }
  }
  function msg(text, ok) {
    const m = $('cfg-msg');
    if (!m) return;
    m.textContent = text;
    m.classList.toggle('ok', !!ok);
  }

  // Manda el email con el link para elegir otra contraseña.
  async function mandarLink(boton, email, listo) {
    boton.disabled = true;
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: volverA() });
    boton.disabled = false;
    if (error) msg(/rate|seconds/i.test(error.message) ? 'Ya se mandó un email hace poco. Esperá unos minutos y probá de nuevo.' : 'No se pudo mandar el email. Probá de nuevo.');
    else msg(listo, true);
  }
  async function cambiarClave() {
    const actual = $('cfg-p-actual'), nueva = $('cfg-p-nueva').value;
    if (actual.value === nueva) { msg('La nueva tiene que ser distinta de la actual.'); $('cfg-p-nueva').focus(); return; }
    // Volver a entrar comprueba la actual y deja una sesión recién abierta, que Supabase
    // puede exigir para cambiar la contraseña.
    const entrada = await client.auth.signInWithPassword({ email: session.user.email, password: actual.value });
    if (entrada.error) {
      const e = entrada.error;
      msg(e.code === 'invalid_credentials' || /invalid login/i.test(e.message) ? 'La contraseña actual no es correcta.'
        : e.status === 429 ? 'Demasiados intentos. Esperá unos minutos y probá de nuevo.'
        : 'No se pudo cambiar la contraseña. Revisá la conexión y probá de nuevo.');
      if (e.code === 'invalid_credentials') actual.focus();
      return;
    }
    const { error } = await client.auth.updateUser({ password: nueva, current_password: actual.value });
    if (error) {
      msg(error.code === 'same_password' ? 'La nueva tiene que ser distinta de la actual.'
        : error.code === 'weak_password' ? 'Esa contraseña es muy fácil. Probá con una más larga, con letras y números.'
        : 'No se pudo cambiar la contraseña. Probá de nuevo.');
      return;
    }
    cambiando = false;
    pintarCuenta();
    msg('Listo: ya cambiaste la contraseña.', true);
  }
  // Al cerrar el cuadro no queda nada escrito.
  dlg.addEventListener('close', () => { if (cambiando) { cambiando = false; pintarCuenta(); } });

  dlg.addEventListener('click', async (e) => {
    const eye = e.target.closest('.cfg-eye');
    if (eye) {
      const input = eye.previousElementSibling, show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.innerHTML = show ? EYE_OFF : EYE;
      eye.setAttribute('aria-pressed', String(show));
      eye.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
      return;
    }
    const m = e.target.closest('[data-modo]');
    if (m) { modo = m.dataset.modo; pintarCuenta(); const f = dlg.querySelector('#cfg-cuenta input'); if (f) f.focus(); return; }
    if (e.target.id === 'cfg-salir') {
      await client.auth.signOut();
      return;
    }
    if (e.target.id === 'cfg-cambiar') { cambiando = true; pintarCuenta(); $('cfg-p-actual').focus(); return; }
    if (e.target.id === 'cfg-p-cancelar') { cambiando = false; pintarCuenta(); $('cfg-cambiar').focus(); return; }
    if (e.target.id === 'cfg-p-olvide') {
      await mandarLink(e.target, session.user.email, 'Listo: te mandamos un email con un link para elegir una contraseña nueva.');
      return;
    }
    if (e.target.id === 'cfg-olvide') {
      const email = $('cfg-l-email');
      if (!email.value.trim() || !email.checkValidity()) { msg('Escribí tu email arriba y volvé a tocar "¿Olvidaste tu contraseña?".'); email.focus(); return; }
      await mandarLink(e.target, email.value.trim(), 'Listo: si ese email tiene cuenta, te llega un link para elegir una contraseña nueva.');
    }
  });

  dlg.addEventListener('submit', async (e) => {
    const f = e.target;
    if (!f.id || !f.id.startsWith('cfg-f-')) return;
    e.preventDefault();
    const send = f.querySelector('button[type="submit"]');
    send.disabled = true;
    msg('');
    try {
      if (f.id === 'cfg-f-entrar') {
        const { error } = await client.auth.signInWithPassword({ email: $('cfg-l-email').value.trim(), password: $('cfg-l-pw').value });
        if (error) msg(/confirm/i.test(error.message) ? 'Todavía no confirmaste el email: buscá el link que te mandamos.' : 'Email o contraseña incorrectos.');
      } else if (f.id === 'cfg-f-crear') {
        const { error } = await client.auth.signUp({
          email: $('cfg-c-email').value.trim(), password: $('cfg-c-pw').value,
          options: { emailRedirectTo: volverA(), data: { display_name: $('cfg-c-name').value.trim() } },
        });
        if (error) msg(/already/i.test(error.message) ? 'Ese email ya tiene una cuenta.' : 'No se pudo crear la cuenta. Probá de nuevo.');
        else { msg('Listo: te mandamos un email para confirmar la cuenta.', true); [...f.elements].forEach(x => { x.disabled = true; }); return; }
      } else if (f.id === 'cfg-f-cambiar') {
        await cambiarClave();
      } else if (f.id === 'cfg-f-rec') {
        const { error } = await client.auth.updateUser({ password: $('cfg-r-pw').value });
        if (error) msg(/different|same/i.test(error.message) ? 'Tiene que ser distinta de la anterior.' : 'No se pudo guardar. Pedí un link nuevo y probá otra vez.');
        else { recovering = false; pintarCuenta(); }
      }
    } finally { send.disabled = false; }
  });

  function aplicarSesion(s) {
    const antes = session && session.user.id;
    session = s;
    const badge = btn.querySelector('.cfg-badge');
    badge.hidden = !s;
    btn.setAttribute('aria-label', s ? 'Cuenta y configuración (sesión iniciada)' : 'Cuenta y configuración');
    // En los equipos de Fran las visitas se marcan como propias (ver comun.js).
    if (s && s.user.id === '79e5ca14-79bd-4551-9b92-edddac9e434d') {
      try { localStorage.setItem('pluviometro_owner_device', '1'); } catch (e) { /* sin localStorage */ }
    }
    if ((s && s.user.id) !== antes) {
      cambiando = false;
      if (dlg.open) { pintarCuenta(); pintarEstacion(); pintarAvisos(); pintarStats(); pintarTarjetas(); }
      if (s) traerDeLaCuenta();
    }
  }
  if (client) {
    client.auth.getSession().then(({ data }) => aplicarSesion(data.session));
    client.auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') { recovering = true; aplicarSesion(s); abrir('#cfg-r-pw'); return; }
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'INITIAL_SESSION' || ev === 'USER_UPDATED') aplicarSesion(s);
      if ((ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') && window.ClimaPrivado) window.ClimaPrivado.check(client);
    });
  }
  // La tarjeta privada aparece o desaparece según la cuenta: se rearma la lista.
  window.addEventListener('clima-privado', () => {
    if (window.ClimaAvisos && client) window.ClimaAvisos.init(client);
    if (dlg.open) { pintarAvisos(); pintarTarjetas(); }
  });
  // ./?login abre directo el cuadro para entrar (lo usa el Historial).
  if (/[?&]login\b/.test(location.search)) {
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => abrir('#cfg-l-email'), 0);
  }
})();
