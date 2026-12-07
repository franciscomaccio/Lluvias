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
      client.from('station_readings').select('observed_at, temp_c, humidity')
        .gte('observed_at', since).order('observed_at', { ascending: true }).limit(1000),
    ]);
    if (inn.error) { setStatus('No se pudieron cargar los datos de adentro.'); return; }
    inside = inn.data || [];
    outside = out.data || [];
    loaded = true;
    setLocked(false);
    render();
  }

  function todayRange(col) {
    const today = dayKey(new Date());
    const v = inside.filter(r => dayKey(new Date(r.observed_at)) === today && isNum(r[col])).map(r => Number(r[col]));
    return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null;
  }
  // Variación de temperatura en las últimas 3 h.
  function trend3h() {
    const last = inside[inside.length - 1];
    if (!last) return null;
    const target = new Date(last.observed_at).getTime() - 3 * 3600 * 1000;
    const past = inside.find(r => new Date(r.observed_at).getTime() >= target);
    if (!past || past === last || !isNum(past.temp_c) || !isNum(last.temp_c)) return null;
    return last.temp_c - past.temp_c;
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

    $('v-main').textContent = fmt(last.temp_c, 1);
    $('v-line1').innerHTML = 'Humedad ' + b(fmt(last.humidity) + ' %') + sep + 'Sensación ' + b(fmt(last.feels_like_c ?? last.temp_c, 1) + '°');
    const r = todayRange('temp_c');
    $('v-line2').innerHTML = r ? 'Máx hoy ' + b(fmt(r.max, 1) + '°') + sep + 'Mín ' + b(fmt(r.min, 1) + '°') : '&nbsp;';

    const out = outside[outside.length - 1];
    const diff = out && isNum(out.temp_c) && isNum(last.temp_c) ? last.temp_c - out.temp_c : null;
    const t3 = trend3h();
    const tiles = [
      { label: 'Humedad', val: fmt(last.humidity), unit: '%', sub: comfort(last.humidity) },
      { label: 'Sensación', val: fmt(last.feels_like_c ?? last.temp_c, 1), unit: '°', sub: 'Térmica adentro' },
      { label: 'Rocío', val: fmt(last.dew_point_c, 1), unit: '°', sub: isNum(last.dew_point_c) && last.dew_point_c >= 18 ? 'Pesado' : 'Agradable' },
      { label: 'Afuera', val: out ? fmt(out.temp_c, 1) : '—', unit: '°', sub: out ? 'Humedad ' + fmt(out.humidity) + ' %' : '' },
      { label: 'Diferencia', val: diff === null ? '—' : signed(diff), unit: '°', sub: diff === null ? '' : (diff >= 0 ? 'Más cálido adentro' : 'Más fresco adentro') },
      { label: 'Últimas 3 h', val: t3 === null ? '—' : signed(t3), unit: '°', sub: t3 === null ? '' : (Math.abs(t3) < 0.3 ? 'Estable' : t3 > 0 ? 'Subiendo' : 'Bajando') },
    ];
    $('grid').innerHTML = tiles.map(t =>
      '<div class="tile"><div class="t-label">' + t.label + '</div>' +
      '<div class="t-val"><span>' + t.val + (t.unit === '°' ? '°' : '') + '</span>' +
      (t.unit && t.unit !== '°' ? '<small>' + t.unit + '</small>' : '') + '</div>' +
      '<div class="t-sub">' + (t.sub || '&nbsp;') + '</div></div>').join('');
    renderChart();
  }

  // Temperatura de adentro (línea llena) y de afuera (punteada), mismas escalas.
  function renderChart() {
    const wrap = $('chart');
    const pin = inside.filter(r => isNum(r.temp_c));
    const pout = outside.filter(r => isNum(r.temp_c));
    if (pin.length < 2) { wrap.innerHTML = ''; return; }
    const W = 912, H = 260, PAD_T = 44, PAD_B = 44;
    const t1 = Date.now(), t0 = t1 - 24 * 3600 * 1000;
    const all = pin.concat(pout).map(p => Number(p.temp_c));
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi - lo < 2) { const c = (hi + lo) / 2; lo = c - 1; hi = c + 1; }
    const x = (t) => Math.max(0, Math.min(W, ((t - t0) / (t1 - t0)) * W));
    const y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
    const path = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + x(new Date(p.observed_at).getTime()).toFixed(1) + ' ' + y(Number(p.temp_c)).toFixed(1)).join(' ');
    const dIn = path(pin);
    const first = pin[0], lastP = pin[pin.length - 1];
    const area = dIn + ' L' + x(new Date(lastP.observed_at).getTime()).toFixed(1) + ' ' + H + ' L' + x(new Date(first.observed_at).getTime()).toFixed(1) + ' ' + H + ' Z';
    const vals = pin.map(p => Number(p.temp_c));
    const iMax = vals.indexOf(Math.max(...vals)), iMin = vals.indexOf(Math.min(...vals));
    const label = (p, above) => {
      const px = x(new Date(p.observed_at).getTime()), py = y(Number(p.temp_c));
      const anchor = px < 60 ? 'start' : px > W - 60 ? 'end' : 'middle';
      return '<circle cx="' + px + '" cy="' + py + '" r="7" class="pt"/>' +
        '<text x="' + px + '" y="' + (above ? py - 18 : py + 40) + '" text-anchor="' + anchor + '" class="lbl">' + fmt(p.temp_c, 1) + '°</text>';
    };
    wrap.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' +
      '<defs><linearGradient id="gin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2b880" stop-opacity=".35"/><stop offset="1" stop-color="#f2b880" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" y1="' + H + '" x2="' + W + '" y2="' + H + '" class="base"/>' +
      (pout.length > 1 ? '<path d="' + path(pout) + '" class="l-out"/>' : '') +
      '<path d="' + area + '" fill="url(#gin)"/>' +
      '<path d="' + dIn + '" class="l-in"/>' +
      label(pin[iMax], true) + (iMin !== iMax ? label(pin[iMin], false) : '') +
      '<line class="xh" x1="0" x2="0" y1="0" y2="' + H + '" stroke="rgba(255,255,255,.4)" stroke-width="2" visibility="hidden"/>' +
      '<circle class="xp" r="9" fill="#f2b880" stroke="#14110f" stroke-width="4" visibility="hidden"/>' +
      '</svg><div class="tip" hidden></div>';

    // Al tocar o pasar el mouse: línea vertical con la hora, adentro y afuera en ese momento.
    const svg = wrap.querySelector('svg');
    const xh = wrap.querySelector('.xh');
    const xp = wrap.querySelector('.xp');
    const tip = wrap.querySelector('.tip');
    const tIn = pin.map(p => new Date(p.observed_at).getTime());
    const tOut = pout.map(p => new Date(p.observed_at).getTime());
    const nearest = (arr, t) => {
      let best = -1;
      arr.forEach((v, i) => { if (best < 0 || Math.abs(v - t) < Math.abs(arr[best] - t)) best = i; });
      return best;
    };
    function show(e) {
      const r = svg.getBoundingClientRect();
      const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const i = nearest(tIn, t0 + fx * (t1 - t0));
      const px = x(tIn[i]), py = y(Number(pin[i].temp_c));
      xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.setAttribute('visibility', 'visible');
      xp.setAttribute('cx', px); xp.setAttribute('cy', py); xp.setAttribute('visibility', 'visible');
      const j = nearest(tOut, tIn[i]);
      const o = j >= 0 && Math.abs(tOut[j] - tIn[i]) < 15 * 60000 ? pout[j] : null;
      tip.hidden = false;
      tip.style.left = Math.min(88, Math.max(12, px / W * 100)) + '%';
      tip.textContent = timeLabel(new Date(tIn[i])) + ' · adentro ' + fmt(pin[i].temp_c, 1) + '°' +
        (o ? ' · afuera ' + fmt(o.temp_c, 1) + '°' : '');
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
