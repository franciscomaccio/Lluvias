(() => {
  'use strict';

  // Tarjeta "Alertas del SMN": avisos oficiales vigentes que tocan la provincia de Córdoba.
  // Los carga la Edge Function smn-alerts-sync (feed CAP del SMN) en smn_alerts cada 10 minutos.
  const TZ = 'America/Argentina/Cordoba';
  // Punto de referencia: la estación elegida en Configuración (por defecto, la de Tejas).
  const TEJAS = { name: 'la estación', short: 'la estación', lon: -64.312, lat: -31.438, tejas: true };
  let HOME = TEJAS;
  const CITIES = [
    { name: 'Cruz del Eje', lon: -64.80, lat: -30.72 },
    { name: 'Villa María', lon: -63.24, lat: -32.41 },
    { name: 'Río Cuarto', lon: -64.35, lat: -33.13 },
    { name: 'Laboulaye', lon: -63.39, lat: -34.13 },
  ];
  // Niveles del Sistema de Alerta Temprana del SMN.
  const LEVELS = {
    rojo: { rank: 3, name: 'Roja', word: 'Rojo', hint: 'Seguí las indicaciones', color: '#e5483b' },
    naranja: { rank: 2, name: 'Naranja', word: 'Naranja', hint: 'Preparate', color: '#f28a3c' },
    amarillo: { rank: 1, name: 'Amarilla', word: 'Amarillo', hint: 'Informate', color: '#f5c542' },
    verde: { rank: 0, name: 'Sin alertas', word: 'Verde', hint: 'Tranquilidad', color: '#4cc38a' },
  };
  const OTHER = { rank: 0.5, name: 'Aviso', word: 'Aviso', hint: '', color: '#8fb3c9' }; // sin color informado
  const levelOf = (a) => LEVELS[a.level] || OTHER;

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const $ = (id) => document.getElementById(id);
  const OUTLINE = window.CORDOBA_OUTLINE;

  // ---------- Escalado de la tarjeta 1080×1920 ----------
  const stage = $('stage');
  const card = $('card');
  function fit() {
    const w = stage.getBoundingClientRect().width;
    card.style.transform = 'scale(' + (w / 1080) + ')';
  }
  new ResizeObserver(fit).observe(stage);

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const ymd = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
  const hhmm = (d) => d.toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  // "hoy 21 h", "mañana 06:30 h", "jueves 9 15 h"
  function when(s) {
    if (!s) return '';
    const d = new Date(s);
    const days = Math.round((Date.parse(ymd(d)) - Date.parse(ymd(new Date()))) / 86400000);
    const day = days === 0 ? 'hoy' : days === 1 ? 'mañana' : days === -1 ? 'ayer'
      : d.toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric' });
    const t = hhmm(d);
    return day + ' a las ' + (t.endsWith(':00') ? String(Number(t.slice(0, 2))) : t) + ' h';
  }
  function span(a) {
    const now = Date.now();
    const started = !a.onset || Date.parse(a.onset) <= now;
    if (started && a.expires) return 'Vigente hasta ' + when(a.expires);
    if (!started && a.expires) return 'Desde ' + when(a.onset) + ' hasta ' + when(a.expires);
    if (!started) return 'Desde ' + when(a.onset);
    return 'Vigente';
  }

  // ---------- Proyección del mapa ----------
  const B = { w: -65.85, e: -61.70, n: -29.42, s: -35.08 };
  const KX = Math.cos(32.25 * Math.PI / 180);
  const MAP_H = 640;
  const MAP_W = Math.round(MAP_H * ((B.e - B.w) * KX) / (B.n - B.s));
  const px = (lon) => (lon - B.w) / (B.e - B.w) * MAP_W;
  const py = (lat) => (B.n - lat) / (B.n - B.s) * MAP_H;
  const outlinePath = 'M' + OUTLINE.map(p => px(p[0]).toFixed(1) + ' ' + py(p[1]).toFixed(1)).join(' L') + ' Z';
  // Los polígonos CAP vienen como [lat, lon].
  const polyPath = (poly) => 'M' + poly.map(p => px(p[1]).toFixed(1) + ' ' + py(p[0]).toFixed(1)).join(' L') + ' Z';

  // ---------- Datos ----------
  let alerts = [], sync = null, loaded = false;

  // Nombre corto de una estación: "Estación Fran - Malagueño, Córdoba, AR" → "Estación Fran".
  const corto = (n) => String(n || '').split(' - ')[0].trim();
  const conNombre = (o, n) => (n = corto(n)) ? Object.assign({}, o, { name: n, short: n.length > 18 ? n.slice(0, 17) + '…' : n }) : o;
  async function station() {
    let id = null;
    try { id = localStorage.getItem('climaEstacion'); } catch (e) { /* sin localStorage */ }
    let q = client.from('stations').select('id, name, location_label, lat, lon, builtin');
    q = id ? q.eq('id', id) : q.eq('builtin', true);
    const { data } = await q.maybeSingle();
    // La principal: su nombre, con la ubicación y la lógica de siempre.
    if (!data || data.builtin || data.lat == null || data.lon == null) return conNombre(TEJAS, data && data.builtin ? data.name : null);
    return conNombre({ lat: +data.lat, lon: +data.lon, tejas: false }, data.name || 'Tu estación');
  }
  // ¿La alerta alcanza a la estación elegida? Para Tejas lo decide la función (también mira las zonas
  // sin polígono); para otra estación, si su punto cae dentro de algún polígono de la alerta.
  const alcanza = (a) => HOME.tejas ? a.local : (a.polygons || []).some(p => insidePoly(HOME, p));
  function insidePoly(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if ((yi > pt.lat) !== (yj > pt.lat) && pt.lon < (xj - xi) * (pt.lat - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  const enCordoba = () => HOME.lat >= B.s && HOME.lat <= B.n && HOME.lon >= B.w && HOME.lon <= B.e;

  async function load() {
    const [a, s, h] = await Promise.all([
      client.from('smn_alerts').select('*').limit(100),
      client.from('smn_sync').select('checked_at, ok, error, count').eq('id', 1).maybeSingle(),
      station().catch(() => TEJAS),
    ]);
    HOME = h;
    if (a.error) { setStatus('No se pudieron leer las alertas.'); return; }
    const now = Date.now();
    alerts = (a.data || []).filter(x => !x.expires || Date.parse(x.expires) > now)
      .map(x => Object.assign(x, { local: alcanza(x) }))
      .sort((x, y) => (y.local - x.local) || (levelOf(y).rank - levelOf(x).rank) ||
        (Date.parse(x.onset || 0) - Date.parse(y.onset || 0)));
    sync = s.data || null;
    loaded = true;
    setStatus('');
    render();
  }

  // ---------- Render ----------
  function render() {
    if (!loaded) return;
    const local = alerts.filter(a => a.local);
    const top = local.reduce((m, a) => levelOf(a).rank > levelOf(m).rank ? a : m, local[0]);
    const lv = top ? levelOf(top) : LEVELS.verde;

    $('c-date').textContent = cap(new Date().toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''));
    const checked = sync && sync.checked_at ? new Date(sync.checked_at) : null;
    const ageMin = checked ? (Date.now() - checked) / 60000 : 1e9;
    $('c-upd').classList.toggle('stale', ageMin > 40 || (sync && !sync.ok));
    $('c-age').textContent = checked ? 'consultado ' + hhmm(checked) + ' h' : 'sin consultar';

    // Héroe: el nivel más alto que alcanza a Tejas del Sur.
    $('h-label').textContent = (top ? 'Alerta en ' : 'En ') + HOME.name;
    const main = $('v-level');
    main.textContent = top ? (top.level ? lv.name : top.event) : LEVELS.verde.name;
    main.style.color = lv.color;
    main.classList.toggle('long', main.textContent.length > 9);
    card.style.setProperty('--a-color', lv.color);
    if (top) {
      const events = [...new Set(local.map(a => a.event))];
      $('v-l1').innerHTML = '<b>' + esc(events.join(' · ')) + '</b> · ' + esc(span(top).replace(/^V/, 'v'));
    } else {
      const n = alerts.length;
      $('v-l1').innerHTML = !enCordoba()
        ? 'Tu estación está fuera de Córdoba: esta tarjeta solo mira <b>Córdoba</b>' + (n ? ' (' + n + (n === 1 ? ' alerta)' : ' alertas)') : '')
        : n
          ? 'Hay <b>' + n + (n === 1 ? ' alerta' : ' alertas') + '</b> en otras zonas de Córdoba'
          : 'No hay alertas vigentes en <b>Córdoba</b>';
    }

    // Mapa: polígonos de cada alerta, de menor a mayor nivel (el más grave queda arriba).
    const byLevel = alerts.slice().sort((x, y) => levelOf(x).rank - levelOf(y).rank);
    const shapes = byLevel.map(a => (a.polygons || []).map(p =>
      '<path d="' + polyPath(p) + '" fill="' + levelOf(a).color + '" fill-opacity=".62" stroke="' + levelOf(a).color + '" stroke-width="3" stroke-linejoin="round"/>').join('')).join('');
    // Alertas que no traen polígono pero alcanzan a Tejas: se pinta un halo alrededor de casa.
    const noPoly = enCordoba() ? local.filter(a => !(a.polygons || []).length) : [];
    const halo = noPoly.length
      ? '<circle cx="' + px(HOME.lon).toFixed(1) + '" cy="' + py(HOME.lat).toFixed(1) + '" r="70" fill="' + lv.color + '" fill-opacity=".45"/>' : '';
    const city = (c, home) => {
      if (home && !enCordoba()) return '';
      const x = px(c.lon), y = py(c.lat);
      const right = x < MAP_W - 150;
      return (home
        ? '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="12" fill="none" stroke="#fff" stroke-width="4"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5" fill="#fff"/>'
        : '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5" fill="rgba(8,14,20,.8)"/>') +
        '<text x="' + (x + (right ? 20 : -20)).toFixed(1) + '" y="' + (y + 9).toFixed(1) + '" text-anchor="' + (right ? 'start' : 'end') + '" class="a-city' + (home ? ' home' : '') + '">' + esc(home ? c.short : c.name) + '</text>';
    };
    $('map').innerHTML = '<svg viewBox="0 0 ' + MAP_W + ' ' + MAP_H + '" width="' + MAP_W + '" height="' + MAP_H + '" role="img" aria-label="Mapa de alertas en Córdoba">' +
      '<defs><clipPath id="prov"><path d="' + outlinePath + '"/></clipPath>' +
      '<filter id="shadow" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="10" stdDeviation="18" flood-color="#000" flood-opacity=".5"/></filter></defs>' +
      '<path d="' + outlinePath + '" fill="' + (alerts.length ? '#16232d' : 'rgba(76,195,138,.18)') + '" filter="url(#shadow)"/>' +
      '<g clip-path="url(#prov)">' + shapes + halo + '</g>' +
      '<path d="' + outlinePath + '" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="3" stroke-linejoin="round"/>' +
      CITIES.filter(c => !enCordoba() || Math.hypot(c.lat - HOME.lat, c.lon - HOME.lon) > 0.4).map(c => city(c, false)).join('') + city(HOME, true) + '</svg>';

    // Leyenda: los cuatro niveles, con el de Tejas resaltado y cuántas alertas hay de cada uno.
    $('legend').innerHTML = ['rojo', 'naranja', 'amarillo', 'verde'].map(k => {
      const L = LEVELS[k];
      const n = k === 'verde' ? 0 : alerts.filter(a => a.level === k).length;
      return '<div class="a-row' + (L === lv ? ' on' : '') + '"><span class="a-sw" style="background:' + L.color + '"></span>' +
        '<span class="a-name">' + L.word + '<small>' + L.hint + '</small></span>' +
        (n ? '<span class="a-n">' + n + '</span>' : '') + '</div>';
    }).join('');

    // Lista: hasta 2 alertas (primero las de Tejas). Tocar una abre el texto completo.
    const MAX = 2;
    const list = alerts.slice(0, MAX).map((a, i) => {
      const L = levelOf(a);
      return '<button type="button" class="a-item" data-i="' + i + '" style="--c:' + L.color + '">' +
        '<div class="a-top"><span class="a-ev">' + esc(a.event) + '</span>' +
        '<span class="a-lv">' + (a.level ? 'Alerta ' + L.name.toLowerCase() : 'Aviso') + '</span></div>' +
        '<div class="a-when">' + esc(span(a)) + (a.local ? ' · <b>incluye ' + esc(HOME.short) + '</b>' : '') + '</div>' +
        (a.areas ? '<div class="a-areas">' + esc(a.areas) + '</div>' : '') +
        (a.description ? '<div class="a-desc">' + esc(a.description) + '</div>' : '') +
        '</button>';
    }).join('');
    const more = alerts.length > MAX ? '<button type="button" class="a-more" data-all="1">' + (alerts.length - MAX === 1 ? 'y 1 alerta más' : 'y ' + (alerts.length - MAX) + ' alertas más') + ' en Córdoba<span class="no-captura"> · tocá para ver</span></button>' : '';
    const empty = '<div class="a-item a-calm"><div class="a-top"><span class="a-ev">Todo tranquilo</span></div>' +
      '<div class="a-desc">El Servicio Meteorológico Nacional no tiene alertas vigentes para la provincia de Córdoba. ' +
      'Se vuelve a consultar cada 10 minutos.</div></div>';
    $('list').innerHTML = alerts.length ? list + more : empty;
    card.classList.toggle('calma', !alerts.length);
  }

  // ---------- Detalle ----------
  const dlg = $('dlg');
  $('list').addEventListener('click', (e) => {
    if (e.target.closest('.a-more')) {
      $('dlg-body').innerHTML = '<h2>Alertas en Córdoba</h2>' + alerts.map((a, i) =>
        '<p><button type="button" class="a-link" data-i="' + i + '" style="color:' + levelOf(a).color + '">' + esc(a.event) +
        (a.level ? ' · alerta ' + levelOf(a).name.toLowerCase() : '') + '</button><br>' + esc(span(a)) +
        (a.local ? ' · <b>incluye ' + esc(HOME.short) + '</b>' : '') + (a.areas ? '<br><small>' + esc(a.areas) + '</small>' : '') + '</p>').join('');
      dlg.showModal();
      return;
    }
    const b = e.target.closest('.a-item[data-i]');
    if (b) showAlert(alerts[+b.dataset.i]);
  });
  $('dlg-body').addEventListener('click', (e) => {
    const b = e.target.closest('.a-link');
    if (b) { dlg.close(); showAlert(alerts[+b.dataset.i]); }
  });
  function showAlert(a) {
    const L = levelOf(a);
    $('dlg-body').innerHTML =
      '<h2 style="color:' + L.color + '">' + esc(a.event) + (a.level ? ' · alerta ' + L.name.toLowerCase() : '') + '</h2>' +
      (a.headline && a.headline !== a.event ? '<p><b>' + esc(a.headline) + '</b></p>' : '') +
      '<p>' + esc(span(a)) + (a.sent ? '<br><small>Emitida ' + esc(when(a.sent)) + '</small>' : '') + '</p>' +
      (a.areas ? '<p><b>Zonas:</b> ' + esc(a.areas) + '</p>' : '') +
      (a.description ? '<p>' + esc(a.description).replace(/\n/g, '<br>') + '</p>' : '') +
      (a.instruction ? '<p><b>Qué hacer:</b> ' + esc(a.instruction).replace(/\n/g, '<br>') + '</p>' : '') +
      '<p><a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">Ver en el SMN</a></p>';
    dlg.showModal();
  }
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  function setStatus(t) { $('status').textContent = t; }

  // ---------- Modo historia y compartir ----------
  const modeBtn = $('mode-btn');
  function setStory(on) {
    document.body.classList.toggle('story', on);
    modeBtn.innerHTML = on
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';
    modeBtn.setAttribute('aria-label', on ? 'Salir del modo historia' : 'Modo historia');
    modeBtn.title = modeBtn.getAttribute('aria-label');
    fit();
  }
  modeBtn.addEventListener('click', () => setStory(!document.body.classList.contains('story')));
  card.addEventListener('dblclick', () => { if (document.body.classList.contains('story')) setStory(false); });
  if (new URLSearchParams(location.search).has('historia')) setStory(true);

  const shareBtn = $('share-btn');
  shareBtn.addEventListener('click', async () => {
    shareBtn.disabled = true;
    setStatus('Generando imagen…');
    try {
      const blob = await window.htmlToImage.toBlob(card, {
        width: 1080, height: 1920, pixelRatio: 1,
        style: { transform: 'none', borderRadius: '0' },
        filter: (n) => !(n.classList && n.classList.contains('no-captura')),
      });
      const file = new File([blob], 'alertas-smn-' + ymd(new Date()) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Alertas del SMN' });
        setStatus('');
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        setStatus('Imagen descargada. Subila como historia desde Instagram.');
      }
    } catch (e) {
      if (e && e.name === 'AbortError') setStatus('');
      else setStatus('No se pudo generar la imagen.');
    } finally {
      shareBtn.disabled = false;
    }
  });

  load();
  setInterval(load, 5 * 60 * 1000);
  // Si se elige otra estación en Configuración, se recalcula con ese punto.
  window.addEventListener('clima-estacion', load);
  setInterval(render, 60 * 1000); // "hasta mañana" cambia aunque no lleguen datos nuevos
})();
