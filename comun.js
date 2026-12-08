// Comportamiento compartido por las tarjetas (Estación, Adentro, Radar, Diques, Ríos e Incendios):
// deslizar para pasar de una a otra (en el orden que elija el usuario), puntitos de página y botón de info.
(() => {
  'use strict';

  const VERSION = '1.25';
  const VERSION_DATE = '8 de diciembre de 2026';

  const ALL_PAGES = [
    { id: 'station', href: './', name: 'Estación' },
    // Privada: solo aparece para los usuarios habilitados (ver privado.js).
    { id: 'indoor', href: 'adentro.html', name: 'Adentro', card: 'indoor', privado: true },
    { id: 'radar', href: 'radar.html', name: 'Radar', card: 'radar' },
    { id: 'dams', href: 'diques.html', name: 'Diques', card: 'dams' },
    { id: 'rivers', href: 'rios.html', name: 'Ríos', card: 'rivers' },
    { id: 'fires', href: 'incendios.html', name: 'Incendios', card: 'fires' },
  ];
  // Configuración (configuracion.js) muestra esta lista para ordenar y ocultar tarjetas.
  window.ClimaTarjetas = { todas: () => ALL_PAGES.slice() };
  const canSeePrivate = () => !!(window.ClimaPrivado && window.ClimaPrivado.allowed());
  // Cloudflare sirve diques.html como /diques, así que se mira la tarjeta y no la URL.
  const onPage = (p) => p.card && document.querySelector('.card.' + p.card);
  let PAGES, current;
  function buildPages() {
    // Orden y tarjetas ocultas que eligió el usuario (la que está abierta siempre queda).
    const base = window.ClimaAjustes ? window.ClimaAjustes.aplicar(ALL_PAGES, onPage) : ALL_PAGES;
    PAGES = base.filter(p => !p.privado || canSeePrivate() || onPage(p));
    const found = PAGES.findIndex(onPage);
    current = found < 0 ? 0 : found;
  }
  buildPages();
  const stage = document.getElementById('stage');
  if (!stage) return;

  // ---------- Puntitos de página ----------
  const dots = document.createElement('nav');
  dots.className = 'pager';
  dots.setAttribute('aria-label', 'Tarjetas');
  function renderDots() {
    dots.innerHTML = PAGES.map((p, i) =>
      '<button type="button" class="pager-dot' + (i === current ? ' on' : '') + '" data-i="' + i + '" aria-label="' + p.name + '"' +
      (i === current ? ' aria-current="page"' : '') + '></button>').join('');
  }
  renderDots();
  // Si cambia la sesión (entrar o salir), se rearma la lista.
  window.addEventListener('clima-privado', () => { buildPages(); renderDots(); });
  window.addEventListener('clima-tarjetas', () => { buildPages(); renderDots(); });
  stage.insertAdjacentElement('afterend', dots);
  dots.addEventListener('click', (e) => {
    const b = e.target.closest('.pager-dot');
    if (b && +b.dataset.i !== current) go(+b.dataset.i);
  });

  // ---------- Navegación con animación ----------
  function go(i, fromDrag) {
    if (i < 0 || i >= PAGES.length || i === current) { snapBack(); return; }
    const dir = i > current ? -1 : 1; // la tarjeta sale hacia la izquierda si avanzamos
    sessionStorage.setItem('cardEnter', dir < 0 ? 'right' : 'left');
    stage.style.transition = 'transform .22s ease-in, opacity .22s ease-in';
    stage.style.transform = 'translateX(' + (dir * 110) + '%)';
    stage.style.opacity = '0';
    const keep = document.body.classList.contains('story') ? '?historia' : '';
    setTimeout(() => { location.href = PAGES[i].href + keep; }, fromDrag ? 180 : 200);
  }
  function snapBack() {
    stage.style.transition = 'transform .2s ease-out';
    stage.style.transform = '';
  }

  // Al llegar desde un deslizamiento, la tarjeta entra desde el costado.
  // La página arranca con la clase 'cargando' (script en el <head>) para que no se vea
  // la tarjeta a medio armar mientras bajan los scripts; acá se saca y empieza la animación.
  const root = document.documentElement;
  const enter = sessionStorage.getItem('cardEnter');
  sessionStorage.removeItem('cardEnter');
  if (enter) {
    stage.style.transform = 'translateX(' + (enter === 'right' ? 60 : -60) + '%)';
    stage.style.opacity = '0';
  }
  root.classList.remove('cargando', 'entra-right', 'entra-left');
  if (enter) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      stage.style.transition = 'transform .28s ease-out, opacity .28s ease-out';
      stage.style.transform = '';
      stage.style.opacity = '';
    }));
  }
  // Al volver con "atrás" el navegador puede mostrar la página tal como quedó al salir
  // (tarjeta corrida y transparente): se la vuelve a poner en su lugar.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    stage.style.transition = 'none';
    stage.style.transform = '';
    stage.style.opacity = '';
  });

  // ---------- Deslizar con el dedo o el mouse ----------
  let start = null, dragging = false;
  stage.addEventListener('pointerdown', (e) => {
    // Con dos dedos es un pellizco (zoom del radar), no un deslizamiento.
    if (start && e.pointerId !== start.id) {
      if (dragging) snapBack();
      start = null; dragging = false;
      return;
    }
    // En el gráfico el dedo recorre los valores; en el radar con zoom, mueve el mapa.
    if (e.button !== 0 || e.target.closest('.chart, .zoomed')) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    dragging = false;
  });
  stage.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragging) {
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      dragging = true;
      stage.setPointerCapture(e.pointerId);
      stage.style.transition = 'none';
    }
    // Resistencia si no hay tarjeta hacia ese lado.
    const edge = (dx > 0 && current === 0) || (dx < 0 && current === PAGES.length - 1);
    stage.style.transform = 'translateX(' + (edge ? dx / 4 : dx) + 'px)';
  });
  function end(e) {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const wasDragging = dragging;
    start = null; dragging = false;
    if (!wasDragging) return;
    const w = stage.getBoundingClientRect().width;
    if (Math.abs(dx) > Math.min(90, w * 0.22)) go(current + (dx < 0 ? 1 : -1), true);
    else snapBack();
    // Que el gesto no cuente como toque sobre una tarjeta.
    const block = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    stage.addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => stage.removeEventListener('click', block, { capture: true }), 50);
  }
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', (e) => { if (start && e.pointerId === start.id) { start = null; dragging = false; snapBack(); } });
  stage.style.touchAction = 'pan-y';
  // Evita que el navegador arrastre imágenes o seleccione texto con el mouse.
  stage.addEventListener('dragstart', (e) => e.preventDefault());

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea, dialog[open]')) return;
    if (e.key === 'ArrowRight') go(current + 1);
    if (e.key === 'ArrowLeft') go(current - 1);
  });

  // ---------- Botón de info ----------
  const actions = document.querySelector('.toolbar-actions');
  const infoBtn = document.createElement('button');
  infoBtn.type = 'button';
  infoBtn.className = 'tbtn info-btn';
  infoBtn.setAttribute('aria-label', 'Información y créditos');
  infoBtn.textContent = 'i';
  actions.prepend(infoBtn);

  const dlg = document.createElement('dialog');
  dlg.className = 'info';
  dlg.innerHTML =
    '<form method="dialog"><button class="info-close" aria-label="Cerrar">×</button></form>' +
    '<h2>Acerca de</h2>' +
    '<dl>' +
    '<dt>Desarrollo</dt><dd>Francisco Macció</dd>' +
    '<dt>Clima</dt><dd>Datos relevados por mi estación meteorológica, ubicada en Malagueño, Córdoba, Argentina.</dd>' +
    '<dt>Estación</dt><dd>Equipo y plataforma de datos de <a href="https://www.ecowitt.com/" target="_blank" rel="noopener">Ecowitt</a>. Las estaciones de otros usuarios son de sus propios equipos Ecowitt, cargadas por ellos.</dd>' +
    '<dt>Radar</dt><dd>Lluvia del radar del <a href="https://www.smn.gob.ar/" target="_blank" rel="noopener">SMN</a> publicada por <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>. Nubes del satélite GOES-19 (<a href="https://www.earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>). El granizo es una estimación propia con el radar y el pronóstico de Open-Meteo, no un dato medido.</dd>' +
    '<dt>Diques</dt><dd>Niveles obtenidos de <a href="https://www.diquesdecordoba.com.ar/" target="_blank" rel="noopener">diquesdecordoba.com.ar</a> (APRHI Córdoba).</dd>' +
    '<dt>Ríos</dt><dd>Alturas de la Red Hidrológica Nacional, publicadas por el <a href="https://alerta.ina.gob.ar/" target="_blank" rel="noopener">INA</a> (Sistema de Información y Alerta Hidrológico).</dd>' +
    '<dt>Incendios</dt><dd>Peligro estimado con el índice FWI canadiense, calculado con datos de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0). No es el índice oficial: ver el del <a href="https://www.smn.gob.ar/" target="_blank" rel="noopener">SMN</a>. Focos de calor de <a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noopener">NASA FIRMS</a> (VIIRS).</dd>' +
    '<dt>Visitas</dt><dd id="info-visitas">—</dd>' +
    '<dt>Versión</dt><dd>' + VERSION + ' · ' + VERSION_DATE + '</dd>' +
    '</dl>' +
    '<p class="info-copy">© 2026 Francisco Macció</p>';
  document.body.appendChild(dlg);
  infoBtn.addEventListener('click', () => { dlg.showModal(); pintarVisitas(); });
  // Tocar fuera del cuadro lo cierra.
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  // ---------- Contador de visitas ----------
  // Misma tabla page_visits que usaba el Pluviómetro (los números siguen desde ahí).
  // Una visita por pestaña abierta (sessionStorage), sin contar los equipos de Fran.
  const VISITA_CONTADA = 'pluviometro_visit_counted';
  const EQUIPO_DUENO = 'pluviometro_owner_device';
  const haySupabase = typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined';
  const cabeceras = haySupabase ? { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY } : {};
  const leer = (k, store) => { try { return store.getItem(k); } catch (e) { return null; } };
  if (haySupabase && leer(EQUIPO_DUENO, localStorage) !== '1' && leer(VISITA_CONTADA, sessionStorage) !== '1') {
    try { sessionStorage.setItem(VISITA_CONTADA, '1'); } catch (e) { /* sin sessionStorage */ }
    fetch(SUPABASE_URL + '/rest/v1/page_visits', {
      method: 'POST', keepalive: true,
      headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }, cabeceras),
      body: '{}',
    }).catch(() => {});
  }
  async function contar(filtro) {
    const r = await fetch(SUPABASE_URL + '/rest/v1/page_visits?select=id' + filtro, {
      method: 'HEAD', headers: Object.assign({ Prefer: 'count=exact' }, cabeceras),
    });
    const n = Number(((r.headers.get('content-range') || '').split('/')[1]));
    if (!r.ok || !Number.isFinite(n)) throw new Error('sin conteo');
    return n;
  }
  async function pintarVisitas() {
    const dd = dlg.querySelector('#info-visitas');
    if (!haySupabase || !dd) return;
    // Hoy = desde la medianoche de Córdoba (UTC-3, sin horario de verano).
    const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    try {
      const [total, hoy] = await Promise.all([
        contar(''), contar('&visited_at=gte.' + encodeURIComponent(dia + 'T00:00:00-03:00')),
      ]);
      const f = (n) => n.toLocaleString('es-AR');
      dd.textContent = f(total) + ' en total · ' + f(hoy) + ' hoy';
    } catch (e) { /* si falla queda la raya */ }
  }
})();
