// Comportamiento compartido por las tarjetas (Estación, Adentro, Semana, Radar, Diques, Ríos e Incendios):
// deslizar para pasar de una a otra (en el orden que elija el usuario), puntitos de página y botón de info.
(() => {
  'use strict';

  const VERSION = '3.4';
  const VERSION_DATE = '31 de diciembre de 2026';

  const ALL_PAGES = [
    { id: 'station', href: './', name: 'Estación' },
    // Privadas: solo aparecen para los usuarios habilitados (ver privado.js).
    { id: 'indoor', href: 'adentro.html', name: 'Adentro', card: 'indoor', privado: true },
    { id: 'conviene', href: 'conviene.html', name: '¿Qué conviene hoy?', corto: 'Qué conviene', card: 'conv' },
    { id: 'forecast', href: 'extendido.html', name: 'Pronóstico extendido', corto: 'Extendido', card: 'fcst' },
    { id: 'weekly', href: 'semanal.html', name: 'Semana', card: 'week' },
    { id: 'recap', href: 'recap.html', name: 'Recap del año', corto: 'Recap ' + new Date().getFullYear(), card: 'recap' },
    { id: 'sky', href: 'cielo.html', name: 'Sol, luna y aire', corto: 'Sol y luna', card: 'sky' },
    { id: 'smn', href: 'alertas.html', name: 'Alertas SMN', corto: 'Alertas', card: 'smn' },
    { id: 'radar', href: 'radar.html', name: 'Radar', card: 'radar', privado: true }, // en prueba
    { id: 'dams', href: 'diques.html', name: 'Diques', card: 'dams' },
    { id: 'rivers', href: 'rios.html', name: 'Ríos', card: 'rivers' },
    { id: 'fires', href: 'incendios.html', name: 'Incendios', card: 'fires' },
  ];
  // Las tarjetas se agrupan en 4 pestañas. Dentro de cada una se respeta el orden elegido en
  // Configuración. Las Alertas SMN no ocupan lugar: aparecen como franja arriba solo si hay aviso.
  const GRUPOS = [
    { id: 'ahora', name: 'Ahora', ids: ['station', 'indoor', 'conviene', 'sky', 'smn'],
      icon: '<path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0z"/><path d="M12 11v5.5"/>' },
    { id: 'pron', name: 'Pronóstico', ids: ['forecast', 'radar'],
      icon: '<path d="M8 3.5v1.2M3.5 8h1.2M4.8 4.8l.9.9M11.2 4.8l-.9.9"/><path d="M5.6 10.4a3 3 0 1 1 5.2-2.6"/><path d="M8.5 20h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8.5 20z"/>' },
    { id: 'lluvia', name: 'Resumen', ids: ['weekly', 'recap'],
      icon: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 9.5h16M8.5 3v4M15.5 3v4"/><path d="M8.5 16.5v-3M12 16.5v-4.5M15.5 16.5v-2"/>' },
    { id: 'agua', name: 'Agua y fuego', ids: ['dams', 'rivers', 'fires'],
      icon: '<path d="M3 18c1.5 0 1.5 1.5 3 1.5S7.5 18 9 18s1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5 1.5-1.5 3-1.5"/><path d="M12 3c2.8 2.6 4.5 4.8 4.5 7.2a4.5 4.5 0 0 1-9 0c0-1.4.6-2.6 1.6-3.7.3 1.2 1 2 1.9 2.3C10.6 6.8 11 4.9 12 3z"/>' },
  ];
  const grupoDe = (id) => Math.max(0, GRUPOS.findIndex(g => g.ids.includes(id)));
  // Configuración (configuracion.js) muestra esta lista para ordenar y ocultar tarjetas.
  window.ClimaTarjetas = { todas: () => ALL_PAGES.map(p => Object.assign({ pestana: GRUPOS[grupoDe(p.id)].name }, p)) };
  const canSeePrivate = () => !!(window.ClimaPrivado && window.ClimaPrivado.allowed());
  // Cloudflare sirve diques.html como /diques, así que se mira la tarjeta y no la URL.
  const onPage = (p) => p.card && document.querySelector('.card.' + p.card);
  let PAGES, current, ordenGrupos = [];
  function buildPages() {
    // Orden y tarjetas ocultas que eligió el usuario (la que está abierta siempre queda).
    const base = window.ClimaAjustes ? window.ClimaAjustes.aplicar(ALL_PAGES, onPage) : ALL_PAGES;
    const vistas = base.filter(p => (!p.privado || canSeePrivate() || onPage(p)) && (p.id !== 'smn' || onPage(p)));
    // Las pestañas siguen el orden de Configuración: cada una va donde está su primera tarjeta,
    // y dentro de la pestaña las tarjetas quedan en el orden elegido.
    const lugar = {};
    vistas.forEach((p, i) => { const g = grupoDe(p.id); if (!(g in lugar)) lugar[g] = i; });
    ordenGrupos = GRUPOS.map((g, gi) => gi).sort((a, b) => ((a in lugar ? lugar[a] : 99 + a) - (b in lugar ? lugar[b] : 99 + b)));
    PAGES = vistas.map((p, i) => ({ p, i }))
      .sort((a, b) => (lugar[grupoDe(a.p.id)] - lugar[grupoDe(b.p.id)]) || (a.i - b.i)).map(x => x.p);
    const found = PAGES.findIndex(onPage);
    current = found < 0 ? 0 : found;
  }
  buildPages();
  const stage = document.getElementById('stage');
  if (!stage) return;

  // ---------- Pestañas (Ahora, Pronóstico, Lluvia, Agua y fuego) ----------
  const tabs = document.createElement('nav');
  tabs.className = 'tabs';
  tabs.setAttribute('aria-label', 'Secciones');
  const subs = document.createElement('nav');
  subs.className = 'subtabs';
  subs.setAttribute('aria-label', 'Tarjetas de la sección');
  function renderDots() {
    const g = grupoDe(PAGES[current].id);
    const visibles = ordenGrupos.map(gi => ({ gr: GRUPOS[gi], gi, pages: PAGES.map((p, i) => ({ p, i })).filter(x => grupoDe(x.p.id) === gi) }))
      .filter(x => x.pages.length || x.gr.extra);
    tabs.innerHTML = visibles.map(x =>
      '<button type="button" class="tab' + (x.gi === g ? ' on' : '') + '" data-g="' + x.gi + '"' +
      (x.gi === g ? ' aria-current="page"' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true">' + x.gr.icon +
      '</svg><span>' + x.gr.name + '</span></button>').join('');
    const mine = visibles.find(x => x.gi === g);
    const items = (mine ? mine.pages : []).map(x =>
      '<button type="button" class="sub' + (x.i === current ? ' on' : '') + '" data-i="' + x.i + '"' +
      (x.i === current ? ' aria-current="page"' : '') + '>' + (x.p.corto || x.p.name) + '</button>')
      .concat((GRUPOS[g].extra || []).map(e => '<a class="sub" href="' + e.href + '">' + e.name + '</a>'));
    subs.innerHTML = items.length > 1 ? items.join('') : '';
    subs.hidden = items.length < 2;
  }
  renderDots();
  // Si cambia la sesión (entrar o salir), se rearma la lista.
  window.addEventListener('clima-privado', () => { buildPages(); renderDots(); });
  window.addEventListener('clima-tarjetas', () => { buildPages(); renderDots(); });
  // Las pestañas van abajo, como barra fija de app (a mano con el pulgar); las subpestañas,
  // chiquitas y pegadas a la tarjeta.
  document.body.appendChild(tabs);
  stage.insertAdjacentElement('beforebegin', subs);
  // Con pestañas sobra el acceso a la Estación de la barra (está en Ahora). Historial y Ecowitt
  // quedan arriba como accesos generales, en todas las tarjetas.
  document.body.classList.add('con-pestanas');
  const links = document.querySelector('.toolbar-links');
  if (links && !links.querySelector('a[href*="ecowitt.net"]')) {
    const eco = document.createElement('a');
    eco.href = 'https://www.ecowitt.net/home/share?authorize=0CT38Y';
    eco.className = 'tlink';
    eco.target = '_blank';
    eco.rel = 'noopener';
    eco.textContent = 'Ecowitt ↗';
    links.appendChild(eco);
  }
  // ---------- Barra de arriba finita: Historial, Ecowitt y Compartir a la vista; el resto en "⋯" ----------
  const toolbar = document.querySelector('.toolbar');
  const acciones = document.querySelector('.toolbar-actions');
  if (toolbar && acciones) {
    const mas = document.createElement('button');
    mas.type = 'button';
    mas.className = 'tbtn icon-btn mas-btn';
    mas.setAttribute('aria-label', 'Más opciones');
    mas.setAttribute('aria-haspopup', 'true');
    mas.setAttribute('aria-expanded', 'false');
    mas.title = 'Más opciones';
    mas.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="fill" cx="5" cy="12" r="1.7"/><circle class="fill" cx="12" cy="12" r="1.7"/><circle class="fill" cx="19" cy="12" r="1.7"/></svg>';
    const menu = document.createElement('div');
    menu.className = 'mas-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    acciones.append(mas, menu);
    // Los demás scripts (configuración, foto, instalar, widget) agregan sus botones cuando quieren:
    // todo lo que no sea Compartir pasa al menú. Los botones se mueven tal cual, con sus funciones.
    const fijos = (el) => el === mas || el === menu || el.id === 'share-btn';
    function acomodar() {
      [...acciones.children].filter(el => !fijos(el)).forEach(el => menu.prepend(el));
      const orden = ['foto-btn', 'mode-btn', 'cfg-btn', 'install-btn', 'widget-btn', 'info-btn'];
      const pos = (el) => { const k = orden.findIndex(c => el.id === c || el.classList.contains(c)); return k < 0 ? 50 : k; };
      [...menu.children].sort((a, b) => pos(a) - pos(b)).forEach(el => menu.appendChild(el));
      mas.hidden = !menu.children.length;
      if (!acciones.querySelector('#share-btn')) acciones.appendChild(mas); // en Adentro no hay Compartir
      else acciones.insertBefore(mas, acciones.querySelector('#share-btn'));
      acciones.appendChild(menu);
      // Puntito en "⋯" si adentro hay algo nuevo (configuración pendiente o widget nuevo).
      mas.classList.toggle('aviso', !!menu.querySelector('.cfg-badge:not([hidden]), .widget-btn.nuevo'));
    }
    acomodar();
    // Se deja de mirar mientras se acomoda, para no dispararse con sus propios movimientos.
    const mo = new MutationObserver(() => { mo.disconnect(); acomodar(); mo.observe(acciones, { childList: true }); });
    mo.observe(acciones, { childList: true });
    new MutationObserver(() => mas.classList.toggle('aviso', !!menu.querySelector('.cfg-badge:not([hidden]), .widget-btn.nuevo')))
      .observe(menu, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    const abrir = (on) => { menu.hidden = !on; mas.setAttribute('aria-expanded', on ? 'true' : 'false'); toolbar.classList.toggle('menu-abierto', on); };
    mas.addEventListener('click', (e) => { e.stopPropagation(); abrir(menu.hidden); });
    // Elegir una opción cierra el menú (la opción hace lo suyo igual).
    menu.addEventListener('click', (e) => { if (e.target.closest('button, a')) setTimeout(() => abrir(false), 0); });
    document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) abrir(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) abrir(false); });

    // La barra se esconde al bajar y vuelve al subir.
    let lastY = window.scrollY;
    window.addEventListener('scroll', () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 6) return;
      const ocultar = y > lastY && y > toolbar.offsetHeight + 16 && menu.hidden;
      toolbar.classList.toggle('oculta', ocultar);
      lastY = y;
    }, { passive: true });
  }

  // Recuerda la última tarjeta vista de cada pestaña, para volver a ella.
  try { sessionStorage.setItem('climaTab' + grupoDe(PAGES[current].id), PAGES[current].id); } catch (e) {}
  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (!b) return;
    const gi = +b.dataset.g;
    if (gi === grupoDe(PAGES[current].id)) return;
    let last = null;
    try { last = sessionStorage.getItem('climaTab' + gi); } catch (er) {}
    let i = PAGES.findIndex(p => p.id === last);
    if (i < 0) i = PAGES.findIndex(p => grupoDe(p.id) === gi);
    if (i >= 0) go(i);
    else if (GRUPOS[gi].extra) location.href = GRUPOS[gi].extra[0].href;
  });
  subs.addEventListener('click', (e) => {
    const b = e.target.closest('button.sub');
    if (b && +b.dataset.i !== current) go(+b.dataset.i);
  });

  // ---------- Franja de alertas del SMN (solo si hay aviso para Tejas) ----------
  const strip = document.createElement('a');
  strip.className = 'alerta-strip';
  strip.href = 'alertas.html';
  strip.hidden = true;
  // Flota dentro de la tarjeta, en el margen de arriba: no ocupa altura ni mueve la tarjeta.
  // Va en el escenario y no en la tarjeta, así no sale en la imagen que se comparte.
  strip.classList.add('flotante');
  stage.appendChild(strip);
  const NIVEL = { rojo: [3, 'roja', '#e5483b'], naranja: [2, 'naranja', '#f28a3c'], amarillo: [1, 'amarilla', '#f5c542'] };
  const esc = (t) => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function mostrarAlertas(lista) {
    const now = Date.now();
    const vig = (lista || []).filter(a => !a.expires || Date.parse(a.expires) > now);
    // Si ocultó las Alertas SMN en Configuración, tampoco se muestra la franja.
    const oculta = window.ClimaAjustes && window.ClimaAjustes.leer().ocultas.includes('smn');
    if (!vig.length || oculta || PAGES[current].id === 'smn') { strip.hidden = true; return; }
    const top = vig.reduce((m, a) => ((NIVEL[a.level] || [0])[0] > (NIVEL[m.level] || [0])[0] ? a : m), vig[0]);
    const n = NIVEL[top.level] || [0, '', '#8fb3c9'];
    const eventos = [...new Set(vig.map(a => String(a.event || '').toLowerCase()))].join(', ');
    strip.style.setProperty('--nivel', n[2]);
    strip.innerHTML = '<span class="as-dot"></span><span class="as-text">' + (n[1] ? 'Alerta ' + n[1] : 'Aviso') +
      ' por ' + esc(eventos) + '</span><span class="as-more">ver ›</span>';
    strip.hidden = false;
  }
  if (typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined') {
    let cache = null;
    try { cache = JSON.parse(sessionStorage.getItem('climaAlertasSMN')); } catch (e) {}
    if (cache && Date.now() - cache.t < 5 * 60e3) mostrarAlertas(cache.a);
    else fetch(SUPABASE_URL + '/rest/v1/smn_alerts?select=event,level,expires&local=is.true', {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
    }).then(r => r.ok ? r.json() : Promise.reject()).then(a => {
      try { sessionStorage.setItem('climaAlertasSMN', JSON.stringify({ t: Date.now(), a })); } catch (e) {}
      mostrarAlertas(a);
    }).catch(() => {});
  }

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
    '<div class="info-logo" style="margin:4px 0 14px;border-radius:14px;overflow:hidden">' +
    '<img src="icons/banner-chaparron.jpg" alt="Chaparrón · Estación Meteorológica" width="900" height="301" style="width:100%;height:auto;display:block"></div>' +
    '<dl>' +
    '<dt>Desarrollo</dt><dd><a href="mailto:francisco.maccio@gmail.com">Francisco Macció</a></dd>' +
    '<dt>Clima</dt><dd>Datos relevados por mi estación meteorológica, ubicada en Malagueño, Córdoba, Argentina.</dd>' +
    '<dt>Estación</dt><dd>Equipo y plataforma de datos de <a href="https://www.ecowitt.com/" target="_blank" rel="noopener">Ecowitt</a>. Las estaciones de otros usuarios son de sus propios equipos Ecowitt, cargadas por ellos.</dd>' +
    '<dt>Radar</dt><dd>Lluvia del radar del <a href="https://www.smn.gob.ar/" target="_blank" rel="noopener">SMN</a> publicada por <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>. Nubes del satélite GOES-19 (<a href="https://www.earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>). El granizo es una estimación propia con el radar y el pronóstico de Open-Meteo, no un dato medido.</dd>' +
    '<dt>Alertas</dt><dd>Alertas oficiales del Sistema de Alerta Temprana del <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">SMN</a>, tomadas de su feed público CAP (CC BY 4.0) cada 10 minutos.</dd>' +
    '<dt>Diques</dt><dd>Niveles obtenidos de <a href="https://www.diquesdecordoba.com.ar/" target="_blank" rel="noopener">diquesdecordoba.com.ar</a> (APRHI Córdoba).</dd>' +
    '<dt>Ríos</dt><dd>Alturas de la Red Hidrológica Nacional, publicadas por el <a href="https://alerta.ina.gob.ar/" target="_blank" rel="noopener">INA</a> (Sistema de Información y Alerta Hidrológico).</dd>' +
    '<dt>Incendios</dt><dd>Peligro estimado con el índice FWI canadiense, calculado con datos de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0). No es el índice oficial: ver el del <a href="https://www.smn.gob.ar/" target="_blank" rel="noopener">SMN</a>. Focos de calor de <a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noopener">NASA FIRMS</a> (VIIRS).</dd>' +
    '<dt>Sol, luna y aire</dt><dd>Salida y puesta del sol y fases de la luna con cálculo astronómico propio (fórmulas de SunCalc). Índice UV de mi estación y de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>; calidad del aire de Open-Meteo con el modelo CAMS de Copernicus (CC BY 4.0).</dd>' +
    '<dt>Qué conviene</dt><dd>Estimación propia con mi estación y el pronóstico por hora de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0).</dd>' +
    '<dt>Eventos</dt><dd>Fechas y horas calculadas para Córdoba con <a href="https://github.com/cosinekitty/astronomy" target="_blank" rel="noopener">Astronomy Engine</a>. Máximos de las lluvias de estrellas según la <a href="https://www.imo.net/" target="_blank" rel="noopener">IMO</a>. Cada foto lleva el nombre de su autor.</dd>' +
    '<dt>Versión</dt><dd>' + VERSION + ' · ' + VERSION_DATE + '</dd>' +
    '</dl>' +
    '<p class="info-copy">© 2026 Francisco Macció</p>';
  document.body.appendChild(dlg);
  infoBtn.addEventListener('click', () => dlg.showModal());
  // Tocar fuera del cuadro lo cierra.
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  // ---------- Contador de visitas ----------
  // Visitas de prueba que no se cuentan: vistas previas de Cloudflare (<rama>.climatejas.pages.dev),
  // archivos locales, navegadores automatizados (Playwright y similares) y equipos marcados
  // con ?prueba (queda guardado; ?prueba=no lo saca).
  function climaVisitaDePrueba() {
    try {
      const q = new URLSearchParams(location.search).get('prueba');
      if (q !== null) { if (q === 'no') localStorage.removeItem('climaPrueba'); else localStorage.setItem('climaPrueba', '1'); }
    } catch (e) { /* sin localStorage */ }
    let marcado = false;
    try { marcado = localStorage.getItem('climaPrueba') === '1'; } catch (e) {}
    return marcado || navigator.webdriver === true || /HeadlessChrome/.test(navigator.userAgent) ||
      !['climatejas.pages.dev', 'garuafinito.pages.dev', 'chaparron.pages.dev', 'franciscomaccio.github.io'].includes(location.hostname);
  }
  // Una visita por pestaña abierta (sessionStorage) en la tabla page_visits, que ya usaba el Pluviómetro.
  // Las de los equipos de Fran se marcan como propias. Los números los ve solo Fran (estadisticas.js).
  const leer = (k, store) => { try { return store.getItem(k); } catch (e) { return null; } };
  if (typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined' &&
      !climaVisitaDePrueba() && leer('pluviometro_visit_counted', sessionStorage) !== '1') {
    try { sessionStorage.setItem('pluviometro_visit_counted', '1'); } catch (e) { /* sin sessionStorage */ }
    // Id al azar de este navegador, para contar personas distintas (no identifica a nadie).
    let visitante = leer('climaVisitante', localStorage);
    if (!visitante && window.crypto && crypto.randomUUID) {
      visitante = crypto.randomUUID();
      try { localStorage.setItem('climaVisitante', visitante); } catch (e) { /* sin localStorage */ }
    }
    let widget = /[?&]desde=widget\b/.test(location.search);
    try { const w = JSON.parse(leer('climaWidget', localStorage)); if (w && Date.now() - w.t < 30 * 864e5) widget = true; } catch (e) {}
    const pagina = ALL_PAGES.find(onPage);
    fetch(SUPABASE_URL + '/rest/v1/page_visits', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({
        visitante: visitante || null,
        propia: leer('pluviometro_owner_device', localStorage) === '1',
        pagina: pagina ? pagina.id : 'station',
        app: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
        widget,
      }),
    }).catch(() => {});
  }
})();
