// Estaciones: cuál se muestra en la tarjeta Estación (la de Tejas u otra pública o propia,
// elegida en un mapa) y "Mi estación" para cargar una Ecowitt propia.
// Lo dibuja configuracion.js dentro del cuadro de Configuración (sección #cfg-estacion).
// La elegida se recuerda en el dispositivo (localStorage 'climaEstacion') y en la cuenta
// (user_settings.station_id). Vacío = la estación de Tejas.
// Las claves de Ecowitt se mandan una sola vez a la función station-save y no vuelven nunca.
(() => {
  'use strict';
  const KEY = 'climaEstacion';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const elegida = () => { try { return localStorage.getItem(KEY) || null; } catch (e) { return null; } };
  // Solo la tarjeta Estación tiene el pronóstico corto (#fc).
  const esLaEstacion = () => !!document.getElementById('fc');

  // Cambia la estación elegida. Si estamos en la tarjeta Estación, recarga para mostrarla.
  async function elegir(id, desdeLaCuenta) {
    id = id || null;
    if (id === elegida()) return;
    try { id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY); } catch (e) { /* nada */ }
    if (!desdeLaCuenta && ctx && ctx.session) {
      await ctx.client.from('user_settings').upsert({ user_id: ctx.session.user.id, station_id: id, updated_at: new Date().toISOString() });
    }
    if (esLaEstacion()) location.reload();
    else window.dispatchEvent(new CustomEvent('clima-estacion', { detail: { id } }));
  }

  let ctx = null;     // { client, session }
  let box = null;     // la sección dentro del cuadro de Configuración
  let lista = null;   // estaciones visibles: [{ id, name, location_label, lat, lon, is_public, owner }]
  let tejas = null;   // { name, lat, lon, id, owner }: la estación principal (fila builtin de stations)
  let mia = null;     // estación propia (con last_ok_at / last_error)
  let abiertoForm = false, msgText = '', msgOk = false;

  async function cargar() {
    if (!ctx || !ctx.client) return;
    const [st, pr] = await Promise.all([
      ctx.client.from('stations').select('id, owner, name, location_label, lat, lon, is_public, builtin, last_ok_at, last_error').order('name'),
      tejas ? Promise.resolve(null) : ctx.client.from('profiles').select('location_label, lat, lon, is_default').eq('is_default', true).limit(1),
    ]);
    const todas = st.error ? [] : (st.data || []);
    // Respaldo con el perfil, por si todavía no existe la fila principal.
    if (pr && pr.data && pr.data[0]) tejas = { name: 'Tejas · ' + (pr.data[0].location_label || 'Malagueño'), lat: pr.data[0].lat, lon: pr.data[0].lon };
    // La principal (Tejas) es una fila más, pero se muestra con sus datos de siempre (id null).
    const principal = todas.find(s => s.builtin);
    if (principal) tejas = { name: principal.name, lat: principal.lat, lon: principal.lon, id: principal.id, owner: principal.owner };
    lista = todas.filter(s => !s.builtin);
    if (!tejas) tejas = { name: 'Tejas · Malagueño', lat: -31.47, lon: -64.36 };
    mia = ctx.session ? todas.find(s => s.owner === ctx.session.user.id) || null : null;
    // Si la elegida ya no se ve (la hicieron privada o la borraron), vuelve a la de Tejas.
    const e = elegida();
    if (e && !st.error && (!lista.some(s => s.id === e) || (principal && principal.id === e))) elegir(null);
    pintar();
  }

  const hace = (iso) => {
    if (!iso) return 'todavía sin datos';
    const min = Math.round((Date.now() - new Date(iso)) / 60000);
    return min < 2 ? 'hace un momento' : min < 60 ? 'hace ' + min + ' min' : min < 1440 ? 'hace ' + Math.round(min / 60) + ' h' : 'hace ' + Math.round(min / 1440) + ' días';
  };
  function nombreElegida() {
    const e = elegida();
    const s = e && lista && lista.find(x => x.id === e);
    return s ? s.name : (tejas ? tejas.name : 'Tejas');
  }

  function pintar() {
    if (!box) return;
    if (!ctx || !ctx.client) { box.hidden = true; return; }
    box.hidden = false;
    let h = '<h3>Estación</h3>' +
      '<div class="cfg-user"><span>Se muestra <b>' + esc(nombreElegida()) + '</b></span>' +
      '<button type="button" class="tbtn" data-est="mapa">Cambiar</button></div>';
    if (ctx.session) {
      h += '<div class="est-mia">';
      if (mia && mia.builtin) {
        h += '<div class="est-head"><span class="cfg-name">' + esc(mia.name) + '<small>Estación principal · se actualiza cada minuto</small></span></div>' +
          '<p class="cfg-hint">Es la que ve todo el mundo por defecto: siempre pública y no se puede borrar desde acá.</p>' +
          '<p class="cfg-alt"><button type="button" class="cfg-link" data-est="renombrar">Cambiar nombre</button> · ' +
          '<button type="button" class="cfg-link" data-est="lugar">Cambiar ubicación</button></p>';
      } else if (mia) {
        h += '<div class="est-head"><span class="cfg-name">' + esc(mia.name) +
          '<small>' + (mia.last_error ? 'Error: ' + esc(mia.last_error) : 'Último dato ' + hace(mia.last_ok_at)) + '</small></span>' +
          '<label class="cfg-switch" title="Pública"><input type="checkbox" data-est="publica"' + (mia.is_public ? ' checked' : '') + ' aria-label="Que la vean todos"><span></span></label></div>' +
          '<p class="cfg-hint est-pub">' + (mia.is_public ? 'Pública: cualquiera puede elegirla en el mapa.' : 'Privada: solo la ves vos.') + '</p>' +
          (mia.lat == null ? '<p class="cfg-hint">No tiene ubicación, así que no aparece en el mapa. <button type="button" class="cfg-link" data-est="lugar">Marcarla</button></p>' : '') +
          '<p class="cfg-alt">' + (elegida() !== mia.id ? '<button type="button" class="cfg-link" data-est="ver">Mostrar la mía</button> · ' : '') +
          '<button type="button" class="cfg-link" data-est="lugar">Cambiar ubicación</button> · ' +
          '<button type="button" class="cfg-link" data-est="form">Cambiar claves</button> · ' +
          '<button type="button" class="cfg-link est-borrar" data-est="borrar">Borrar</button></p>';
      } else if (!abiertoForm) {
        h += '<p class="cfg-hint">¿Tenés una estación Ecowitt? Cargala y la ves acá.</p>' +
          '<button type="button" class="tbtn" data-est="form">Cargar mi estación</button>';
      }
      if (abiertoForm) {
        h += '<form class="cfg-form est-form" id="est-form">' +
          (mia ? '' : '<input id="est-name" type="text" maxlength="60" placeholder="Nombre (opcional)" autocomplete="off">') +
          '<input id="est-mac" type="text" required maxlength="17" placeholder="MAC de la estación" autocomplete="off" autocapitalize="characters" spellcheck="false">' +
          '<input id="est-app" type="password" required maxlength="64" placeholder="Application Key" autocomplete="off" spellcheck="false">' +
          '<input id="est-api" type="password" required maxlength="64" placeholder="API Key" autocomplete="off" spellcheck="false">' +
          (mia ? '' : '<label class="est-check"><input type="checkbox" id="est-pub"> Que la vean todos (aparece en el mapa)</label>') +
          '<p class="cfg-hint est-help">Las claves se crean en <a href="https://www.ecowitt.net/" target="_blank" rel="noopener">ecowitt.net</a> → tu usuario → <i>Private center</i> → <i>API Keys</i>. La MAC está en <i>Devices</i>. Se prueban con Ecowitt y se guardan cifradas: nadie las puede ver desde la web.</p>' +
          '<div class="est-btns"><button class="tbtn primary" type="submit">Guardar</button>' +
          '<button type="button" class="cfg-link" data-est="cancelar">Cancelar</button></div>' +
          '</form>';
      }
      h += '<p class="cfg-msg' + (msgOk ? ' ok' : '') + '" id="est-msg">' + esc(msgText) + '</p></div>';
    }
    box.innerHTML = h;
  }
  function msg(t, ok) { msgText = t || ''; msgOk = !!ok; const m = box && box.querySelector('#est-msg'); if (m) { m.textContent = msgText; m.classList.toggle('ok', msgOk); } }

  async function guardarClaves(f) {
    const send = f.querySelector('button[type="submit"]');
    send.disabled = true;
    msg('Probando las claves con Ecowitt…', true);
    const body = {
      mac: f.querySelector('#est-mac').value, application_key: f.querySelector('#est-app').value, api_key: f.querySelector('#est-api').value,
    };
    const n = f.querySelector('#est-name'); if (n) body.name = n.value;
    const p = f.querySelector('#est-pub'); if (p) body.is_public = p.checked;
    const { data, error } = await ctx.client.functions.invoke('station-save', { body });
    send.disabled = false;
    let err = data && !data.ok ? data.error : null;
    if (error && !err) {
      try { err = (await error.context.json()).error; } catch (e) { err = 'No se pudo guardar. Probá de nuevo.'; }
    }
    if (err) { msg(err); return; }
    abiertoForm = false;
    msg('¡Listo! Tu estación quedó guardada.', true);
    await cargar();
    if (data.station) elegir(data.station.id);
  }

  async function cambiar(campos) {
    const { error } = await ctx.client.from('stations').update(campos).eq('id', mia.id);
    if (error) msg('No se pudo guardar el cambio.');
    await cargar();
  }

  function onClick(e) {
    const b = e.target.closest('[data-est]');
    if (!b || b.tagName === 'INPUT') return;
    const a = b.dataset.est;
    if (a === 'mapa') abrirMapa();
    if (a === 'form') { abiertoForm = true; msg(''); pintar(); const m = box.querySelector('#est-mac'); if (m) m.focus(); }
    if (a === 'cancelar') { abiertoForm = false; msg(''); pintar(); }
    if (a === 'ver') elegir(mia.id);
    if (a === 'renombrar') {
      const n = (window.prompt('Nombre de la estación', mia.name) || '').trim().slice(0, 60);
      if (n && n !== mia.name) cambiar({ name: n });
    }
    if (a === 'lugar') abrirUbicar();
    if (a === 'borrar') {
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = '¿Seguro? Tocá de nuevo para borrar'; return; }
      ctx.client.from('stations').delete().eq('id', mia.id).then(({ error }) => {
        if (error) { msg('No se pudo borrar.'); return; }
        if (elegida() === mia.id) elegir(null);
        msg('Estación borrada, junto con sus claves.', true);
        cargar();
      });
    }
  }
  function onChange(e) {
    if (e.target.dataset.est === 'publica') cambiar({ is_public: e.target.checked });
  }
  function onSubmit(e) {
    if (e.target.id !== 'est-form') return;
    e.preventDefault();
    guardarClaves(e.target);
  }

  // ---------- Mapa para elegir estación ----------
  let mapDlg = null, map = null, capa = null;
  function cargarLeaflet() {
    if (window.L) return Promise.resolve();
    return new Promise((ok, mal) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.onload = ok; s.onerror = mal;
      document.head.appendChild(s);
    });
  }
  function opciones() {
    const deFran = tejas && ctx.session && tejas.owner === ctx.session.user.id;
    const out = [{ id: null, name: tejas ? tejas.name : 'Tejas', lat: tejas && tejas.lat, lon: tejas && tejas.lon, sub: deFran ? 'Tuya · principal' : 'La principal' }];
    (lista || []).forEach(s => out.push({
      id: s.id, name: s.name, lat: s.lat, lon: s.lon,
      sub: (ctx.session && s.owner === ctx.session.user.id ? 'Tuya' + (s.is_public ? ' · pública' : ' · privada') : (s.location_label || 'Pública')),
    }));
    return out;
  }
  async function abrirMapa() {
    if (!mapDlg) {
      mapDlg = document.createElement('dialog');
      mapDlg.className = 'info est-mapa-dlg';
      mapDlg.innerHTML = '<form method="dialog"><button class="info-close" aria-label="Cerrar">×</button></form>' +
        '<h2>Elegí una estación</h2><div class="est-mapa" id="est-mapa"></div><ul class="est-lista" id="est-lista"></ul>';
      document.body.appendChild(mapDlg);
      mapDlg.addEventListener('click', (e) => {
        if (e.target === mapDlg) { mapDlg.close(); return; }
        const b = e.target.closest('[data-pick]');
        if (b) { const id = b.dataset.pick || null; mapDlg.close(); elegir(id); pintar(); }
      });
    }
    await cargar();
    const ops = opciones(), actual = elegida();
    mapDlg.querySelector('#est-lista').innerHTML = ops.map(o =>
      '<li><button type="button" class="est-op' + ((o.id || null) === actual ? ' on' : '') + '" data-pick="' + esc(o.id || '') + '">' +
      '<span class="cfg-name">' + esc(o.name) + '<small>' + esc(o.sub) + '</small></span>' +
      ((o.id || null) === actual ? '<span class="est-tilde" aria-label="Elegida">✓</span>' : '') + '</button></li>').join('');
    mapDlg.showModal();
    try {
      await cargarLeaflet();
      const el = mapDlg.querySelector('#est-mapa');
      if (!map) {
        map = window.L.map(el, { zoomControl: true, attributionControl: true });
        // Fondo gris oscuro de Esri (no pide clave), con nombres de lugares encima.
        const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
        const attribution = 'Mapa © <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
        window.L.tileLayer(ESRI + 'World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, attribution }).addTo(map);
        window.L.tileLayer(ESRI + 'World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(map);
      }
      if (capa) capa.remove();
      capa = window.L.layerGroup().addTo(map);
      const pts = [];
      ops.filter(o => o.lat != null && o.lon != null).forEach(o => {
        const on = (o.id || null) === actual;
        const mk = window.L.circleMarker([o.lat, o.lon], {
          radius: on ? 10 : 8, color: '#fff', weight: 2, fillColor: on ? '#4fd18b' : '#7cc4ec', fillOpacity: 1,
        }).addTo(capa);
        mk.bindPopup('<b>' + esc(o.name) + '</b><br><button type="button" class="tbtn primary est-pop" data-pick="' + esc(o.id || '') + '">' + (on ? 'Es la que ves' : 'Ver esta') + '</button>');
        pts.push([o.lat, o.lon]);
      });
      setTimeout(() => {
        map.invalidateSize();
        if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 11 });
        else map.setView(pts[0] || [-31.47, -64.36], 9);
      }, 50);
    } catch (e) {
      mapDlg.querySelector('#est-mapa').classList.add('sin');
    }
  }
  // ---------- Cambiar la ubicación de la estación propia ----------
  // Se toca el mapa o se arrastra el punto. Se guarda redondeada a 3 decimales (~100 m),
  // para que el mapa público no muestre la casa exacta.
  const redondear = (v) => Math.round(v * 1000) / 1000;
  let ubDlg = null, ubMap = null, ubMarca = null;
  async function abrirUbicar() {
    if (!mia) return;
    if (!ubDlg) {
      ubDlg = document.createElement('dialog');
      ubDlg.className = 'info est-mapa-dlg';
      ubDlg.innerHTML = '<form method="dialog"><button class="info-close" aria-label="Cerrar">×</button></form>' +
        '<h2>Ubicación de tu estación</h2>' +
        '<p class="cfg-hint">Tocá el mapa o arrastrá el punto hasta donde está la estación. Se guarda redondeada a unos 100 m, para no mostrar tu casa exacta.</p>' +
        '<div class="est-mapa" id="ub-mapa"></div>' +
        '<p class="cfg-msg" id="ub-msg"></p>' +
        '<div class="est-btns ub-btns"><button type="button" class="tbtn primary" id="ub-guardar">Guardar</button>' +
        '<button type="button" class="cfg-link" id="ub-gps">Usar mi ubicación actual</button></div>';
      document.body.appendChild(ubDlg);
      ubDlg.addEventListener('click', (e) => { if (e.target === ubDlg) ubDlg.close(); });
      const ubMsg = (t, ok) => { const m = ubDlg.querySelector('#ub-msg'); m.textContent = t || ''; m.classList.toggle('ok', !!ok); };
      ubDlg.querySelector('#ub-gps').addEventListener('click', () => {
        if (!navigator.geolocation) { ubMsg('Este navegador no da la ubicación.'); return; }
        ubMsg('Buscando tu ubicación…', true);
        navigator.geolocation.getCurrentPosition((pos) => {
          ubMsg('Listo: revisá el punto y tocá Guardar.', true);
          const ll = [pos.coords.latitude, pos.coords.longitude];
          ubMarca.setLatLng(ll); ubMap.setView(ll, 15);
        }, () => ubMsg('No se pudo obtener tu ubicación. Marcala en el mapa.'), { enableHighAccuracy: true, timeout: 10000 });
      });
      ubDlg.querySelector('#ub-guardar').addEventListener('click', async () => {
        const ll = ubMarca.getLatLng();
        await cambiar({ lat: redondear(ll.lat), lon: redondear(ll.lng) });
        ubDlg.close();
        msg('Ubicación guardada.', true); pintar();
      });
    }
    ubDlg.querySelector('#ub-msg').textContent = '';
    ubDlg.showModal();
    try {
      await cargarLeaflet();
      const L = window.L;
      const inicio = mia.lat != null ? [mia.lat, mia.lon] : (tejas && tejas.lat != null ? [tejas.lat, tejas.lon] : [-31.42, -64.18]);
      if (!ubMap) {
        ubMap = L.map(ubDlg.querySelector('#ub-mapa'));
        const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
        L.tileLayer(ESRI + 'World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16,
          attribution: 'Mapa © <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(ubMap);
        L.tileLayer(ESRI + 'World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(ubMap);
        // Al acercarse, foto satelital para ubicar la casa con más detalle.
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { minZoom: 15, maxZoom: 19, opacity: 0.85 }).addTo(ubMap);
        ubMarca = L.marker(inicio, { draggable: true, icon: L.divIcon({ className: 'ub-punto', iconSize: [22, 22] }) }).addTo(ubMap);
        ubMap.on('click', (e) => ubMarca.setLatLng(e.latlng));
      } else {
        ubMarca.setLatLng(inicio);
      }
      setTimeout(() => { ubMap.invalidateSize(); ubMap.setView(inicio, mia.lat != null ? 15 : 10); }, 50);
    } catch (e) {
      ubDlg.querySelector('#ub-mapa').classList.add('sin');
    }
  }

  // Los botones de los globitos del mapa están fuera del flujo normal: se escuchan acá.
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.est-pop[data-pick]');
    if (!b || !mapDlg) return;
    mapDlg.close(); elegir(b.dataset.pick || null); pintar();
  });

  window.ClimaEstaciones = {
    elegida,
    elegir,
    // Lo llama configuracion.js: al abrir el cuadro y cuando cambia la sesión.
    montar(seccion, c) {
      if (box !== seccion) {
        box = seccion;
        box.addEventListener('click', onClick);
        box.addEventListener('change', onChange);
        box.addEventListener('submit', onSubmit);
      }
      ctx = c;
      if (!c.session) { abiertoForm = false; mia = null; }
      pintar();
      cargar();
    },
  };
})();
