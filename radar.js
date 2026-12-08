// Tarjeta de radar: lluvia en tiempo real (radar del SMN vía RainViewer), nubes del
// satélite GOES-19 (NASA GIBS) y una estimación de granizo (radar + Open-Meteo).
// Nada de esto pasa por Supabase ni se guarda en caché: todo se pide en vivo.
(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const CITIES = [
    { name: 'Córdoba', lon: -64.18, lat: -31.41, right: true },
    { name: 'Jesús María', lon: -64.10, lat: -30.98, right: true },
    { name: 'Deán Funes', lon: -64.35, lat: -30.42, right: true },
    { name: 'Cruz del Eje', lon: -64.80, lat: -30.72, right: false },
    { name: 'Villa Dolores', lon: -65.19, lat: -31.95, right: false },
    { name: 'Alta Gracia', lon: -64.43, lat: -31.66, right: false },
    { name: 'Río Tercero', lon: -64.11, lat: -32.17, right: true },
    { name: 'Villa María', lon: -63.24, lat: -32.41, right: true },
    { name: 'San Francisco', lon: -62.08, lat: -31.43, right: false },
    { name: 'Río Cuarto', lon: -64.35, lat: -33.13, right: true },
  ];
  const $ = (id) => document.getElementById(id);
  const OUTLINE = window.CORDOBA_OUTLINE || [];

  // Para probar con lluvia en otro lugar: radar.html?centro=-27.5,-58.9
  const qc = new URLSearchParams(location.search).get('centro');
  const CENTER = qc && /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(qc)
    ? { name: 'Prueba', lat: +qc.split(',')[0], lon: +qc.split(',')[1] } : null;
  const HOME = CENTER || { name: 'Malagueño', lon: -64.36, lat: -31.46 };

  // ---------- Escalado de la tarjeta 1080×1920 ----------
  const stage = $('stage');
  const card = $('card');
  function fit() {
    const w = stage.getBoundingClientRect().width;
    card.style.transform = 'scale(' + (w / 1080) + ')';
  }
  new ResizeObserver(fit).observe(stage);

  const fmt = (v, d = 0) => Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const hhmm = (ms) => new Date(ms).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

  // ---------- Proyección (Web Mercator, píxeles del zoom 8) ----------
  const Z = 8, SIZE = 912, HALF = SIZE / 2;
  const WORLD = 256 * 2 ** Z;
  const wx = (lon) => (lon + 180) / 360 * WORLD;
  const wy = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * WORLD;
  const OX = wx(HOME.lon) - HALF, OY = wy(HOME.lat) - HALF;
  const px = (lon) => wx(lon) - OX;
  const py = (lat) => wy(lat) - OY;
  const KM_PX = 156543.03 * Math.cos(HOME.lat * Math.PI / 180) / 2 ** Z / 1000; // km por píxel
  const HX = px(HOME.lon), HY = py(HOME.lat);
  const RADIUS_KM = Math.floor(HALF * KM_PX / 10) * 10;

  function loadImg(url) {
    return new Promise((res) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = url;
    });
  }

  // Dibuja en un lienzo los mosaicos de un zoom z que cubren el mapa.
  // tileUrl(x, y) devuelve la dirección; tilePx es el tamaño real del mosaico.
  // process(img) puede devolver un lienzo ya procesado (para el satélite).
  async function drawTiles(ctx, z, tileUrl, process) {
    const span = 256 * 2 ** (Z - z); // píxeles del mapa que cubre cada mosaico
    const x0 = Math.floor(OX / span), x1 = Math.floor((OX + SIZE - 1) / span);
    const y0 = Math.floor(OY / span), y1 = Math.floor((OY + SIZE - 1) / span);
    const jobs = [];
    let ok = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      jobs.push(loadImg(tileUrl(x, y)).then((img) => {
        if (!img) return;
        ok++;
        const src = process ? process(img, x, y, span) : img;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, x * span - OX, y * span - OY, span, span);
      }));
    }
    await Promise.all(jobs);
    return ok;
  }

  function newCanvas() {
    const c = document.createElement('canvas');
    c.width = SIZE; c.height = SIZE;
    return c;
  }

  // ---------- Mapa base (dibujado acá: fondo oscuro y la provincia apenas marcada) ----------
  function drawBase() {
    const ctx = $('cv-base').getContext('2d');
    const g = ctx.createRadialGradient(HX, HY, 40, HX, HY, SIZE * 0.75);
    g.addColorStop(0, '#1a2230');
    g.addColorStop(1, '#0c1118');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SIZE, SIZE);
    if (OUTLINE.length) {
      ctx.beginPath();
      OUTLINE.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](px(p[0]), py(p[1])));
      ctx.closePath();
      ctx.fillStyle = 'rgba(160,190,220,.06)';
      ctx.fill();
    }
  }

  // ---------- Capa de textos (provincia, anillos, ciudades) ----------
  // Se redibuja con cada zoom: las posiciones siguen al mapa pero los textos y las
  // líneas mantienen su tamaño. Los pueblos cercanos aparecen al acercarse.
  const TOWNS = [
    { name: 'Carlos Paz', lon: -64.50, lat: -31.42, right: false, dy: -16, min: 2.2 },
    { name: 'La Calera', lon: -64.34, lat: -31.35, right: true, min: 2.2 },
    { name: 'Cosquín', lon: -64.47, lat: -31.24, right: false, min: 1.8 },
    { name: 'Río Ceballos', lon: -64.33, lat: -31.17, right: true, min: 1.8 },
    { name: 'Despeñaderos', lon: -64.29, lat: -31.82, right: true, min: 1.8 },
    { name: 'Villa General Belgrano', lon: -64.56, lat: -31.98, right: false, min: 1.8 },
    { name: 'Mina Clavero', lon: -65.01, lat: -31.72, right: true, min: 1.8 },
  ];
  function drawOverlay() {
    const s = view.s;
    const X = (x) => x * s + view.x, Y = (y) => y * s + view.y;
    const outline = OUTLINE.length
      ? '<path d="M' + OUTLINE.map(p => X(px(p[0])).toFixed(1) + ' ' + Y(py(p[1])).toFixed(1)).join(' L') + ' Z" fill="none" stroke="rgba(255,255,255,.38)" stroke-width="2.5" stroke-dasharray="10 8" stroke-linejoin="round"/>'
      : '';
    const hx = X(HX), hy = Y(HY);
    const rings = (s >= 2.5 ? [25, 50, 100] : s >= 1.5 ? [25, 50, 100, 200] : [50, 100, 200]).map(km => {
      const r = km / KM_PX * s;
      const tx = hx + r * 0.707 + 8, ty = hy - r * 0.707 - 8;
      return '<circle cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="2"/>' +
        (tx > SIZE - 90 || ty < 24 ? '' : '<text class="r-ring" x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '">' + km + ' km</text>');
    }).join('');
    const city = (c) => {
      if (c.min && s < c.min) return '';
      const x = X(px(c.lon)), y = Y(py(c.lat));
      if (x < 10 || x > SIZE - 10 || y < 20 || y > SIZE - 10) return '';
      const small = c.min ? ' small' : '';
      return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (c.min ? 4 : 5) + '" fill="#e8eef2" stroke="rgba(8,12,18,.8)" stroke-width="2"/>' +
        '<text class="r-city' + small + '" x="' + (x + (c.right ? 14 : -14)).toFixed(1) + '" y="' + (y + 8 + (c.dy || 0)).toFixed(1) + '" text-anchor="' + (c.right ? 'start' : 'end') + '">' + c.name + '</text>';
    };
    const home = '<circle cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="15" fill="none" stroke="#fff" stroke-width="4"/>' +
      '<circle cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="6" fill="#fff"/>' +
      '<text class="r-city home" x="' + (hx - 24).toFixed(1) + '" y="' + (hy + 10 + (s >= 2.2 ? 22 : 0)).toFixed(1) + '" text-anchor="end">' + HOME.name + '</text>';
    $('overlay').innerHTML = outline + rings + CITIES.concat(TOWNS).map(city).join('') + home;
  }

  // ---------- Zoom: pellizcar, rueda del mouse o doble toque ----------
  // El mapa se dibuja siempre entero (las estadísticas de lluvia no cambian); el zoom solo
  // agranda los lienzos con CSS y vuelve a ubicar los textos.
  const MAX_ZOOM = 4;
  const view = { s: 1, x: 0, y: 0 };
  const mapEl = $('map'), zoomEl = $('zoom'), zoomOut = $('zoom-out');
  let overlayQueued = false;
  function applyView() {
    view.s = Math.max(1, Math.min(MAX_ZOOM, view.s));
    view.x = Math.min(0, Math.max(SIZE - SIZE * view.s, view.x));
    view.y = Math.min(0, Math.max(SIZE - SIZE * view.s, view.y));
    if (view.s < 1.01) { view.s = 1; view.x = 0; view.y = 0; }
    zoomEl.style.transform = view.s === 1 ? '' : 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.s + ')';
    mapEl.classList.toggle('zoomed', view.s > 1);
    zoomOut.hidden = view.s === 1;
    if (!overlayQueued) { overlayQueued = true; requestAnimationFrame(() => { overlayQueued = false; drawOverlay(); }); }
  }
  // Acerca (k > 1) o aleja manteniendo quieto el punto (mx, my) del recuadro.
  function zoomAt(k, mx, my) {
    const ns = Math.max(1, Math.min(MAX_ZOOM, view.s * k));
    view.x = mx - (mx - view.x) * ns / view.s;
    view.y = my - (my - view.y) * ns / view.s;
    view.s = ns;
    applyView();
  }
  function animateTo(ts, mx, my) {
    const s0 = view.s, x0 = view.x, y0 = view.y;
    const tx = ts === 1 ? 0 : mx - (mx - x0) * ts / s0, ty = ts === 1 ? 0 : my - (my - y0) * ts / s0;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / 260), e = 1 - (1 - p) ** 3;
      view.s = s0 + (ts - s0) * e; view.x = x0 + (tx - x0) * e; view.y = y0 + (ty - y0) * e;
      applyView();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  // Punto del recuadro (en píxeles de la tarjeta de 1080) bajo el dedo o el mouse.
  function mapPoint(e) {
    const r = mapEl.getBoundingClientRect();
    const k = SIZE / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k };
  }

  const pts = new Map(); // dedos apoyados en el mapa
  let pinch = null, pan = null, lastTap = null;
  mapEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.r-zbtn')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const m = mapPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: view.s, vx: view.x, vy: view.y, m };
      pan = null;
    } else if (pts.size === 1 && view.s > 1) {
      pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      mapEl.classList.add('moving');
    }
    if (view.s > 1 || pts.size > 1) { try { mapEl.setPointerCapture(e.pointerId); } catch (_) {} }
  });
  mapEl.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const m = mapPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      const ns = Math.max(1, Math.min(MAX_ZOOM, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
      // El punto que estaba bajo el centro de los dedos los sigue.
      view.x = m.x - (pinch.m.x - pinch.vx) * ns / pinch.s;
      view.y = m.y - (pinch.m.y - pinch.vy) * ns / pinch.s;
      view.s = ns;
      applyView();
    } else if (pan) {
      const k = mapPoint(e).k;
      view.x = pan.vx + (e.clientX - pan.x) * k;
      view.y = pan.vy + (e.clientY - pan.y) * k;
      applyView();
    }
  });
  function pointerEnd(e) {
    const p = pts.get(e.pointerId);
    if (!p) return;
    pts.delete(e.pointerId);
    mapEl.classList.remove('moving');
    const wasPinch = !!pinch;
    if (pts.size < 2) pinch = null;
    pan = null;
    // Si queda un dedo después de pellizcar, sigue moviendo el mapa.
    if (pts.size === 1 && view.s > 1) {
      const q = [...pts.values()][0];
      pan = { x: q.x, y: q.y, vx: view.x, vy: view.y };
    }
    if (e.type !== 'pointerup' || wasPinch) { lastTap = null; return; }
    // Doble toque: acerca ahí o vuelve al mapa completo.
    const now = performance.now();
    const still = Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 12 && now - p.t < 350;
    if (!still) { lastTap = null; return; }
    if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
      lastTap = null;
      const m = mapPoint(e);
      animateTo(view.s > 1 ? 1 : 2.5, m.x, m.y);
    } else lastTap = { t: now, x: e.clientX, y: e.clientY };
  }
  mapEl.addEventListener('pointerup', pointerEnd);
  mapEl.addEventListener('pointercancel', pointerEnd);
  // El doble clic en el mapa es para el zoom, no para salir del modo historia.
  mapEl.addEventListener('dblclick', (e) => e.stopPropagation());
  mapEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const m = mapPoint(e);
    zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022)), m.x, m.y);
  }, { passive: false });
  zoomOut.addEventListener('click', () => animateTo(1, 0, 0));

  // ---------- Radar (RainViewer) ----------
  // Esquema de colores "Universal Blue": azules = débil/moderada, amarillo-naranja = fuerte,
  // rojos = muy fuerte, magenta-blanco = núcleos muy intensos (posible granizo).
  function levelOf(r, g, b, a) {
    if (a < 250) return 1; // aguanieve o nieve (semitransparente)
    if (r === 255 && g === 255 && b === 255) return 4;
    if (r === 255 && b === 255) return 4;
    if (b === 0 && r >= 250 && g >= 120) return 2;
    if (b === 0 && g <= 80 && r >= 80) return 3;
    return 1;
  }
  const DIRS = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'];

  function radarStats(canvas) {
    const d = canvas.getContext('2d').getImageData(0, 0, SIZE, SIZE).data;
    let best = Infinity, bx = 0, by = 0, bl = 0, max30 = 0, max80 = 0, atHome = 0;
    for (let y = 0; y < SIZE; y++) {
      const dy = y - HY;
      for (let x = 0; x < SIZE; x++) {
        const k = (y * SIZE + x) * 4;
        if (d[k + 3] === 0) continue;
        const dx = x - HX;
        const km = Math.sqrt(dx * dx + dy * dy) * KM_PX;
        const lv = levelOf(d[k], d[k + 1], d[k + 2], d[k + 3]);
        if (km < best) { best = km; bx = dx; by = dy; bl = lv; }
        if (km <= 5 && lv > atHome) atHome = lv;
        if (km <= 30 && lv > max30) max30 = lv;
        if (km <= 80 && lv > max80) max80 = lv;
      }
    }
    if (best === Infinity) return { nearest: null, max30, max80, atHome };
    const ang = (Math.atan2(bx, -by) * 180 / Math.PI + 360) % 360;
    return { nearest: { km: best, dir: DIRS[Math.round(ang / 45) % 8], level: bl }, max30, max80, atHome };
  }

  let frames = []; // { time (ms), canvas, stats }
  let radarHost = '';
  let radarError = false;

  let radarBusy = false;
  async function loadRadar() {
    if (radarBusy) return;
    radarBusy = true;
    try { await loadRadarFrames(); } finally { radarBusy = false; }
  }
  async function loadRadarFrames() {
    let list;
    try {
      const j = await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' }).then(r => r.json());
      radarHost = j.host;
      list = (j.radar && j.radar.past) || [];
      radarError = false;
    } catch (e) {
      radarError = true;
      render();
      return;
    }
    // Se cargan primero los cuadros más nuevos, y se muestra cada uno apenas está listo.
    const keep = frames.filter(fr => list.some(f => f.time * 1000 === fr.time));
    if (keep.length !== frames.length) { frames = keep.slice(); shown = Math.max(0, frames.length - 1); }
    for (const f of list.slice().reverse()) {
      const t = f.time * 1000;
      if (frames.some(x => x.time === t)) continue;
      {
        const c = newCanvas();
        const n = await drawTiles(c.getContext('2d'), 7, (x, y) => radarHost + f.path + '/512/7/' + x + '/' + y + '/2/1_1.png');
        if (!n) continue;
        let stats;
        try { stats = radarStats(c); } catch (e) { stats = { nearest: null, max30: 0, max80: 0, atHome: 0 }; }
        const isNewest = !frames.length || t > frames[frames.length - 1].time;
        frames.push({ time: t, canvas: c, stats });
        frames.sort((a, b) => a.time - b.time);
        if (isNewest) shown = frames.length - 1;
        else if (frames[shown] && frames[shown].time > t) shown++;
        buildBar();
        render();
      }
    }
    render();
  }

  // ---------- Satélite (GOES-19 infrarrojo, NASA GIBS) ----------
  const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/';
  let tempOf = null; // color → temperatura de los topes de las nubes (°C)
  let satTime = 0, satColdest = null;

  async function loadColormap() {
    const xml = await fetch('https://gibs.earthdata.nasa.gov/colormaps/v1.3/Clean_Longwave_Infrared_Window_Band.xml').then(r => r.text());
    const map = new Map();
    for (const m of xml.matchAll(/rgb="(\d+),(\d+),(\d+)"[^>]*?transparent="false"[^>]*?value="[\[(]([-\d.]+),([-\d.]+)[\])]"/g)) {
      map.set((+m[1] << 16) | (+m[2] << 8) | +m[3], (+m[4] + +m[5]) / 2);
    }
    if (map.size < 20) throw new Error('colormap');
    tempOf = map;
  }

  // Convierte un mosaico infrarrojo en nubes semitransparentes: el suelo y las nubes
  // bajas (más cálidas) desaparecen; los topes fríos de tormenta se tiñen de lila.
  function cloudTile(img, tx, ty, span) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const im = ctx.getImageData(0, 0, c.width, c.height);
    const d = im.data;
    const f = span / img.width;
    for (let k = 0, p = 0; k < d.length; k += 4, p++) {
      if (d[k + 3] === 0) continue;
      // Los grises son la escala de -30 °C a +57 °C (la paleta de NASA repite algunos grises
      // en los topes de -73 a -80 °C, pero es raro y así se evita confundir el suelo con nubes).
      const T = (d[k] === d[k + 1] && d[k + 1] === d[k + 2])
        ? 57.65 - 0.3846 * d[k]
        : (tempOf.get((d[k] << 16) | (d[k + 1] << 8) | d[k + 2]) ?? -50);
      if (T > -12) { d[k + 3] = 0; continue; }
      const a = Math.min(1, (-12 - T) / 45);
      let r = 228, g = 234, b = 244;
      if (T < -48) { const m = Math.min(1, (-48 - T) / 25); r -= 48 * m; g -= 70 * m; b += 11 * m; }
      d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = Math.round(a * 150);
      // Tope más frío cerca de casa (para la estimación de granizo).
      const mx = (tx * img.width + (p % img.width) + 0.5) * f - OX - HX;
      const my = (ty * img.height + Math.floor(p / img.width) + 0.5) * f - OY - HY;
      if (trackCold && Math.sqrt(mx * mx + my * my) * KM_PX <= 50 && (satColdest === null || T < satColdest)) satColdest = T;
    }
    ctx.putImageData(im, 0, 0);
    return c;
  }

  const isoSlot = (ms) => new Date(ms).toISOString().slice(0, 17) + '00Z';
  // Las nubes también se animan: se guardan las fotos de las últimas 2 horas.
  // GIBS publica cada 10 minutos con unos 30–70 minutos de atraso.
  const SAT_N = 12;
  let satFrames = []; // { time, canvas } ya procesados y suavizados
  let satBusy = false, trackCold = false;

  async function satFrame(t) {
    const c = newCanvas();
    const n = await drawTiles(c.getContext('2d'), 6, (x, y) => GIBS + isoSlot(t) + '/GoogleMapsCompatible_Level6/6/' + y + '/' + x + '.png', cloudTile);
    if (!n) return null;
    // El satélite viene en píxeles grandes: se suaviza para que parezcan nubes.
    const out = newCanvas();
    const ctx = out.getContext('2d');
    ctx.filter = 'blur(5px)';
    ctx.drawImage(c, 0, 0);
    ctx.filter = 'none';
    return { time: t, canvas: out };
  }

  async function loadSat() {
    if (satBusy) return;
    satBusy = true;
    try {
      if (!tempOf) await loadColormap();
      // Se busca la última foto disponible.
      const cx = Math.floor((OX + HALF) / 1024), cy = Math.floor((OY + HALF) / 1024);
      let t = Math.floor(Date.now() / 600000) * 600000;
      let latest = 0;
      for (let i = 0; i < 18 && t > satTime; i++, t -= 600000) {
        if (await loadImg(GIBS + isoSlot(t) + '/GoogleMapsCompatible_Level6/6/' + cy + '/' + cx + '.png')) { latest = t; break; }
      }
      if (!latest) return;
      // Primero la más nueva (se ve enseguida), después las anteriores.
      const want = [];
      for (let i = 0; i < SAT_N; i++) want.push(latest - i * 600000);
      satFrames = satFrames.filter(f => f.time >= want[want.length - 1]);
      for (const wt of want) {
        if (satFrames.some(f => f.time === wt)) continue;
        if (wt === latest) { trackCold = true; satColdest = null; }
        const fr = await satFrame(wt);
        trackCold = false;
        if (!fr) continue;
        satFrames.push(fr);
        satFrames.sort((x, y) => x.time - y.time);
        if (wt === latest) { satTime = latest; render(); }
      }
    } catch (e) { /* sin nubes: el radar sigue funcionando */ }
    finally { satBusy = false; render(); }
  }

  // ---------- Pronóstico (Open-Meteo) ----------
  let fc = null;
  async function loadForecast() {
    try {
      const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + HOME.lat + '&longitude=' + HOME.lon +
        '&hourly=cape,precipitation_probability,weather_code&forecast_hours=4&timezone=' + encodeURIComponent(TZ);
      const h = (await fetch(u).then(r => r.json())).hourly;
      const max = (a) => Math.max(0, ...(a || []).filter(v => v != null));
      fc = { cape: max(h.cape), prob: max(h.precipitation_probability), thunder: (h.weather_code || []).some(c => c >= 95) };
    } catch (e) { /* se reintenta en el próximo ciclo */ }
    render();
  }

  // ---------- Estimación de granizo ----------
  const HAIL = ['Bajo', 'Moderado', 'Alto'];
  function hailLevel() {
    let lv = 0;
    if (fc) {
      if (fc.cape >= 2000 && (fc.prob >= 40 || fc.thunder)) lv = 2;
      else if (fc.cape >= 1000 && (fc.prob >= 30 || fc.thunder)) lv = 1;
    }
    const s = frames.length ? frames[frames.length - 1].stats : null;
    if (s) {
      if (s.max30 >= 4) lv = 2;
      else if (s.max30 >= 3 || s.max80 >= 4) lv = Math.max(lv, 1);
      if (satColdest !== null && satColdest <= -60 && s.max80 >= 2) lv = Math.min(2, lv + 1);
    }
    return lv;
  }

  // ---------- Render ----------
  let shown = 0;
  const INTENS = ['', 'débil', 'fuerte', 'muy fuerte', 'muy intensa'];

  function render() {
    const now = Date.now();
    const t = new Date().toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    $('c-date').textContent = t.charAt(0).toUpperCase() + t.slice(1);

    const last = frames[frames.length - 1];
    const ageMin = last ? (now - last.time) / 60000 : Infinity;
    $('c-upd').classList.toggle('stale', ageMin > 40);
    $('c-age').textContent = last ? hhmm(last.time) + ' h' : '—';

    if (radarError || !frames.length) $('map-msg').textContent = frames.length ? '' : (radarError ? 'No se pudo cargar el radar' : 'Cargando radar…');
    else if (ageMin > 40) $('map-msg').textContent = 'El radar no se actualiza desde las ' + hhmm(last.time);
    else $('map-msg').textContent = '';

    // Lluvia en casa o la más cercana (último cuadro).
    const label = document.querySelector('.r-hero .c-hero-label');
    if (last) {
      const s = last.stats;
      if (s.atHome) {
        label.textContent = 'Lluvia en ' + HOME.name;
        $('v-main').textContent = 'Lloviendo';
        $('v-l1').innerHTML = 'Intensidad <b>' + INTENS[s.atHome] + '</b>';
        $('v-l2').innerHTML = '&nbsp;';
      } else if (s.nearest) {
        label.textContent = 'Lluvia más cercana';
        $('v-main').textContent = 'A ' + fmt(s.nearest.km) + ' km';
        $('v-l1').innerHTML = 'al <b>' + s.nearest.dir + '</b> · ' + INTENS[s.nearest.level];
        const prev = frames[frames.length - 4];
        if (prev && prev.stats.nearest) {
          const diff = s.nearest.km - prev.stats.nearest.km;
          $('v-l2').innerHTML = diff < -5 ? '<b>Se acerca</b> (30 min)' : diff > 5 ? 'Se aleja (30 min)' : 'Estable (30 min)';
        } else $('v-l2').innerHTML = '&nbsp;';
      } else {
        label.textContent = 'Lluvia en ' + HOME.name;
        $('v-main').textContent = 'Sin lluvia';
        $('v-l1').innerHTML = 'en <b>' + RADIUS_KM + ' km</b> a la redonda';
        $('v-l2').innerHTML = satTime ? 'Nubes ' + hhmm(satTime) + ' h' : '&nbsp;';
      }
    }

    const lv = hailLevel();
    const hv = $('v-hail');
    hv.textContent = (fc || last) ? HAIL[lv] : '—';
    hv.className = 'f-val sm lvl-' + HAIL[lv].toLowerCase();
    if (fc) {
      $('v-cape').textContent = fc.cape >= 2000 ? 'Severa' : fc.cape >= 800 ? 'Inestable' : 'Estable';
      $('v-cape2').textContent = 'CAPE ' + fmt(fc.cape) + ' J/kg';
      $('v-prob').innerHTML = fmt(fc.prob) + '<small>%</small>';
    }
    updateBar();
  }

  // ---------- Línea de tiempo y animación ----------
  function buildBar() {
    $('bar').innerHTML = frames.map((f, i) => '<i data-i="' + i + '" title="' + hhmm(f.time) + '"></i>').join('');
    updateBar();
  }
  function updateBar() {
    const bars = $('bar').children;
    for (let i = 0; i < bars.length; i++) {
      bars[i].classList.toggle('on', i === shown);
      bars[i].classList.toggle('past', i < shown);
    }
    $('clock').textContent = frames[shown] ? hhmm(frames[shown].time) : '—';
  }

  const rctx = $('cv-radar').getContext('2d');
  const sctx = $('cv-sat').getContext('2d');
  function paint(a, b, mix) {
    rctx.clearRect(0, 0, SIZE, SIZE);
    if (a) { rctx.globalAlpha = 0.92 * (b ? 1 - mix : 1); rctx.drawImage(a.canvas, 0, 0); }
    if (b && mix > 0) { rctx.globalAlpha = 0.92 * mix; rctx.drawImage(b.canvas, 0, 0); }
    rctx.globalAlpha = 1;
    paintSat(a ? frames.indexOf(a) + (b ? mix : 0) : 0);
  }
  // Las nubes avanzan junto con el radar: el primer cuadro del radar muestra la foto
  // más vieja del satélite y el último, la más nueva (el satélite viene más atrasado).
  function paintSat(pos) {
    sctx.clearRect(0, 0, SIZE, SIZE);
    const n = satFrames.length;
    if (!n) return;
    const q = frames.length > 1 ? Math.max(0, Math.min(1, pos / (frames.length - 1))) * (n - 1) : n - 1;
    const i = Math.floor(q), m = q - i;
    sctx.globalAlpha = m > 0 && satFrames[i + 1] ? 1 - m : 1;
    sctx.drawImage(satFrames[i].canvas, 0, 0);
    if (m > 0 && satFrames[i + 1]) { sctx.globalAlpha = m; sctx.drawImage(satFrames[i + 1].canvas, 0, 0); }
    sctx.globalAlpha = 1;
  }

  const HOLD = 650, FADE = 550, HOLD_LAST = 2200;
  let playing = true, phaseStart = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    if (!frames.length) return;
    if (shown >= frames.length) shown = frames.length - 1;
    if (!playing) { paint(frames[shown]); return; }
    const isLast = shown === frames.length - 1;
    const hold = isLast ? HOLD_LAST : HOLD;
    const el = now - phaseStart;
    const next = isLast ? 0 : shown + 1;
    if (el < hold) paint(frames[shown]);
    else if (el < hold + FADE) {
      // Al volver al principio se corta sin fundido, para que se note que arranca de nuevo.
      if (isLast) paint(frames[shown]); else paint(frames[shown], frames[next], (el - hold) / FADE);
    } else {
      shown = next;
      phaseStart = now;
      paint(frames[shown]);
      updateBar();
    }
  }
  requestAnimationFrame(tick);

  const PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M8 5.5v13l10.5-6.5z"/></svg>';
  const PAUSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>';
  function setPlaying(on) {
    playing = on;
    phaseStart = performance.now();
    $('play').innerHTML = on ? PAUSE_ICON : PLAY_ICON;
    $('play').setAttribute('aria-label', on ? 'Pausar' : 'Reproducir');
  }
  $('play').addEventListener('click', () => setPlaying(!playing));
  $('bar').addEventListener('click', (e) => {
    const b = e.target.closest('i');
    if (!b) return;
    shown = +b.dataset.i;
    setPlaying(false);
    updateBar();
  });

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

  // La imagen con foto de fondo (foto.js) también muestra el último cuadro del radar.
  window.ClimaCaptura = {
    antes() {
      const wasPlaying = playing;
      setPlaying(false);
      shown = Math.max(0, frames.length - 1);
      paint(frames[shown]);
      updateBar();
      return () => setPlaying(wasPlaying);
    },
  };

  // La imagen para compartir muestra el último cuadro del radar.
  const shareBtn = $('share-btn');
  shareBtn.addEventListener('click', async () => {
    shareBtn.disabled = true;
    const wasPlaying = playing;
    setPlaying(false);
    shown = Math.max(0, frames.length - 1);
    paint(frames[shown]);
    updateBar();
    setStatus('Generando imagen…');
    try {
      const blob = await window.htmlToImage.toBlob(card, {
        width: 1080, height: 1920, pixelRatio: 1,
        style: { transform: 'none', borderRadius: '0' },
        filter: (n) => !(n.classList && n.classList.contains('r-zbtn')),
      });
      const file = new File([blob], 'radar-' + new Date().toISOString().slice(0, 16).replace(':', '') + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Radar en Córdoba' });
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
      setPlaying(wasPlaying);
    }
  });

  // ---------- Tarjeta privada (en prueba): solo para usuarios habilitados ----------
  // Los datos del radar son públicos; esto solo evita que otros vean la tarjeta mientras se prueba.
  const lockEl = $('lock');
  const allowed = () => !!(window.ClimaPrivado && window.ClimaPrivado.allowed());
  let started = false;
  function setLocked(on) {
    card.classList.toggle('locked', on);
    lockEl.hidden = !on;
    if (on) setStatus(''); else start();
  }

  // ---------- Arranque y actualización ----------
  drawOverlay();
  render();
  drawBase();
  function start() {
    if (started) return;
    started = true;
    loadRadar();
    loadSat();
    loadForecast();
    // Radar: se revisa cada 2,5 min si hay un cuadro nuevo (RainViewer publica cada 10 min).
    setInterval(() => { if (!document.hidden && !card.classList.contains('locked')) loadRadar(); }, 150000);
    setInterval(() => { if (!document.hidden && !card.classList.contains('locked')) loadSat(); }, 5 * 60000);
    setInterval(() => { if (!document.hidden && !card.classList.contains('locked')) loadForecast(); }, 15 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !card.classList.contains('locked')) { loadRadar(); render(); } });
  }
  // privado.js se carga después de este archivo: se espera a que esté todo.
  document.addEventListener('DOMContentLoaded', () => {
    setLocked(!allowed());
    window.addEventListener('clima-privado', () => setLocked(!allowed()));
    // Se confirma con la cuenta (por si la sesión cambió o venció).
    if (window.ClimaPrivado && window.supabase && typeof SUPABASE_URL !== 'undefined') {
      window.ClimaPrivado.check(window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY));
    }
  });
})();
