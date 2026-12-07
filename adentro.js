// Tarjeta privada "Adentro": sensor interior de la consola Ecowitt.
// Los datos están en indoor_readings, que solo devuelve filas a usuarios habilitados (RLS).
(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const STALE_MIN = 20;
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const $ = (id) => document.getElementById(id);
  if (window.ClimaAvisos) window.ClimaAvisos.init(client);

  // ---------- Escalado de la tarjeta 1080×1920 ----------
  const stage = $('stage');
  const card = $('card');
  function fit() {
    const w = stage.getBoundingClientRect().width;
    card.style.transform = 'scale(' + (w / 1080) + ')';
  }
  new ResizeObserver(fit).observe(stage);

  // ---------- Formato ----------
  const isNum = (v) => v !== null && v !== undefined && v !== '' && !isNaN(v);
  const fmt = (v, d = 0) => !isNum(v) ? '—'
    : Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const b = (t) => '<b>' + t + '</b>';
  const sep = '<span class="sep"></span>';
  const dateLabel = (d) => {
    const s = d.toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const timeLabel = (d) => d.toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
  const signed = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d);

  function comfort(h) {
    if (!isNum(h)) return '';
    if (h < 30) return 'Muy seco';
    if (h < 40) return 'Seco';
    if (h <= 60) return 'Confortable';
    if (h <= 70) return 'Húmedo';
    return 'Muy húmedo';
  }

  // ---------- Datos ----------
  let inside = [];  // últimas 24 h, ascendente
  let outside = []; // ídem, de station_readings
  let loaded = false;

  function setStatus(t) { $('status').textContent = t; }
  function setLocked(on) {
    card.classList.toggle('locked', on);
    $('lock').hidden = !on;
    if (on) setStatus('');
  }

  async function load() {
    const ok = await window.ClimaPrivado.check(client);
    if (!ok) { setLocked(true); render(); return; }
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const [inn, out] = await Promise.all([
      client.from('indoor_readings').select('observed_at, temp_c, humidity, feels_like_c, dew_point_c')
        .gte('observed_at', since).order('observed_at', { ascending: true }).limit(1000),
      client.from('station_readings').select('observed_at, temp_c, humidity, dew_point_c')
        .gte('observed_at', since).order('observed_at', { ascending: true }).limit(1000),
    ]);
    if (inn.error) { setStatus('No se pudieron cargar los datos de adentro.'); return; }
    inside = inn.data || [];
    outside = out.data || [];
    loaded = true;
    setLocked(false);
    render();
  }

  // Valor de una métrica en una lectura de adentro, buscando la de afuera más cercana si hace falta.
  const tOf = (r) => new Date(r.observed_at).getTime();
  function outsideAt(t) {
    let best = null;
    for (const o of outside) if (!best || Math.abs(tOf(o) - t) < Math.abs(tOf(best) - t)) best = o;
    return best && Math.abs(tOf(best) - t) < 15 * 60000 ? best : null;
  }

  // Métricas: tocar una tarjetita la hace el dato principal y cambia el gráfico (como en la Estación).
  // src 'in' = adentro, 'out' = afuera, 'diff' = adentro − afuera. pair = la otra serie del gráfico.
    const METRICS = [
    { key: 'temperatura', label: 'Temperatura', hero: 'Temperatura de la casa', src: 'in', col: 'temp_c', dec: 1, deg: true,
      pair: { src: 'out', col: 'temp_c', name: 'afuera' }, sub: () => 'Adentro' },
    { key: 'humedad', label: 'Humedad', hero: 'Humedad de la casa', src: 'in', col: 'humidity', dec: 0, unit: '%',
      pair: { src: 'out', col: 'humidity', name: 'afuera' }, sub: (r) => comfort(r.humidity) },
    { key: 'sensacion', label: 'Sensación', hero: 'Sensación térmica adentro', src: 'in', col: 'feels_like_c', dec: 1, deg: true,
      pair: { src: 'in', col: 'temp_c', name: 'temperatura' }, sub: () => 'Térmica adentro' },
    { key: 'rocio', label: 'Rocío', hero: 'Punto de rocío adentro', src: 'in', col: 'dew_point_c', dec: 1, deg: true,
      pair: { src: 'out', col: 'dew_point_c', name: 'afuera' },
      sub: (r) => !isNum(r.dew_point_c) ? '' : r.dew_point_c >= 18 ? 'Pesado' : 'Agradable' },
    { key: 'afuera', label: 'Afuera', hero: 'Temperatura afuera', src: 'out', col: 'temp_c', dec: 1, deg: true,
      pair: { src: 'in', col: 'temp_c', name: 'adentro' }, sub: (r, o) => o ? 'Humedad ' + fmt(o.humidity) + ' %' : '' },
    { key: 'hum-afuera', label: 'Hum. afuera', hero: 'Humedad afuera', src: 'out', col: 'humidity', dec: 0, unit: '%',
      pair: { src: 'in', col: 'humidity', name: 'adentro' }, sub: (r, o) => o ? comfort(o.humidity) : '' },
    { key: 'diferencia', label: 'Diferencia', hero: 'Adentro menos afuera', src: 'diff', col: 'temp_c', dec: 1, deg: true, signed: true,
      sub: (r, o, v) => v === null ? '' : (v >= 0 ? 'Más cálido adentro' : 'Más fresco adentro') },
  ];
  const byKey = Object.fromEntries(METRICS.map(m => [m.key, m]));
  let selected = byKey[location.hash.slice(1)] ? location.hash.slice(1) : 'temperatura';
  function select(key) {
    selected = key;
    history.replaceState(null, '', key === 'temperatura' ? location.pathname + location.search : '#' + key);
    render();
  }

  // Serie [{t, v}] de una métrica en las últimas 24 h.
  function series(src, col) {
    if (src === 'in') return inside.filter(r => isNum(r[col])).map(r => ({ t: tOf(r), v: Number(r[col]) }));
    if (src === 'out') return outside.filter(r => isNum(r[col])).map(r => ({ t: tOf(r), v: Number(r[col]) }));
    return inside.filter(r => isNum(r[col])).map(r => {
      const o = outsideAt(tOf(r));
      return o && isNum(o[col]) ? { t: tOf(r), v: Number(r[col]) - Number(o[col]) } : null;
    }).filter(Boolean);
  }
  const lastOf = (arr) => arr.length ? arr[arr.length - 1].v : null;
  const fmtM = (m, v) => v === null ? '—' : (m.signed ? signed(v, m.dec) : fmt(v, m.dec));
  const unitM = (m) => m.deg ? '°' : (m.unit ? ' ' + m.unit : '');

  function todayRange(arr) {
    const today = dayKey(new Date());
    const v = arr.filter(p => dayKey(new Date(p.t)) === today).map(p => p.v);
    return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null;
  }
  // Variación en las últimas 3 h.
  function trend3h(arr) {
    if (arr.length < 2) return null;
    const last = arr[arr.length - 1];
    const past = arr.find(p => p.t >= last.t - 3 * 3600 * 1000);
    return past && past !== last ? last.v - past.v : null;
  }

  // ---------- Render ----------
  function render() {
    const now = new Date();
    $('c-date').textContent = dateLabel(now);
    const last = inside[inside.length - 1];
    if (!last) {
      if (!card.classList.contains('locked') && loaded) setStatus('Todavía no hay lecturas de adentro.');
      $('c-age').textContent = '—';
      return;
    }
    setStatus('');
    const at = new Date(last.observed_at);
    const ageMin = (now - at) / 60000;
    const live = $('c-upd');
    live.classList.toggle('stale', ageMin > STALE_MIN);
    $('c-age').textContent = (ageMin > STALE_MIN ? 'actualizado ' : 'en vivo · ') + timeLabel(at);

    const out = outside[outside.length - 1] || null;
    const m = byKey[selected];
    const arr = series(m.src, m.col);
    const cur = lastOf(arr);
    $('h-label').textContent = m.hero;
    $('v-main').textContent = fmtM(m, cur);
    const unit = $('v-unit');
    unit.textContent = m.deg ? '°' : (m.unit || '');
    unit.className = 'unit' + (m.deg ? ' deg' : '');

    // Línea 1: el par del gráfico ahora; línea 2: máx/mín de hoy y tendencia de 3 h.
    const u = unitM(m);
    if (m.pair) {
      const pv = lastOf(series(m.pair.src, m.pair.col));
      const name = m.pair.name.charAt(0).toUpperCase() + m.pair.name.slice(1);
      $('v-line1').innerHTML = name + ' ' + b(pv === null ? '—' : fmt(pv, m.dec) + u) +
        (selected === 'temperatura' ? sep + 'Humedad ' + b(fmt(last.humidity) + ' %') : '');
    } else {
      $('v-line1').innerHTML = 'Adentro ' + b(fmt(last.temp_c, 1) + '°') + sep + 'Afuera ' + b(out ? fmt(out.temp_c, 1) + '°' : '—');
    }
    const r = todayRange(arr), t3 = trend3h(arr);
    const parts = [];
    if (r) parts.push('Máx hoy ' + b(fmtM(m, r.max) + u), 'Mín ' + b(fmtM(m, r.min) + u));
    if (t3 !== null) parts.push('3 h ' + b(signed(t3, m.dec) + u));
    $('v-line2').innerHTML = parts.length ? parts.join(sep) : '&nbsp;';

    // Tarjetitas: todas menos la elegida, en orden fijo. Tocar una la pasa arriba.
    $('grid').innerHTML = METRICS.filter(x => x.key !== selected).map(x => {
      const v = lastOf(series(x.src, x.col));
      return '<button type="button" class="tile" data-key="' + x.key + '" aria-label="Ver ' + x.label + ' como dato principal">' +
        '<div class="t-label">' + x.label + '</div>' +
        '<div class="t-val"><span>' + fmtM(x, v) + (x.deg && v !== null ? '°' : '') + '</span>' +
        (x.unit ? '<small>' + x.unit + '</small>' : '') + '</div>' +
        '<div class="t-sub">' + (x.sub(last, out, v) || '&nbsp;') + '</div></button>';
    }).join('');

    const pairName = m.pair ? m.pair.name : null;
    $('chart-title').innerHTML = 'Últimas 24 h · <span class="k-in">' + (m.src === 'out' ? 'afuera' : m.src === 'diff' ? 'diferencia' : 'adentro') + '</span>' +
      (pairName ? ' y <span class="k-out">' + pairName + '</span>' : '');
    renderChart(m, arr, m.pair ? series(m.pair.src, m.pair.col) : null);
  }

  $('grid').addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (t) select(t.dataset.key);
  });

  // Serie elegida (línea llena) y su par (punteada), mismas escalas.
  function renderChart(m, pin, pout) {
    const wrap = $('chart');
    pout = pout || [];
    if (pin.length < 2) { wrap.innerHTML = ''; return; }
    const W = 912, H = 260, PAD_T = 44, PAD_B = 44;
    const t1 = Date.now(), t0 = t1 - 24 * 3600 * 1000;
    const all = pin.concat(pout).map(p => p.v).concat(m.signed ? [0] : []);
    let lo = Math.min(...all), hi = Math.max(...all);
    const minSpan = m.unit === '%' ? 6 : 2;
    if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; }
    const x = (t) => Math.max(0, Math.min(W, ((t - t0) / (t1 - t0)) * W));
    const y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
    const path = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    const u = unitM(m);
    const dIn = path(pin);
    const first = pin[0], lastP = pin[pin.length - 1];
    const area = dIn + ' L' + x(lastP.t).toFixed(1) + ' ' + H + ' L' + x(first.t).toFixed(1) + ' ' + H + ' Z';
    const vals = pin.map(p => p.v);
    const iMax = vals.indexOf(Math.max(...vals)), iMin = vals.indexOf(Math.min(...vals));
    const label = (p, above) => {
      const px = x(p.t), py = y(p.v);
      const anchor = px < 60 ? 'start' : px > W - 60 ? 'end' : 'middle';
      return '<circle cx="' + px + '" cy="' + py + '" r="7" class="pt"/>' +
        '<text x="' + px + '" y="' + (above ? py - 18 : py + 40) + '" text-anchor="' + anchor + '" class="lbl">' + fmtM(m, p.v) + u + '</text>';
    };
    wrap.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' +
      '<defs><linearGradient id="gin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2b880" stop-opacity=".35"/><stop offset="1" stop-color="#f2b880" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" y1="' + H + '" x2="' + W + '" y2="' + H + '" class="base"/>' +
      (m.signed ? '<line x1="0" y1="' + y(0) + '" x2="' + W + '" y2="' + y(0) + '" class="zero"/>' : '') +
      (pout.length > 1 ? '<path d="' + path(pout) + '" class="l-out"/>' : '') +
      (m.signed ? '' : '<path d="' + area + '" fill="url(#gin)"/>') +
      '<path d="' + dIn + '" class="l-in"/>' +
      label(pin[iMax], true) + (iMin !== iMax ? label(pin[iMin], false) : '') +
      '<line class="xh" x1="0" x2="0" y1="0" y2="' + H + '" stroke="rgba(255,255,255,.4)" stroke-width="2" visibility="hidden"/>' +
      '<circle class="xp" r="9" fill="#f2b880" stroke="#14110f" stroke-width="4" visibility="hidden"/>' +
      '</svg><div class="tip" hidden></div>';

    // Al tocar o pasar el mouse: línea vertical con la hora y los valores en ese momento.
    const svg = wrap.querySelector('svg');
    const xh = wrap.querySelector('.xh');
    const xp = wrap.querySelector('.xp');
    const tip = wrap.querySelector('.tip');
    const nearest = (arr, t) => {
      let best = -1;
      arr.forEach((p, i) => { if (best < 0 || Math.abs(p.t - t) < Math.abs(arr[best].t - t)) best = i; });
      return best;
    };
    const mainName = m.src === 'out' ? 'afuera' : m.src === 'diff' ? 'diferencia' : (m.pair && m.pair.name === 'temperatura' ? 'sensación' : 'adentro');
    function show(e) {
      const r = svg.getBoundingClientRect();
      const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const i = nearest(pin, t0 + fx * (t1 - t0));
      const px = x(pin[i].t), py = y(pin[i].v);
      xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.setAttribute('visibility', 'visible');
      xp.setAttribute('cx', px); xp.setAttribute('cy', py); xp.setAttribute('visibility', 'visible');
      const j = nearest(pout, pin[i].t);
      const o = j >= 0 && Math.abs(pout[j].t - pin[i].t) < 15 * 60000 ? pout[j] : null;
      tip.hidden = false;
      tip.style.left = Math.min(88, Math.max(12, px / W * 100)) + '%';
      tip.textContent = timeLabel(new Date(pin[i].t)) + ' · ' + mainName + ' ' + fmtM(m, pin[i].v) + u +
        (o ? ' · ' + m.pair.name + ' ' + fmt(o.v, m.dec) + u : '');
    }
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerleave', () => { xh.setAttribute('visibility', 'hidden'); xp.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  }

  // ---------- Modo historia ----------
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

  // ---------- Inicio ----------
  client.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') load(); });
  render();
  load();
  setInterval(render, 60 * 1000);
  setInterval(load, 5 * 60 * 1000);
})();
