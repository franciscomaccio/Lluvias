(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const STALE_MIN = 20; // sin lecturas nuevas en este lapso, se marca como desactualizado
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
  const fmt = (v, d = 0) => (v === null || v === undefined || isNaN(v)) ? '—'
    : Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const dateLabel = (d) => {
    const s = d.toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const timeLabel = (d) => d.toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);

  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const cardinal = (deg) => (deg === null || deg === undefined) ? '' : DIRS[Math.round(deg / 22.5) % 16];
  function uvLabel(uv) {
    if (uv === null || uv === undefined) return '';
    if (uv < 3) return 'Bajo';
    if (uv < 6) return 'Moderado';
    if (uv < 8) return 'Alto';
    if (uv < 11) return 'Muy alto';
    return 'Extremo';
  }

  // ---------- Datos ----------
  let readings = []; // últimas 24 h, ascendente
  let yearRain = null;

  async function loadReadings() {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data, error } = await client
      .from('station_readings')
      .select('*')
      .gte('observed_at', since)
      .order('observed_at', { ascending: true })
      .limit(1000);
    if (error) { setStatus('No se pudieron cargar los datos de la estación.'); return; }
    readings = data || [];
    render();
  }

  async function loadYearRain() {
    const { data: profiles } = await client.from('profiles').select('id, location_label, is_default');
    const def = (profiles || []).find(p => p.is_default) || (profiles || [])[0];
    if (!def) return;
    if (def.location_label) $('c-place').textContent = def.location_label;
    const year = dayKey(new Date()).slice(0, 4);
    const { data } = await client
      .from('rain_entries')
      .select('mm')
      .eq('user_id', def.id)
      .gte('date', year + '-01-01')
      .lte('date', year + '-12-31');
    if (data) {
      yearRain = { total: data.reduce((s, e) => s + Number(e.mm || 0), 0), days: data.filter(e => Number(e.mm) > 0).length };
      render();
    }
  }

  client
    .channel('station_readings_live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'station_readings' }, (payload) => {
      readings.push(payload.new);
      const cutoff = Date.now() - 24 * 3600 * 1000;
      readings = readings.filter(r => new Date(r.observed_at).getTime() >= cutoff);
      render();
    })
    .subscribe();

  // ---------- Render ----------
  function render() {
    const now = new Date();
    $('c-date').textContent = dateLabel(now);
    const last = readings[readings.length - 1];
    if (!last) {
      setStatus('Todavía no hay lecturas de la estación.');
      return;
    }
    setStatus('');
    const at = new Date(last.observed_at);
    const ageMin = (now - at) / 60000;
    const live = document.querySelector('.c-live');
    live.classList.toggle('stale', ageMin > STALE_MIN);
    $('c-age').textContent = (ageMin > STALE_MIN ? 'actualizado ' : 'en vivo · ') + timeLabel(at);

    $('v-temp').textContent = fmt(last.temp_c, 1);
    $('v-feels').textContent = fmt(last.feels_like_c, 1) + '°';

    const today = dayKey(now);
    const todayTemps = readings.filter(r => dayKey(new Date(r.observed_at)) === today && r.temp_c !== null).map(r => Number(r.temp_c));
    $('v-max').textContent = todayTemps.length ? fmt(Math.max(...todayTemps), 1) + '°' : '—';
    $('v-min').textContent = todayTemps.length ? fmt(Math.min(...todayTemps), 1) + '°' : '—';

    $('v-rain').textContent = fmt(last.rain_daily_mm, 1);
    $('v-rain-sub').textContent = Number(last.rain_rate_mmh) > 0
      ? 'Lloviendo · ' + fmt(last.rain_rate_mmh, 1) + ' mm/h'
      : (Number(last.rain_daily_mm) > 0 ? 'Ya no llueve' : 'Sin lluvia');

    $('v-hum').textContent = fmt(last.humidity);
    $('v-dew').textContent = last.dew_point_c !== null ? 'Punto de rocío ' + fmt(last.dew_point_c, 1) + '°' : ' ';

    $('v-wind').textContent = fmt(last.wind_kmh);
    const dir = cardinal(last.wind_dir);
    $('v-wind-sub').textContent = [dir, last.gust_kmh !== null ? 'ráfagas ' + fmt(last.gust_kmh) : ''].filter(Boolean).join(' · ') || ' ';

    $('v-press').textContent = fmt(last.pressure_hpa);
    $('v-press-sub').textContent = pressureTrend(at);

    $('v-uv').textContent = fmt(last.uvi);
    $('v-uv-sub').textContent = uvLabel(last.uvi) || ' ';

    if (yearRain) {
      $('v-year').textContent = fmt(yearRain.total);
      $('v-year-sub').textContent = yearRain.days + (yearRain.days === 1 ? ' día con lluvia' : ' días con lluvia');
    } else {
      $('v-year').textContent = fmt(last.rain_yearly_mm);
    }

    renderTempChart();
  }

  function pressureTrend(at) {
    const target = at.getTime() - 3 * 3600 * 1000;
    const past = readings.find(r => new Date(r.observed_at).getTime() >= target);
    const last = readings[readings.length - 1];
    if (!past || past === last || past.pressure_hpa === null || last.pressure_hpa === null) return ' ';
    const diff = last.pressure_hpa - past.pressure_hpa;
    if (Math.abs(diff) < 0.8) return 'Estable';
    return (diff > 0 ? 'Subiendo ' : 'Bajando ') + fmt(Math.abs(diff), 1) + ' en 3 h';
  }

  // Línea única de temperatura con mín/máx rotulados y tooltip al pasar el dedo.
  function renderTempChart() {
    const wrap = $('chart-temp');
    const pts = readings.filter(r => r.temp_c !== null);
    if (pts.length < 2) { wrap.innerHTML = ''; return; }
    const W = 912, H = 260, PAD_T = 44, PAD_B = 44;
    const t0 = new Date(pts[0].observed_at).getTime();
    const t1 = new Date(pts[pts.length - 1].observed_at).getTime();
    const vals = pts.map(p => Number(p.temp_c));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
    const x = (t) => ((t - t0) / Math.max(1, t1 - t0)) * W;
    const y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
    const xy = pts.map(p => [x(new Date(p.observed_at).getTime()), y(Number(p.temp_c))]);
    const line = xy.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const area = line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';

    const iMax = vals.indexOf(Math.max(...vals));
    const iMin = vals.indexOf(Math.min(...vals));
    const label = (i, above) => {
      const [px, py] = xy[i];
      const anchor = px < 60 ? 'start' : (px > W - 60 ? 'end' : 'middle');
      return '<circle cx="' + px + '" cy="' + py + '" r="8" fill="#7cc4ec" stroke="#0c1820" stroke-width="4"/>' +
        '<text x="' + px + '" y="' + (above ? py - 20 : py + 40) + '" text-anchor="' + anchor + '" fill="#f2f6f8" font-size="28" font-family="IBM Plex Mono, monospace">' + fmt(vals[i], 1) + '°</text>';
    };

    wrap.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Temperatura de las últimas 24 horas, entre ' + fmt(vals[iMin], 1) + ' y ' + fmt(vals[iMax], 1) + ' grados">' +
      '<defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4ec" stop-opacity=".28"/><stop offset="1" stop-color="#7cc4ec" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" y1="' + H + '" x2="' + W + '" y2="' + H + '" stroke="rgba(255,255,255,.12)" stroke-width="2"/>' +
      '<path d="' + area + '" fill="url(#tg)"/>' +
      '<path d="' + line + '" fill="none" stroke="#7cc4ec" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>' +
      label(iMax, true) + (iMin !== iMax ? label(iMin, false) : '') +
      '<line class="xh" x1="0" x2="0" y1="0" y2="' + H + '" stroke="rgba(255,255,255,.4)" stroke-width="2" visibility="hidden"/>' +
      '</svg><div class="tip" hidden></div>';

    const svg = wrap.querySelector('svg');
    const xh = wrap.querySelector('.xh');
    const tip = wrap.querySelector('.tip');
    const move = (clientX) => {
      const r = svg.getBoundingClientRect();
      const fx = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      let best = 0;
      xy.forEach((q, i) => { if (Math.abs(q[0] / W - fx) < Math.abs(xy[best][0] / W - fx)) best = i; });
      xh.setAttribute('x1', xy[best][0]); xh.setAttribute('x2', xy[best][0]);
      xh.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.style.left = (xy[best][0] / W * 100) + '%';
      tip.textContent = timeLabel(new Date(pts[best].observed_at)) + ' · ' + fmt(vals[best], 1) + '°';
    };
    const leave = () => { xh.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    svg.addEventListener('pointermove', (e) => move(e.clientX));
    svg.addEventListener('pointerleave', leave);
  }

  function setStatus(t) { $('status').textContent = t; }

  // ---------- Modo historia y compartir ----------
  const modeBtn = $('mode-btn');
  function setStory(on) {
    document.body.classList.toggle('story', on);
    modeBtn.textContent = on ? 'Salir' : 'Modo historia';
    fit();
  }
  modeBtn.addEventListener('click', () => setStory(!document.body.classList.contains('story')));
  // Tocar la tarjeta en modo historia vuelve al panel normal.
  card.addEventListener('dblclick', () => setStory(false));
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
      const file = new File([blob], 'estacion-' + dayKey(new Date()) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Estación meteorológica' });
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
  render();
  loadReadings();
  loadYearRain();
  setInterval(render, 60 * 1000);        // refresca "hace cuánto"
  setInterval(loadReadings, 5 * 60 * 1000); // por si se corta el tiempo real
})();
