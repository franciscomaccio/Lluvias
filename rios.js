(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const DAYS = 30;              // historia que se muestra al tocar un río
  const CRECIDA_M = 0.5;        // metros por encima de lo normal (mediana de 30 días) para hablar de crecida
  const MOV_M = 0.05;           // cambio mínimo en 6 h para decir que sube o baja
  const STALE_H = 12;           // sin datos hace más de esto: se marca "sin datos"
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const $ = (id) => document.getElementById(id);

  // ---------- Escalado de la tarjeta 1080×1920 ----------
  const stage = $('stage');
  const card = $('card');
  function fit() {
    const w = stage.getBoundingClientRect().width;
    card.style.transform = 'scale(' + (w / 1080) + ')';
  }
  new ResizeObserver(fit).observe(stage);

  // ---------- Formato ----------
  const fmt = (v, d = 0) => Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const signed = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d);
  const cm = (m) => {
    const c = Math.round(m * 100);
    return Math.abs(c) < 100 ? signed(c, 0) + ' cm' : signed(m, 2) + ' m';
  };
  const longDate = (d) => {
    const t = d.toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  const hourOf = (d) => d.toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  const ago = (ms) => {
    const h = Math.round(ms / 3600000);
    return h < 1 ? 'hace minutos' : h < 24 ? 'hace ' + h + ' h' : 'hace ' + Math.round(h / 24) + ' d';
  };

  // ---------- Datos ----------
  let rivers = []; // { id, river, place, data:[{t, v}], last, d6, base, state }

  async function load() {
    const since = new Date(Date.now() - DAYS * 86400000).toISOString();
    const { data: st, error } = await client.from('river_stations')
      .select('series_id, river, place, sort').eq('active', true).order('sort');
    if (error || !st || !st.length) { setStatus('No se pudieron cargar los ríos.'); return; }
    // Una consulta por estación: cada una tiene hasta ~720 lecturas en 30 días.
    const all = await Promise.all(st.map(s => client.from('river_readings')
      .select('observed_at, level_m').eq('series_id', s.series_id)
      .gte('observed_at', since).order('observed_at', { ascending: true }).limit(2000)));
    rivers = st.map((s, i) => analyze(s, (all[i].data || []).map(r => ({ t: new Date(r.observed_at).getTime(), v: Number(r.level_m) }))));
    setStatus('');
    render();
  }

  // Valor más cercano a un momento dado (sin pasarse).
  function at(data, t) {
    let best = null;
    for (const p of data) { if (p.t <= t) best = p; else break; }
    return best;
  }
  function median(a) {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function analyze(s, data) {
    const r = { id: s.series_id, river: s.river, place: s.place, data };
    if (!data.length) { r.state = 'nodata'; return r; }
    r.last = data[data.length - 1];
    const p6 = at(data, r.last.t - 6 * 3600000);
    r.d6 = p6 ? r.last.v - p6.v : 0;
    r.base = median(data.map(p => p.v));
    r.over = r.last.v - r.base;
    r.max = data.reduce((a, p) => p.v > a.v ? p : a, data[0]);
    const stale = Date.now() - r.last.t > STALE_H * 3600000;
    r.state = stale ? 'stale'
      : r.over >= CRECIDA_M ? 'crecida'
      : r.d6 >= MOV_M ? 'sube'
      : r.d6 <= -MOV_M ? 'baja' : 'estable';
    return r;
  }

  const STATE_TXT = { crecida: 'Crecida', sube: 'Sube', baja: 'Baja', estable: 'Estable', stale: 'Sin datos recientes', nodata: 'Sin datos' };

  // ---------- Selección (gráfico de 30 días) ----------
  let selected = Number(location.hash.slice(1)) || null;
  function select(id) {
    selected = id === selected ? null : id;
    history.replaceState(null, '', selected ? '#' + selected : location.pathname + location.search);
    render();
  }
  $('grid').addEventListener('click', (e) => {
    const t = e.target.closest('.d-tile');
    if (t) select(Number(t.dataset.id));
  });

  // ---------- Render ----------
  // Si el texto de la derecha no entra al lado del número grande, se achica de a poco
  // (primero ese texto, después el número) para que nunca se corte en el margen.
  function fitHero() {
    const hero = document.querySelector('.r-hero');
    const side = hero.querySelector('.d-hero-side');
    const lines = side.querySelectorAll('.c-line');
    const main = $('v-state');
    lines.forEach(l => { l.style.fontSize = ''; });
    main.style.fontSize = '';
    const over = () => hero.scrollWidth > hero.clientWidth + 1 || side.scrollWidth > side.clientWidth + 1;
    for (let f = 32; over() && f >= 24; f -= 2) lines.forEach(l => { l.style.fontSize = f + 'px'; });
    const base = parseFloat(getComputedStyle(main).fontSize);
    for (let f = base - 6; over() && f >= base * 0.7; f -= 6) main.style.fontSize = f + 'px';
  }
  // Con la letra definitiva (Fraunces) los anchos cambian: se vuelve a medir.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (rivers.length) fitHero(); });

  function render() {
    const ok = rivers.filter(r => r.last);
    if (!ok.length) { setStatus('Todavía no hay alturas cargadas.'); return; }
    const newest = Math.max(...ok.map(r => r.last.t));
    $('c-date').textContent = 'Alturas del ' + longDate(new Date(newest)).toLowerCase();
    $('c-upd').classList.toggle('stale', Date.now() - newest > STALE_H * 3600000);
    $('c-age').textContent = 'dato ' + ago(Date.now() - newest);

    const sel = rivers.find(r => r.id === selected && r.last) || null;
    card.classList.toggle('picked', !!sel);
    $('chart-sec').hidden = !sel;

    if (sel) {
      $('h-label').textContent = sel.river + ' · ' + sel.place;
      $('v-state').innerHTML = fmt(sel.last.v, 2) + '<span class="unit">m</span>';
      $('v-state').className = 'r-main num';
      $('v-l1').innerHTML = 'En 6 h <b>' + cm(sel.d6) + '</b>';
      $('v-l2').innerHTML = 'Normal <b>' + fmt(sel.base, 2) + ' m</b>';
      $('chart-title').textContent = 'Altura en los últimos ' + DAYS + ' días · metros';
      renderChart(sel);
    } else {
      const live = ok.filter(r => r.state !== 'stale');
      const crec = live.filter(r => r.state === 'crecida');
      const up = live.filter(r => r.state === 'sube');
      $('h-label').textContent = 'Estado de los ríos';
      $('v-state').className = 'r-main ' + (crec.length ? 'crecida' : up.length ? 'sube' : 'ok');
      $('v-state').textContent = crec.length ? (crec.length === 1 ? '1 en crecida' : crec.length + ' en crecida')
        : up.length ? (up.length === 1 ? '1 en subida' : up.length + ' en subida')
        : 'Sin crecidas';
      const riser = [...live].sort((a, b) => b.d6 - a.d6)[0];
      const high = [...live].sort((a, b) => b.over - a.over)[0];
      // Solo se nombra un río si el cambio es apreciable.
      $('v-l1').innerHTML = riser && riser.d6 >= MOV_M ? 'Sube más <b>' + esc(riser.river) + ' ' + cm(riser.d6) + '</b>' : 'Ninguno sube';
      $('v-l2').innerHTML = high && high.over >= 0.1 ? 'Más alto <b>' + esc(high.river) + ' ' + cm(high.over) + '</b>' : 'Niveles normales';
    }
    fitHero();

    $('grid').innerHTML = rivers.map((r, i) => {
      const head = '<button type="button" class="d-tile r-tile s-' + r.state + (r.id === selected ? ' on' : '') +
        '" data-id="' + r.id + '" aria-label="Ver la altura de ' + esc(r.river) + ' en ' + esc(r.place) + '">';
      if (!r.last) return head + '<div class="t-label">' + esc(r.river) + '</div><div class="r-place">' + esc(r.place) + '</div><div class="r-chip">Sin datos</div></button>';
      if (sel) {
        return head + '<div class="t-label">' + esc(r.river) + '</div>' +
          '<div class="r-lvl sm">' + fmt(r.last.v, 2) + '<small>m</small></div></button>';
      }
      const arrow = r.d6 >= MOV_M ? '▲ ' : r.d6 <= -MOV_M ? '▼ ' : '';
      return head +
        '<div class="t-label">' + esc(r.river) + '</div>' +
        '<div class="r-place">' + esc(r.place) + '</div>' +
        '<div class="r-lvl">' + fmt(r.last.v, 2) + '<small>m</small></div>' + spark(r, i) +
        '<div class="r-state">' + (r.state === 'stale' ? 'Sin datos · ' + ago(Date.now() - r.last.t)
          : '<b>' + STATE_TXT[r.state] + '</b> · ' + arrow + cm(r.d6) + ' en 6 h') + '</div>' +
        '</button>';
    }).join('');
    $('foot-note').textContent = sel ? 'Punteado: altura normal (mediana de 30 días)'
      : 'Curvas: 48 h · crecida: +' + fmt(CRECIDA_M * 100) + ' cm sobre lo normal';
  }

  // Mini curva de las últimas 48 h.
  function spark(r, uid) {
    const W = 240, H = 62, t1 = r.last.t, t0 = t1 - 48 * 3600000;
    const pts = r.data.filter(p => p.t >= t0);
    if (pts.length < 2) return '';
    let lo = Math.min(...pts.map(p => p.v), r.base), hi = Math.max(...pts.map(p => p.v), r.base);
    if (hi - lo < 0.1) { const m = (hi + lo) / 2; lo = m - 0.05; hi = m + 0.05; }
    const x = (t) => ((t - t0) / (t1 - t0)) * W;
    const y = (v) => 6 + (1 - (v - lo) / (hi - lo)) * (H - 12);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    const area = line + ' L' + W + ' ' + H + ' L' + x(pts[0].t).toFixed(1) + ' ' + H + ' Z';
    const yb = y(r.base).toFixed(1);
    return '<svg class="r-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="sg' + uid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" y1="' + yb + '" x2="' + W + '" y2="' + yb + '" stroke="rgba(255,255,255,.25)" stroke-width="2" stroke-dasharray="5 6"/>' +
      '<path d="' + area + '" fill="url(#sg' + uid + ')"/>' +
      '<path d="' + line + '" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + x(r.last.t).toFixed(1) + '" cy="' + y(r.last.v).toFixed(1) + '" r="6" fill="currentColor"/></svg>';
  }

  // Altura de los últimos 30 días con la altura normal punteada.
  function renderChart(r) {
    const wrap = $('chart');
    const W = 912, H = 600, PAD_T = 60, PAD_B = 56;
    const t1 = Date.now(), t0 = t1 - DAYS * 86400000;
    const vals = r.data.map(p => p.v);
    let lo = Math.min(...vals, r.base), hi = Math.max(...vals, r.base);
    const pad = Math.max(0.1, (hi - lo) * 0.12);
    lo -= pad; hi += pad;
    const x = (t) => ((t - t0) / (t1 - t0)) * W;
    const y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
    const xy = r.data.map(p => [x(p.t), y(p.v)]);
    const line = xy.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const base = H - PAD_B;
    const area = line + ' L' + xy[xy.length - 1][0].toFixed(1) + ' ' + base + ' L' + xy[0][0].toFixed(1) + ' ' + base + ' Z';
    const yb = y(r.base);
    const iMax = vals.indexOf(Math.max(...vals));
    const [mx, my] = xy[iMax];
    const anchor = mx < 120 ? 'start' : mx > W - 120 ? 'end' : 'middle';
    const maxDate = new Date(r.data[iMax].t).toLocaleDateString('es-AR', { timeZone: TZ, day: 'numeric', month: 'short' }).replace('.', '');
    // Marcas semanales en el eje.
    let ticks = '';
    for (let d = 0; d <= DAYS; d += 7) {
      const t = t1 - d * 86400000;
      const lbl = d === 0 ? 'hoy' : new Date(t).toLocaleDateString('es-AR', { timeZone: TZ, day: 'numeric', month: 'short' }).replace('.', '');
      ticks += '<text class="bar-label" x="' + x(t).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (d === 0 ? 'end' : 'middle') + '">' + lbl + '</text>';
    }
    const last = xy[xy.length - 1];
    wrap.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Altura del río ' + esc(r.river) + ' en los últimos ' + DAYS + ' días">' +
      '<defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4ec" stop-opacity=".30"/><stop offset="1" stop-color="#7cc4ec" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" y1="' + base + '" x2="' + W + '" y2="' + base + '" stroke="rgba(255,255,255,.12)" stroke-width="2"/>' +
      '<line x1="0" y1="' + yb.toFixed(1) + '" x2="' + W + '" y2="' + yb.toFixed(1) + '" stroke="#9fd8f5" stroke-opacity=".6" stroke-width="3" stroke-dasharray="12 10"/>' +
      '<text x="0" y="' + (yb - 12).toFixed(1) + '" fill="#9fd8f5" font-size="24" font-family="IBM Plex Mono, monospace">normal ' + fmt(r.base, 2) + '</text>' +
      '<path d="' + area + '" fill="url(#rg)"/>' +
      '<path d="' + line + '" fill="none" stroke="#7cc4ec" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="8" fill="#7cc4ec" stroke="#0c1820" stroke-width="4"/>' +
      '<text x="' + mx.toFixed(1) + '" y="' + (my - 20).toFixed(1) + '" text-anchor="' + anchor + '" fill="#f2f6f8" font-size="28" font-family="IBM Plex Mono, monospace">' + fmt(vals[iMax], 2) + ' · ' + maxDate + '</text>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="8" fill="#f2f6f8" stroke="#0c1820" stroke-width="4"/>' +
      ticks +
      '<line class="xh" x1="0" x2="0" y1="0" y2="' + base + '" stroke="rgba(255,255,255,.4)" stroke-width="2" visibility="hidden"/>' +
      '<circle class="xp" r="9" fill="#7cc4ec" stroke="#0c1820" stroke-width="4" visibility="hidden"/>' +
      '</svg><div class="tip" hidden></div>';

    // Al tocar o pasar el mouse: línea vertical con el día, la hora y la altura en ese momento.
    hoverCursor(wrap, W, xy, (i) => {
      const d = new Date(r.data[i].t);
      return d.toLocaleDateString('es-AR', { timeZone: TZ, day: 'numeric', month: 'short' }).replace('.', '') + ' ' + hourOf(d) +
        ' · ' + fmt(vals[i], 2) + ' m';
    });
  }

  // Marcador al tocar el gráfico (igual que Estación y Adentro): busca el punto más cercano en x.
  function hoverCursor(wrap, W, xy, text) {
    const svg = wrap.querySelector('svg');
    const xh = wrap.querySelector('.xh');
    const xp = wrap.querySelector('.xp');
    const tip = wrap.querySelector('.tip');
    function show(e) {
      const rc = svg.getBoundingClientRect();
      const px = Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width)) * W;
      let i = 0;
      xy.forEach((q, k) => { if (Math.abs(q[0] - px) < Math.abs(xy[i][0] - px)) i = k; });
      const [qx, qy] = xy[i];
      xh.setAttribute('x1', qx); xh.setAttribute('x2', qx); xh.setAttribute('visibility', 'visible');
      xp.setAttribute('cx', qx); xp.setAttribute('cy', qy); xp.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.style.left = Math.min(85, Math.max(15, qx / W * 100)) + '%';
      tip.textContent = text(i);
    }
    function hide() { xh.setAttribute('visibility', 'hidden'); xp.setAttribute('visibility', 'hidden'); tip.hidden = true; }
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerleave', hide);
  }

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
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
      const file = new File([blob], 'rios-' + day + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Ríos de Córdoba' });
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

  // ---------- Inicio ----------
  load();
  setInterval(load, 15 * 60 * 1000);
})();
