(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const HOME = { name: 'Malagueño', lon: -64.36, lat: -31.46 };
  const CITIES = [
    { name: 'Cruz del Eje', lon: -64.80, lat: -30.72 },
    { name: 'Villa María', lon: -63.24, lat: -32.41 },
    { name: 'Río Cuarto', lon: -64.35, lat: -33.13 },
    { name: 'Laboulaye', lon: -63.39, lat: -34.13 },
  ];
  // Clases de peligro según el valor del FWI (escala europea EFFIS, la misma idea que el SMN).
  const CLASSES = [
    { name: 'Bajo', min: 0, color: [63, 174, 122] },
    { name: 'Moderado', min: 5.2, color: [200, 214, 85] },
    { name: 'Alto', min: 11.2, color: [245, 194, 66] },
    { name: 'Muy alto', min: 21.3, color: [240, 130, 54] },
    { name: 'Extremo', min: 38, color: [217, 58, 47] },
  ];
  const STEP = 0.33, LON0 = -65.605, LAT0 = -29.665; // grilla de la función fire-sync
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

  const fmt = (v, d = 0) => Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const classOf = (fwi) => { let c = CLASSES[0]; for (const k of CLASSES) if (fwi >= k.min) c = k; return c; };
  const rgb = (c, a = 1) => 'rgba(' + c.join(',') + ',' + a + ')';
  const longDate = (s) => {
    const t = new Date(s + 'T12:00:00-03:00').toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    return t.charAt(0).toUpperCase() + t.slice(1);
  };

  // Color continuo entre clases (para que el mapa se vea como mapa de calor).
  function colorAt(fwi) {
    for (let i = CLASSES.length - 1; i >= 0; i--) {
      if (fwi >= CLASSES[i].min) {
        const a = CLASSES[i], b = CLASSES[i + 1];
        if (!b) return a.color;
        const f = Math.min(1, (fwi - a.min) / (b.min - a.min)) ** 2.2; // casi todo el tramo con el color de la clase
        return a.color.map((v, k) => Math.round(v + (b.color[k] - v) * f * 0.6));
      }
    }
    return CLASSES[0].color;
  }

  // ---------- Proyección del mapa ----------
  const B = { w: -65.85, e: -61.70, n: -29.42, s: -35.08 };
  const KX = Math.cos(32.25 * Math.PI / 180);
  const MAP_H = 940;
  const MAP_W = Math.round(MAP_H * ((B.e - B.w) * KX) / (B.n - B.s));
  const px = (lon) => (lon - B.w) / (B.e - B.w) * MAP_W;
  const py = (lat) => (B.n - lat) / (B.n - B.s) * MAP_H;
  const outlinePath = 'M' + OUTLINE.map(p => px(p[0]).toFixed(1) + ' ' + py(p[1]).toFixed(1)).join(' L') + ' Z';

  function inside(lon, lat) {
    let c = false;
    for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
      const [xi, yi] = OUTLINE[i], [xj, yj] = OUTLINE[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }

  // ---------- Datos ----------
  let days = [], grids = {}, rowsByDay = {}, spots = [], computedAt = null, dayIdx = 0;

  async function load() {
    const since = new Date(Date.now() - 48 * 3600000).toISOString();
    const [fd, fh] = await Promise.all([
      client.from('fire_danger').select('day, lon, lat, fwi, temp_c, rh, wind_kmh, computed_at').order('day').limit(2000),
      client.from('fire_hotspots').select('lat, lon, acq_at, frp').gte('acq_at', since).limit(5000),
    ]);
    if (fd.error || !fd.data || !fd.data.length) { setStatus('No se pudo cargar el peligro de incendio.'); return; }
    rowsByDay = {};
    for (const r of fd.data) (rowsByDay[r.day] = rowsByDay[r.day] || []).push(r);
    days = Object.keys(rowsByDay).sort().slice(0, 2);
    grids = {};
    days.forEach(d => { grids[d] = buildGrid(rowsByDay[d]); });
    computedAt = fd.data.reduce((a, r) => r.computed_at > a ? r.computed_at : a, '');
    spots = (fh.data || []).filter(p => inside(p.lon, p.lat));
    setStatus('');
    render();
  }

  // Grilla regular de FWI; los huecos se completan con el vecino más cercano.
  function buildGrid(rows) {
    let cols = 0, nrows = 0;
    const cells = rows.map(r => ({ i: Math.round((r.lon - LON0) / STEP), j: Math.round((LAT0 - r.lat) / STEP), r }));
    cells.forEach(c => { cols = Math.max(cols, c.i + 1); nrows = Math.max(nrows, c.j + 1); });
    const g = Array.from({ length: nrows }, () => new Array(cols).fill(null));
    cells.forEach(c => { if (c.i >= 0 && c.j >= 0) g[c.j][c.i] = Number(c.r.fwi); });
    for (let pass = 0; pass < cols + nrows; pass++) {
      let missing = 0;
      const copy = g.map(row => row.slice());
      for (let j = 0; j < nrows; j++) for (let i = 0; i < cols; i++) {
        if (g[j][i] != null) continue;
        const n = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dj, di]) => (g[j + dj] || [])[i + di]).filter(v => v != null);
        if (n.length) copy[j][i] = n.reduce((a, b) => a + b, 0) / n.length; else missing++;
      }
      for (let j = 0; j < nrows; j++) g[j] = copy[j];
      if (!missing) break;
    }
    return { g, cols, nrows };
  }

  function fwiAt(grid, lon, lat) {
    const { g, cols, nrows } = grid;
    const fi = Math.max(0, Math.min(cols - 1.001, (lon - LON0) / STEP));
    const fj = Math.max(0, Math.min(nrows - 1.001, (LAT0 - lat) / STEP));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const v = (jj, ii) => g[jj][ii] ?? 0;
    return v(j, i) * (1 - a) * (1 - b) + v(j, i + 1) * a * (1 - b) + v(j + 1, i) * (1 - a) * b + v(j + 1, i + 1) * a * b;
  }

  function nearestRow(day, lon, lat) {
    let best = null, bd = Infinity;
    for (const r of rowsByDay[day] || []) {
      const d = (r.lon - lon) ** 2 + (r.lat - lat) ** 2;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }

  // Imagen del mapa de calor (se recorta con el contorno de la provincia).
  const heatCache = {};
  function heatImage(day) {
    if (heatCache[day]) return heatCache[day];
    const S = 2; // un píxel cada 2 de la tarjeta; el navegador lo suaviza al agrandar
    const w = Math.ceil(MAP_W / S), h = Math.ceil(MAP_H / S);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(w, h);
    const counts = CLASSES.map(() => 0);
    let total = 0;
    for (let y = 0; y < h; y++) {
      const lat = B.n - (y * S + S / 2) / MAP_H * (B.n - B.s);
      for (let x = 0; x < w; x++) {
        const lon = B.w + (x * S + S / 2) / MAP_W * (B.e - B.w);
        const f = fwiAt(grids[day], lon, lat);
        const c = colorAt(f);
        const k = (y * w + x) * 4;
        img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 235;
        if (inside(lon, lat)) { counts[CLASSES.indexOf(classOf(f))]++; total++; }
      }
    }
    ctx.putImageData(img, 0, 0);
    heatCache[day] = { url: cv.toDataURL('image/png'), share: counts.map(c => total ? c / total : 0) };
    return heatCache[day];
  }

  // ---------- Render ----------
  function render() {
    if (!days.length) return;
    dayIdx = Math.min(dayIdx, days.length - 1);
    const day = days[dayIdx];
    const heat = heatImage(day);
    const f = fwiAt(grids[day], HOME.lon, HOME.lat);
    const cls = classOf(f);

    $('c-date').textContent = (dayIdx === 0 ? '' : 'Pronóstico · ') + longDate(day);
    const ageH = computedAt ? (Date.now() - new Date(computedAt).getTime()) / 3600000 : 99;
    $('c-upd').classList.toggle('stale', ageH > 14);
    $('c-age').textContent = computedAt ? new Date(computedAt).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }) + ' h' : '—';

    $('h-label').textContent = 'Peligro ' + (dayIdx === 0 ? 'hoy' : 'mañana') + ' en ' + HOME.name;
    $('v-class').textContent = cls.name;
    $('v-class').style.color = rgb(cls.color);
    $('v-l1').innerHTML = 'Índice FWI <b>' + fmt(f, 1) + '</b>';
    const other = days[dayIdx === 0 ? 1 : 0];
    if (other) {
      const oc = classOf(fwiAt(grids[other], HOME.lon, HOME.lat));
      $('v-l2').innerHTML = (dayIdx === 0 ? 'Mañana ' : 'Hoy ') + '<b style="color:' + rgb(oc.color) + '">' + oc.name + '</b>';
    } else $('v-l2').innerHTML = '&nbsp;';

    // Mapa
    const now = Date.now();
    const dots = spots.map(p => {
      const recent = now - new Date(p.acq_at).getTime() < 24 * 3600000;
      const x = px(p.lon).toFixed(1), y = py(p.lat).toFixed(1);
      return '<circle cx="' + x + '" cy="' + y + '" r="' + (recent ? 22 : 15) + '" fill="url(#spot)" opacity="' + (recent ? 1 : .55) + '"/>' +
        '<circle cx="' + x + '" cy="' + y + '" r="' + (recent ? 6 : 4.5) + '" fill="#fff4cc" stroke="#7a1d0c" stroke-width="2" opacity="' + (recent ? 1 : .7) + '"/>';
    }).join('');
    const city = (c, home) => {
      const x = px(c.lon), y = py(c.lat);
      const right = x < MAP_W - 170;
      return (home
        ? '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="13" fill="none" stroke="#fff" stroke-width="4"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5" fill="#fff"/>'
        : '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5" fill="rgba(20,10,6,.75)"/>') +
        '<text x="' + (x + (right ? 20 : -20)).toFixed(1) + '" y="' + (y + 9).toFixed(1) + '" text-anchor="' + (right ? 'start' : 'end') + '" class="f-city' + (home ? ' home' : '') + '">' + c.name + '</text>';
    };
    $('map').innerHTML = '<svg viewBox="0 0 ' + MAP_W + ' ' + MAP_H + '" width="' + MAP_W + '" height="' + MAP_H + '" role="img" aria-label="Mapa de peligro de incendio en Córdoba">' +
      '<defs><clipPath id="prov"><path d="' + outlinePath + '"/></clipPath>' +
      '<radialGradient id="spot"><stop offset="0" stop-color="#ffb347" stop-opacity=".95"/><stop offset=".45" stop-color="#ff5a1f" stop-opacity=".55"/><stop offset="1" stop-color="#ff3d00" stop-opacity="0"/></radialGradient>' +
      '<filter id="shadow" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="10" stdDeviation="18" flood-color="#000" flood-opacity=".5"/></filter></defs>' +
      '<path d="' + outlinePath + '" fill="#1b0f0b" filter="url(#shadow)"/>' +
      '<image href="' + heat.url + '" x="0" y="0" width="' + MAP_W + '" height="' + MAP_H + '" preserveAspectRatio="none" clip-path="url(#prov)"/>' +
      '<path d="' + outlinePath + '" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="3" stroke-linejoin="round"/>' +
      CITIES.map(c => city(c, false)).join('') + city(HOME, true) + dots + '</svg>';

    // Leyenda con el % del territorio en cada clase
    $('legend').innerHTML = CLASSES.slice().reverse().map(c => {
      const i = CLASSES.indexOf(c);
      return '<div class="f-row' + (c === cls ? ' on' : '') + '"><span class="f-sw" style="background:' + rgb(c.color) + '"></span>' +
        '<span class="f-name">' + c.name + '</span><span class="f-pct">' + fmt(heat.share[i] * 100) + '%</span></div>';
    }).join('');
    document.querySelectorAll('.f-day').forEach(b => {
      b.classList.toggle('on', +b.dataset.d === dayIdx);
      b.disabled = +b.dataset.d >= days.length;
    });

    // Fichas
    const f24 = spots.filter(p => now - new Date(p.acq_at).getTime() < 24 * 3600000).length;
    $('v-f24').textContent = fmt(f24);
    $('v-f48').textContent = fmt(spots.length) + ' en 48 h';
    const hi = heat.share[2] + heat.share[3] + heat.share[4];
    $('v-high').innerHTML = fmt(hi * 100) + '<small>%</small>';
    const r = nearestRow(day, HOME.lon, HOME.lat);
    if (r) {
      $('v-wx').innerHTML = fmt(r.temp_c) + '°<small> · ' + fmt(r.rh) + '%</small>';
      $('v-wx2').textContent = 'viento ' + fmt(r.wind_kmh) + ' km/h';
    }
  }

  $('days').addEventListener('click', (e) => {
    const b = e.target.closest('.f-day');
    if (b && !b.disabled) { dayIdx = +b.dataset.d; render(); }
  });

  function setStatus(t) { $('status').textContent = t; }

  // ---------- Modo historia y compartir ----------
  const modeBtn = $('mode-btn');
  function setStory(on) {
    document.body.classList.toggle('story', on);
    // Ícono de pantalla completa: esquinas hacia afuera para entrar, hacia adentro para salir.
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
      });
      const file = new File([blob], 'incendios-' + (days[dayIdx] || 'hoy') + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Incendios en Córdoba' });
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
  setInterval(load, 30 * 60 * 1000);
})();
