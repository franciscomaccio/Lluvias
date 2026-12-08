// Tarjeta "Resumen semanal": lo que dejó la semana en la estación, lista para compartir.
// Últimos 7 días hasta hoy (con flechas para ver semanas anteriores):
// - lluvia: registro del pluviómetro (rain_entries de la zona principal) y, si no hay, lo que midió la estación;
// - temperaturas, viento, humedad y UV: resumen diario de la estación (station_daily).
(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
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
  const isNum = (v) => v !== null && v !== undefined && v !== '' && !isNaN(v);
  const fmt = (v, d = 0) => Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const mm = (v) => { v = Math.round(v * 10) / 10; return fmt(v, v % 1 && v < 100 ? 1 : 0); };
  const deg = (v) => fmt(v, 1).replace('-', '−');
  const cardinal = (d) => !isNum(d) ? '' : DIRS[Math.round(d / 22.5) % 16];
  const asDate = (s) => new Date(s + 'T12:00:00-03:00');
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const addDays = (s, n) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(asDate(s).getTime() + n * 864e5));
  const wday = (s) => asDate(s).toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'short' }).replace('.', '');
  const dnum = (s) => +s.slice(8, 10);
  const hora = (iso) => iso ? new Date(iso).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  const cuando = (day, iso) => wday(day) + ' ' + dnum(day) + (iso ? ' · ' + hora(iso) : '');
  function rango(a, b) {
    const ma = +a.slice(5, 7) - 1, mb = +b.slice(5, 7) - 1;
    if (ma === mb) return 'Del ' + dnum(a) + ' al ' + dnum(b) + ' de ' + MONTHS[mb];
    return 'Del ' + dnum(a) + ' de ' + MONTHS[ma].slice(0, 3) + '. al ' + dnum(b) + ' de ' + MONTHS[mb].slice(0, 3) + '.';
  }

  // ---------- Datos ----------
  const daily = new Map(); // día -> fila de station_daily
  const rainBy = new Map(); // día -> mm del pluviómetro
  let firstDay = null, stationFirst = null, offset = 0;

  async function load() {
    const [d, p] = await Promise.all([
      client.from('station_daily').select('*').order('day').limit(20000),
      client.from('profiles').select('id').eq('is_default', true).limit(1),
    ]);
    if (d.error) { setStatus('No se pudo leer el resumen de la estación.'); return; }
    daily.clear();
    d.data.forEach(r => {
      for (const k in r) if (k !== 'day' && !k.endsWith('_at') && r[k] != null) r[k] = Number(r[k]);
      if (r.n > 0) daily.set(r.day, r);
    });
    stationFirst = d.data.length ? d.data[0].day : null;
    const zone = p.data && p.data[0];
    if (zone) {
      const { data } = await client.from('rain_entries').select('date, mm').eq('user_id', zone.id).order('date').limit(20000);
      rainBy.clear();
      (data || []).forEach(r => rainBy.set(r.date, Number(r.mm)));
      if (data && data.length) firstDay = data[0].date;
    }
    if (!firstDay || (stationFirst && stationFirst < firstDay)) firstDay = stationFirst;
    render();
  }

  // Lluvia de un día: el registro si hay; si no, la estación; si no hay nada, 0.
  const rainOf = (day) => rainBy.has(day) ? rainBy.get(day) : (daily.has(day) && isNum(daily.get(day).rain_mm) ? daily.get(day).rain_mm : 0);

  function render() {
    const end = addDays(today(), -7 * offset);
    const start = addDays(end, -6);
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const rows = days.map(day => ({ day, d: daily.get(day) || null, rain: rainOf(day) }));
    const st = rows.filter(r => r.d);

    $('c-date').textContent = rango(start, end);
    $('c-tag').textContent = offset === 0 ? 'Últimos 7 días' : offset === 1 ? 'Semana anterior' : 'Hace ' + offset + ' semanas';
    $('next').disabled = offset === 0;
    $('prev').disabled = !firstDay || start <= firstDay;

    // Lluvia total, días con lluvia y lo que va del mes.
    const total = rows.reduce((s, r) => s + r.rain, 0);
    const rainy = rows.filter(r => r.rain >= 0.5).length;
    $('v-rain').textContent = mm(total);
    $('v-l1').innerHTML = rainy ? 'Llovió <b>' + rainy + (rainy === 1 ? ' día' : ' días') + '</b>' : 'Semana <b>sin lluvia</b>';
    const mPref = end.slice(0, 8);
    let month = 0;
    for (let x = mPref + '01'; x <= end; x = addDays(x, 1)) month += rainOf(x);
    const mName = MONTHS[+end.slice(5, 7) - 1];
    $('v-l2').innerHTML = mName.charAt(0).toUpperCase() + mName.slice(1) + (offset ? ' al ' + dnum(end) : '') + ': <b>' + mm(month) + ' mm</b>';

    // Columnas por día.
    const tmax = Math.max(...st.map(r => r.d.temp_max).filter(isNum));
    const tmin = Math.min(...st.map(r => r.d.temp_min).filter(isNum));
    const span = Math.max(1, tmax - tmin);
    const rmax = Math.max(10, ...rows.map(r => r.rain));
    const solo = !st.length; // semana sin estación: solo lluvia, con barras más altas
    $('days').classList.toggle('solo-lluvia', solo);
    const RH = 320, BH = solo ? 600 : 140;
    const hoy = today();
    $('days').innerHTML = rows.map(r => {
      const d = r.d;
      const ok = d && isNum(d.temp_max) && isNum(d.temp_min);
      const top = ok ? (tmax - d.temp_max) / span * RH : 0;
      const h = ok ? Math.max(8, (d.temp_max - d.temp_min) / span * RH) : 0;
      const bh = r.rain > 0 ? Math.max(6, r.rain / rmax * BH) : 0;
      return '<div class="w-day' + (ok ? '' : ' empty') + (r.day === hoy ? ' today' : '') + '">' +
        '<div class="w-dname">' + (r.day === hoy ? 'hoy' : wday(r.day)) + '</div>' +
        '<div class="w-dnum">' + dnum(r.day) + '</div>' +
        '<div class="w-tmax">' + (ok ? fmt(d.temp_max) + '°' : '—') + '</div>' +
        '<div class="w-range">' + (ok ? '<i style="top:' + top.toFixed(1) + 'px;height:' + h.toFixed(1) + 'px"></i>' : '') + '</div>' +
        '<div class="w-tmin">' + (ok ? fmt(d.temp_min) + '°' : '—') + '</div>' +
        '<div class="w-rain"><div class="w-rbar" style="height:' + bh.toFixed(1) + 'px"></div>' +
        '<div class="w-rmm' + (r.rain > 0 ? '' : ' zero') + '">' + (r.rain > 0 ? mm(r.rain) : '0') + '</div></div>' +
        '</div>';
    }).join('');

    // Récords de la semana.
    const best = (key, cmp) => st.filter(r => isNum(r.d[key])).reduce((a, r) => (!a || cmp(r.d[key], a.d[key])) ? r : a, null);
    const hi = best('temp_max', (a, b) => a > b);
    const lo = best('temp_min', (a, b) => a < b);
    const gust = best('gust_max', (a, b) => a > b);
    const rate = best('rain_rate_max', (a, b) => a > b);
    const uv = best('uvi_max', (a, b) => a > b);
    const avg = (key) => { const v = st.map(r => r.d[key]).filter(isNum); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const tAvg = avg('temp_avg'), hAvg = avg('hum_avg');
    const tile = (label, val, sub) => '<div class="w-tile"><div class="t-label">' + label + '</div><div class="w-val">' + val + '</div><div class="t-sub">' + (sub || '&nbsp;') + '</div></div>';
    const NA = '<span style="color:var(--ink-faint)">—</span>';
    if (solo) {
      // Sin estación: récords de lluvia del pluviómetro.
      const top = rows.reduce((a, r) => r.rain > a.rain ? r : a, rows[0]);
      let year = 0, prev = 0;
      for (let x = end.slice(0, 4) + '-01-01'; x <= end; x = addDays(x, 1)) year += rainOf(x);
      for (let i = 7; i < 14; i++) prev += rainOf(addDays(end, -i));
      $('grid').innerHTML = [
        tile('Mayor lluvia', top.rain > 0 ? mm(top.rain) + '<small>mm</small>' : NA, top.rain > 0 ? cuando(top.day) : 'sin lluvia'),
        tile('Semana previa', mm(prev) + '<small>mm</small>', dnum(addDays(end, -13)) + ' al ' + dnum(addDays(end, -7)) + ' ' + MONTHS[+addDays(end, -7).slice(5, 7) - 1].slice(0, 3) + '.'),
        tile('En el año', mm(year) + '<small>mm</small>', 'hasta el ' + dnum(end) + ' de ' + MONTHS[+end.slice(5, 7) - 1].slice(0, 3) + '.'),
      ].join('');
    } else $('grid').innerHTML = [
      tile('Máxima', hi ? deg(hi.d.temp_max) + '°' : NA, hi ? cuando(hi.day, hi.d.temp_max_at) : ''),
      tile('Mínima', lo ? deg(lo.d.temp_min) + '°' : NA, lo ? cuando(lo.day, lo.d.temp_min_at) : ''),
      tile('Promedio', isNum(tAvg) ? deg(tAvg) + '°' : NA, isNum(hAvg) ? 'humedad ' + fmt(hAvg) + ' %' : ''),
      tile('Ráfaga', gust ? fmt(gust.d.gust_max) + '<small>km/h</small>' : NA, gust ? [cardinal(gust.d.gust_dir) && 'del ' + cardinal(gust.d.gust_dir), cuando(gust.day)].filter(Boolean).join(' · ') : ''),
      tile('Lluvia fuerte', rate && rate.d.rain_rate_max > 0 ? fmt(rate.d.rain_rate_max, rate.d.rain_rate_max < 10 ? 1 : 0) + '<small>mm/h</small>' : NA,
        rate && rate.d.rain_rate_max > 0 ? cuando(rate.day, rate.d.rain_rate_max_at) : 'sin lluvia'),
      tile('UV máximo', uv ? fmt(uv.d.uvi_max) : NA, uv ? cuando(uv.day, uv.d.uvi_max_at) : ''),
    ].join('');

    // Aviso si la estación todavía no tiene la semana completa.
    const note = $('foot-note');
    if (st.length === 7) note.innerHTML = '&nbsp;';
    else if (!st.length) note.textContent = 'Sin datos de la estación esa semana: solo lluvia del pluviómetro';
    else if (stationFirst && stationFirst > start) note.textContent = 'La estación mide desde el ' + dnum(stationFirst) + ' de ' + MONTHS[+stationFirst.slice(5, 7) - 1] + '; lluvia del pluviómetro';
    else note.textContent = 'Faltan datos de la estación de ' + (7 - st.length) + (7 - st.length === 1 ? ' día' : ' días');
  }

  $('prev').addEventListener('click', () => { offset++; render(); });
  $('next').addEventListener('click', () => { if (offset > 0) { offset--; render(); } });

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
      const file = new File([blob], 'resumen-semanal-' + addDays(today(), -7 * offset) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Resumen semanal' });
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
