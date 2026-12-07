// Historial del clima: máximas, mínimas y gráficos de los datos de afuera de la estación.
// - Vista Día: lecturas de 10 minutos (station_readings).
// - Vistas Mes, Año y Todo: resumen diario (station_daily, lo arma Supabase cada 10 min).
// Los datos de adentro son privados y no se usan acá.
(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const OFFSET = '-03:00'; // Argentina no tiene horario de verano
  const $ = (id) => document.getElementById(id);
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const RUMBOS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

  // ---------- Fechas (siempre en hora de Córdoba) ----------
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const hmFmt = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  const localDay = (t) => dayFmt.format(new Date(t));
  const today = () => localDay(Date.now());
  const hm = (t) => hmFmt.format(new Date(t));
  const minuteOfDay = (t) => { const [h, m] = hm(t).split(':').map(Number); return (h % 24) * 60 + m; };
  const parse = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const addDays = (d, n) => iso(parse(d) + n * 86400000);
  const addMonths = (d, n) => { const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n; return iso(Date.UTC(y + Math.floor(m / 12), ((m % 12) + 12) % 12, 1)); };
  const monthKey = (d) => d.slice(0, 7);
  const daysInMonth = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
  const dShort = (d) => +d.slice(8, 10) + ' ' + MES3[+d.slice(5, 7) - 1];
  const dLong = (d) => dShort(d) + ' ' + d.slice(0, 4);
  const dayTitle = (d) => DIAS[new Date(parse(d)).getUTCDay()] + ' ' + dLong(d);

  // ---------- Números ----------
  const num = (v, dec) => v == null || isNaN(v) ? '—' : Number(v).toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: false });
  const rumbo = (deg) => deg == null ? '' : RUMBOS[Math.round(((+deg % 360) + 360) % 360 / 22.5) % 16];
  const vals = (rows, k) => rows.map(r => r[k]).filter(v => v != null).map(Number);
  const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  function ext(rows, k, dir) { // fila con el valor extremo (la primera si hay empate)
    let best = null;
    for (const r of rows) {
      if (r[k] == null) continue;
      if (!best || (dir > 0 ? +r[k] > +best[k] : +r[k] < +best[k])) best = r;
    }
    return best;
  }

  // ---------- Variables ----------
  const WARM = '#f0a46e', COLD = '#7cc4ec';
  const VARS = {
    temp: { name: 'Temperatura', unit: '°', u: '°', dec: 1, color: WARM, key: 'temp_c', agg: 'range', lo: 'temp_min', hi: 'temp_max', grad: true },
    hum: { name: 'Humedad', unit: '%', u: '%', dec: 0, color: '#6fd0c0', key: 'humidity', agg: 'range', lo: 'hum_min', hi: 'hum_max', clamp: [0, 100] },
    wind: { name: 'Viento', unit: ' km/h', u: 'km/h', dec: 0, color: '#c3b3f5', key: 'gust_kmh', agg: 'bar', field: 'gust_max', how: 'max', zero: true },
    press: { name: 'Presión', unit: ' hPa', u: 'hPa', dec: 1, color: '#a9bfe6', key: 'pressure_hpa', agg: 'range', lo: 'press_min', hi: 'press_max' },
    rain: { name: 'Lluvia', unit: ' mm', u: 'mm', dec: 1, color: COLD, key: 'rain_daily_mm', agg: 'bar', field: 'rain_mm', how: 'sum', zero: true },
    sun: { name: 'Sol / UV', unit: '', u: 'UV', dec: 0, color: '#f5d06e', key: 'uvi', agg: 'bar', field: 'uvi_max', how: 'max', zero: true },
    dam: { name: 'Diques', unit: ' m', u: 'm', dec: 2, color: '#9fd8f5', key: 'level' },
  };
  // La lluvia se muestra sin decimales cuando es un número entero (así se registra a mano).
  const decOf = (v, k) => k === 'rain' && v != null && Math.abs(v - Math.round(v)) < 1e-9 ? 0 : VARS[k].dec;
  const f = (v, k) => num(v, decOf(v, k)) + VARS[k].unit;

  // ---------- Estado (queda en la URL para poder compartir el link) ----------
  const q = new URLSearchParams(location.search);
  const S = {
    m: ['dia', 'mes', 'anio', 'todo'].includes(q.get('m')) ? q.get('m') : 'dia',
    d: /^\d{4}-\d{2}-\d{2}$/.test(q.get('d') || '') ? q.get('d') : today(),
    v: VARS[q.get('v')] ? q.get('v') : 'temp',
  };
  let daily = [];          // todas las filas de station_daily, por día
  const byDay = new Map(); // día -> fila de station_daily
  const readingsCache = new Map();
  let firstDay = null;
  let renderSeq = 0;
  // Lluvias registradas (las del Pluviómetro: carga manual + días que completa la estación).
  let rain = [];             // [{ day, mm, note, source }] por fecha
  const rainBy = new Map();
  let zoneId = null;         // perfil/zona por defecto (la de Fran)
  let session = null;
  // Diques: cota de cada dique (dam_levels), un registro cada tanto.
  let dams = [];             // [{ day, dam, level, spill }]
  const DAM_DEFAULT = 'San Roque';
  let damSel = q.get('dique') || DAM_DEFAULT;
  const canWrite = () => !!(session && zoneId && session.user.id === zoneId);

  function saveUrl() {
    const p = new URLSearchParams();
    if (S.m !== 'dia') p.set('m', S.m);
    if (S.d !== today()) p.set('d', S.d);
    if (S.v !== 'temp') p.set('v', S.v);
    if (S.v === 'dam' && damSel !== DAM_DEFAULT) p.set('dique', damSel);
    const s = p.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
  }

  // ---------- Datos ----------
  async function loadDaily() {
    const { data, error } = await client.from('station_daily').select('*').order('day').limit(20000);
    if (error) { setStatus('No se pudo leer el resumen diario.'); return; }
    daily = data.map(r => { for (const k in r) if (k !== 'day' && !k.endsWith('_at') && r[k] != null) r[k] = Number(r[k]); return r; });
    byDay.clear();
    daily.forEach(r => byDay.set(r.day, r));
    firstDay = daily.length ? daily[0].day : null;
  }
  async function loadDams() {
    const { data, error } = await client.from('dam_levels').select('date,dam_name,spillway_level,current_level').order('date').limit(20000);
    if (error) return;
    dams = data.filter(r => r.current_level != null).map(r => ({ day: r.date, dam: r.dam_name, level: Number(r.current_level), spill: r.spillway_level == null ? null : Number(r.spillway_level) }));
    if (dams.length && !dams.some(r => r.dam === damSel)) damSel = dams.some(r => r.dam === DAM_DEFAULT) ? DAM_DEFAULT : dams[dams.length - 1].dam;
  }
  async function loadRain() {
    if (!zoneId) {
      const { data } = await client.from('profiles').select('id').eq('is_default', true).limit(1);
      zoneId = data && data[0] ? data[0].id : null;
      if (!zoneId) return;
    }
    const { data, error } = await client.from('rain_entries').select('date,mm,note,source')
      .eq('user_id', zoneId).order('date').limit(20000);
    if (error) return;
    rain = data.map(r => ({ day: r.date, mm: Number(r.mm), note: r.note || '', source: r.source || 'manual' }));
    rainBy.clear();
    rain.forEach(r => rainBy.set(r.day, r));
  }
  // Una fila por día para la vista Lluvia: el registro si hay; si no, lo que midió la estación.
  function rainRows() {
    const days = new Set([...rainBy.keys(), ...daily.map(r => r.day)]);
    return [...days].sort().map(day => {
      const e = rainBy.get(day), d = byDay.get(day);
      return { day, rain_mm: e ? e.mm : (d ? d.rain_mm : null), rain_rate_max: d ? d.rain_rate_max : null, note: e ? e.note : '', source: e ? e.source : 'estacion', entry: e || null };
    }).filter(r => r.rain_mm != null);
  }
  async function loadDay(d) {
    const live = d === today();
    const c = readingsCache.get(d);
    if (c && (!live || Date.now() - c.at < 4 * 60000)) return c.rows;
    const { data, error } = await client.from('station_readings')
      .select('observed_at,temp_c,feels_like_c,dew_point_c,humidity,wind_kmh,gust_kmh,wind_dir,pressure_hpa,rain_rate_mmh,rain_daily_mm,rain_monthly_mm,uvi,solar_wm2')
      .gte('observed_at', d + 'T00:00:00' + OFFSET)
      .lt('observed_at', addDays(d, 1) + 'T00:00:00' + OFFSET)
      .order('observed_at').limit(2000);
    if (error) throw error;
    const rows = data.map(r => { for (const k in r) if (k !== 'observed_at' && r[k] != null) r[k] = Number(r[k]); return r; });
    readingsCache.set(d, { rows, at: Date.now() });
    return rows;
  }

  // ---------- Período ----------
  const source = () => S.v === 'rain' ? rainRows() : daily;
  function periodRows(src) {
    src = src || source();
    if (S.m === 'mes') return src.filter(r => monthKey(r.day) === monthKey(S.d));
    if (S.m === 'anio') return src.filter(r => r.day.slice(0, 4) === S.d.slice(0, 4));
    return src;
  }
  const rainFirst = () => rain.length ? rain[0].day : null;
  const minDay = () => {
    const a = S.v === 'dam' ? [dams.length ? dams[0].day : null].filter(Boolean)
      : [firstDay, S.v === 'rain' ? rainFirst() : null].filter(Boolean).sort();
    return a[0] || today();
  };
  function canMove(dir) {
    if (S.m === 'todo') return false;
    if (S.m === 'dia') return dir < 0 ? S.d > minDay() : S.d < today();
    if (S.m === 'mes') return dir < 0 ? monthKey(S.d) > monthKey(minDay()) : monthKey(S.d) < monthKey(today());
    return dir < 0 ? S.d.slice(0, 4) > minDay().slice(0, 4) : S.d.slice(0, 4) < today().slice(0, 4);
  }
  function move(dir) {
    if (!canMove(dir)) return;
    if (S.m === 'dia') S.d = addDays(S.d, dir);
    else if (S.m === 'mes') S.d = addMonths(S.d, dir);
    else S.d = (+S.d.slice(0, 4) + dir) + S.d.slice(4);
    clamp();
    render();
  }
  function clamp() {
    if (S.d > today()) S.d = today();
    if (S.m === 'dia' && S.d < minDay()) S.d = minDay();
  }

  // ---------- Encabezado ----------
  function renderHead() {
    document.querySelectorAll('#seg button').forEach(b => { b.classList.toggle('on', b.dataset.m === S.m); b.setAttribute('aria-selected', b.dataset.m === S.m); });
    $('chips').innerHTML = Object.entries(VARS).map(([k, v]) =>
      '<button type="button" class="h-chip' + (k === S.v ? ' on' : '') + '" data-v="' + k + '" role="tab" aria-selected="' + (k === S.v) + '">' + v.name + '</button>').join('');
    const on = $('chips').querySelector('.on');
    if (on) { const c = $('chips'); if (on.offsetLeft + on.offsetWidth > c.scrollLeft + c.clientWidth || on.offsetLeft < c.scrollLeft) c.scrollLeft = on.offsetLeft - 16; }
    const t = S.m === 'dia' ? dayTitle(S.d) + (S.d === today() ? ' · hoy' : '')
      : S.m === 'mes' ? MESES[+S.d.slice(5, 7) - 1] + ' ' + S.d.slice(0, 4)
        : S.m === 'anio' ? S.d.slice(0, 4)
          : 'Desde ' + dLong(minDay());
    $('title').textContent = t;
    const pick = $('pick');
    const wrap = $('title-wrap');
    wrap.classList.toggle('no-pick', S.m === 'anio' || S.m === 'todo');
    if (S.m === 'dia') { pick.type = 'date'; pick.min = minDay(); pick.max = today(); pick.value = S.d; }
    else if (S.m === 'mes') { pick.type = 'month'; pick.min = monthKey(minDay()); pick.max = monthKey(today()); pick.value = monthKey(S.d); }
    $('prev').disabled = !canMove(-1);
    $('next').disabled = !canMove(1);
    $('prev').hidden = $('next').hidden = S.m === 'todo';
  }

  // ---------- Tarjetitas ----------
  const tile = (label, value, sub, cls) =>
    '<div class="h-tile' + (cls ? ' ' + cls : '') + '"><div class="l">' + label + '</div><div class="v">' + value + '</div><div class="s">' + (sub || '&nbsp;') + '</div></div>';
  const withU = (v, k) => num(v, decOf(v, k)) + (VARS[k].unit.trim() ? (VARS[k].unit === '°' || VARS[k].unit === '%' ? VARS[k].unit : '<small>' + VARS[k].u + '</small>') : '');
  const at = (r) => r ? 'a las ' + hm(r.observed_at) : '';
  const whenD = (r) => !r ? '' : S.m === 'mes' ? 'el ' + +r.day.slice(8, 10) : S.m === 'anio' ? 'el ' + dShort(r.day) : 'el ' + dLong(r.day);

  function dayTiles(R) {
    const v = S.v;
    if (v === 'rain') return rainDayTiles(R);
    if (!R.length) return '';
    if (v === 'temp') {
      const mx = ext(R, 'temp_c', 1), mn = ext(R, 'temp_c', -1);
      const fl = vals(R, 'feels_like_c');
      return tile('Máxima', withU(mx && mx.temp_c, v), at(mx), 'warm') + tile('Mínima', withU(mn && mn.temp_c, v), at(mn), 'cold') +
        tile('Promedio', withU(avg(vals(R, 'temp_c')), v), mx && mn ? 'amplitud ' + f(mx.temp_c - mn.temp_c, v) : '') +
        tile('Sensación', withU(fl.length ? Math.max(...fl) : null, v), fl.length ? 'mínima ' + f(Math.min(...fl), v) : '');
    }
    if (v === 'hum') {
      const mx = ext(R, 'humidity', 1), mn = ext(R, 'humidity', -1);
      return tile('Máxima', withU(mx && mx.humidity, v), at(mx)) + tile('Mínima', withU(mn && mn.humidity, v), at(mn)) +
        tile('Promedio', withU(avg(vals(R, 'humidity')), v), '') + tile('Punto de rocío', withU(avg(vals(R, 'dew_point_c')), 'temp'), 'promedio');
    }
    if (v === 'wind') {
      const g = ext(R, 'gust_kmh', 1), w = ext(R, 'wind_kmh', 1);
      return tile('Ráfaga máx', withU(g && g.gust_kmh, v), g ? at(g) + (g.wind_dir != null ? ' · ' + rumbo(g.wind_dir) : '') : '') +
        tile('Viento máx', withU(w && w.wind_kmh, v), at(w)) + tile('Promedio', withU(avg(vals(R, 'wind_kmh')), v), '') +
        tile('Viene del', domDir(R) || '—', 'rumbo más frecuente');
    }
    if (v === 'press') {
      const mx = ext(R, 'pressure_hpa', 1), mn = ext(R, 'pressure_hpa', -1);
      const first = R.find(r => r.pressure_hpa != null), last = [...R].reverse().find(r => r.pressure_hpa != null);
      const dlt = first && last ? last.pressure_hpa - first.pressure_hpa : null;
      return tile('Máxima', withU(mx && mx.pressure_hpa, v), at(mx)) + tile('Mínima', withU(mn && mn.pressure_hpa, v), at(mn)) +
        tile('Promedio', withU(avg(vals(R, 'pressure_hpa')), v), '') +
        tile('Variación', dlt == null ? '—' : (dlt > 0 ? '+' : '') + num(dlt, 1) + '<small>hPa</small>', dlt == null ? '' : dlt > 0.4 ? 'subiendo en el día' : dlt < -0.4 ? 'bajando en el día' : 'estable');
    }
    const u = ext(R, 'uvi', 1), s = ext(R, 'solar_wm2', 1);
    const strong = R.filter(r => r.uvi >= 6).length * 10;
    return tile('UV máximo', num(u && u.uvi, 0), u ? at(u) + ' · ' + uvText(u.uvi) : '') +
      tile('Radiación máx', num(s && s.solar_wm2, 0) + '<small>W/m²</small>', at(s)) +
      tile('UV alto (6+)', strong ? num(strong / 60, 1) + '<small>h</small>' : '—', 'horas en el día') +
      tile('Radiación prom', num(avg(vals(R, 'solar_wm2')), 0) + '<small>W/m²</small>', 'día completo');
  }
  function rainDayTiles(R) {
    const v = 'rain', e = rainBy.get(S.d);
    const st = R.length ? Math.max(0, ...vals(R, 'rain_daily_mm')) : null;
    const rr = ext(R.filter(r => r.rain_rate_mmh > 0), 'rain_rate_mmh', 1);
    const wet = R.filter(r => r.rain_rate_mmh > 0).length * 10;
    const mon = sum(rainRows().filter(r => monthKey(r.day) === monthKey(S.d) && r.day <= S.d).map(r => r.rain_mm));
    if (!e && !R.length) return tile('Lluvia del día', '—', 'sin registro') + tile('En el mes', withU(mon, v), 'hasta este día');
    return tile('Lluvia del día', withU(e ? e.mm : st, v), e ? (e.source === 'estacion' ? 'medida por la estación' : 'registro manual') : (st ? 'medida por la estación' : 'sin lluvia')) +
      tile('Intensidad máx', rr ? num(rr.rain_rate_mmh, 1) + '<small>mm/h</small>' : '—', rr ? at(rr) : R.length ? '' : 'sin datos de la estación') +
      tile('Lloviendo', wet ? (wet >= 60 ? num(wet / 60, 1) + '<small>h</small>' : wet + '<small>min</small>') : '—', R.length ? 'aprox.' : '') +
      tile('En el mes', withU(mon, v), 'hasta este día');
  }
  function domDir(R) {
    const c = new Array(16).fill(0);
    R.forEach(r => { if (r.wind_dir != null && r.wind_kmh > 0) c[Math.round(((r.wind_dir % 360) + 360) % 360 / 22.5) % 16]++; });
    const m = Math.max(...c);
    return m ? RUMBOS[c.indexOf(m)] : '';
  }
  const uvText = (u) => u >= 11 ? 'extremo' : u >= 8 ? 'muy alto' : u >= 6 ? 'alto' : u >= 3 ? 'moderado' : 'bajo';

  function aggTiles(R) {
    const v = S.v;
    if (!R.length) return '';
    if (v === 'temp') {
      const mx = ext(R, 'temp_max', 1), mn = ext(R, 'temp_min', -1);
      return tile('Máxima', withU(mx && mx.temp_max, v), whenD(mx), 'warm') + tile('Mínima', withU(mn && mn.temp_min, v), whenD(mn), 'cold') +
        tile('Prom. máximas', withU(avg(vals(R, 'temp_max')), v), 'mínimas ' + f(avg(vals(R, 'temp_min')), v)) +
        tile('Promedio', withU(avg(vals(R, 'temp_avg')), v), 'amplitud media ' + f(avg(R.filter(r => r.temp_max != null).map(r => r.temp_max - r.temp_min)), v));
    }
    if (v === 'hum') {
      const mx = ext(R, 'hum_max', 1), mn = ext(R, 'hum_min', -1);
      return tile('Máxima', withU(mx && mx.hum_max, v), whenD(mx)) + tile('Mínima', withU(mn && mn.hum_min, v), whenD(mn)) +
        tile('Promedio', withU(avg(vals(R, 'hum_avg')), v), '') + tile('Punto de rocío', withU(avg(vals(R, 'dew_avg')), 'temp'), 'promedio');
    }
    if (v === 'wind') {
      const g = ext(R, 'gust_max', 1), w = ext(R, 'wind_max', 1);
      return tile('Ráfaga máx', withU(g && g.gust_max, v), g ? whenD(g) + (g.gust_dir != null ? ' · ' + rumbo(g.gust_dir) : '') : '') +
        tile('Viento máx', withU(w && w.wind_max, v), whenD(w)) + tile('Promedio', withU(avg(vals(R, 'wind_avg')), v), '') +
        tile('Ráfagas de 50+', String(R.filter(r => r.gust_max >= 50).length), 'días');
    }
    if (v === 'press') {
      const mx = ext(R, 'press_max', 1), mn = ext(R, 'press_min', -1);
      const sw = R.filter(r => r.press_max != null).map(r => ({ day: r.day, d: r.press_max - r.press_min }));
      const big = ext(sw, 'd', 1);
      return tile('Máxima', withU(mx && mx.press_max, v), whenD(mx)) + tile('Mínima', withU(mn && mn.press_min, v), whenD(mn)) +
        tile('Promedio', withU(avg(vals(R, 'press_avg')), v), '') + tile('Mayor cambio', big ? num(big.d, 1) + '<small>hPa</small>' : '—', big ? 'en un día, ' + whenD(big) : '');
    }
    if (v === 'rain') {
      const tot = sum(vals(R, 'rain_mm'));
      const wet = R.filter(r => r.rain_mm >= 0.2);
      const big = ext(wet, 'rain_mm', 1), rr = ext(R.filter(r => r.rain_rate_max > 0), 'rain_rate_max', 1);
      const yrs = S.m === 'todo' ? new Set(R.map(r => r.day.slice(0, 4))).size : 0;
      return tile('Lluvia total', withU(tot, v), yrs > 1 ? 'en ' + yrs + ' años' : '') + tile('Días con lluvia', String(wet.length), wet.length ? 'promedio ' + num(tot / wet.length, 1) + ' mm' : '') +
        tile('Más en un día', withU(big ? big.rain_mm : null, v), whenD(big)) +
        tile('Intensidad máx', rr ? num(rr.rain_rate_max, 1) + '<small>mm/h</small>' : '—', whenD(rr));
    }
    const u = ext(R, 'uvi_max', 1), s = ext(R, 'solar_max', 1);
    return tile('UV máximo', num(u && u.uvi_max, 0), u ? whenD(u) : '') +
      tile('Radiación máx', num(s && s.solar_max, 0) + '<small>W/m²</small>', whenD(s)) +
      tile('UV máx promedio', num(avg(vals(R, 'uvi_max')), 1), 'por día') +
      tile('Días UV 8+', String(R.filter(r => r.uvi_max >= 8).length), 'muy alto o extremo');
  }

  // ---------- Conteos del período ----------
  function renderCounts() {
    const card = $('counts-card');
    const R = periodRows(daily);
    if (S.m === 'dia' || S.v === 'rain' || !R.length) { card.hidden = true; return; }
    card.hidden = false;
    $('counts-title').textContent = S.m === 'mes' ? 'Días del mes' : S.m === 'anio' ? 'Días del año' : 'Días con datos';
    const n = (fn) => String(R.filter(fn).length);
    const g = ext(R, 'gust_max', 1);
    const total = S.m === 'mes' ? daysInMonth(S.d) : null;
    const rows = [
      ['Días con datos', R.length + (total ? ' <small>de ' + total + '</small>' : '')],
      ['Días de 35° o más', n(r => r.temp_max >= 35)],
      ['Días de 30° o más', n(r => r.temp_max >= 30)],
      ['Noches tropicales (mín. 20° o más)', n(r => r.temp_min >= 20)],
      ['Heladas (mín. 0° o menos)', n(r => r.temp_min <= 0)],
      ['Mayor ráfaga', g ? num(g.gust_max, 0) + ' km/h <small>' + whenD(g) + '</small>' : '—'],
    ];
    $('counts').innerHTML = rows.map(([k, x]) => '<div class="h-row"><span class="k">' + k + '</span><span class="x">' + x + '</span></div>').join('');
  }

  // ---------- Récords de la estación ----------
  function renderRecords() {
    $('records-title').textContent = (firstDay ? 'Récords de la estación · desde ' + dLong(firstDay) : 'Récords de la estación') +
      (rainFirst() ? ' · lluvias desde ' + dLong(rainFirst()) : '');
    if (!daily.length && !rain.length) { $('records').innerHTML = '<div class="h-empty">Todavía no hay días guardados.</div>'; return; }
    const link = (r, txt) => r ? '<a href="#" data-day="' + r.day + '"><span class="x">' + txt + '<small>' + dLong(r.day) + '</small></span></a>' : '<span class="x">—</span>';
    const amp = daily.filter(r => r.temp_max != null).map(r => ({ day: r.day, a: r.temp_max - r.temp_min }));
    const wet = rainRows().filter(r => r.rain_mm >= 0.2);
    const sumBy = (keyFn) => { const m = new Map(); wet.forEach(r => m.set(keyFn(r.day), (m.get(keyFn(r.day)) || 0) + r.rain_mm)); return [...m].map(([k, t]) => ({ k, t })); };
    const bigM = ext(sumBy(monthKey), 't', 1), bigY = ext(sumBy(d => d.slice(0, 4)), 't', 1);
    const linkM = (r, go, label) => r ? '<a href="#" data-go="' + go + '"><span class="x">' + f(r.t, 'rain') + '<small>' + label + '</small></span></a>' : '<span class="x">—</span>';
    const items = [
      ['Más calor', 'temp_max', 1, (r) => f(r.temp_max, 'temp')],
      ['Más frío', 'temp_min', -1, (r) => f(r.temp_min, 'temp')],
      ['Mayor amplitud en un día', null, 0, null, ext(amp, 'a', 1), (r) => f(r.a, 'temp')],
      ['Ráfaga más fuerte', 'gust_max', 1, (r) => num(r.gust_max, 0) + ' km/h' + (r.gust_dir != null ? ' ' + rumbo(r.gust_dir) : '')],
      ['Día más lluvioso', null, 0, null, ext(wet, 'rain_mm', 1), (r) => f(r.rain_mm, 'rain')],
      ['Mes más lluvioso', 'M'],
      ['Año más lluvioso', 'Y'],
      ['Lluvia más intensa', null, 0, null, ext(daily.filter(r => r.rain_rate_max > 0), 'rain_rate_max', 1), (r) => num(r.rain_rate_max, 1) + ' mm/h'],
      ['Presión más alta', 'press_max', 1, (r) => f(r.press_max, 'press')],
      ['Presión más baja', 'press_min', -1, (r) => f(r.press_min, 'press')],
      ['Humedad más baja', 'hum_min', -1, (r) => f(r.hum_min, 'hum')],
      ['UV más alto', 'uvi_max', 1, (r) => num(r.uvi_max, 0)],
    ];
    $('records').innerHTML = items.map(([label, k, dir, fmt, row, fmt2]) => {
      if (k === 'M') return '<div class="h-row"><span class="k">' + label + '</span>' + linkM(bigM, bigM && 'mes:' + bigM.k + '-01', bigM && MESES[+bigM.k.slice(5, 7) - 1] + ' ' + bigM.k.slice(0, 4)) + '</div>';
      if (k === 'Y') return '<div class="h-row"><span class="k">' + label + '</span>' + linkM(bigY, bigY && 'anio:' + bigY.k + '-01-01', bigY && bigY.k) + '</div>';
      const r = k ? ext(daily, k, dir) : row;
      return '<div class="h-row"><span class="k">' + label + '</span>' + link(r, r ? (fmt || fmt2)(r) : '') + '</div>';
    }).join('');
  }

  // ---------- Gráficos ----------
  function niceTicks(lo, hi, n) {
    const span = hi - lo || 1;
    const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw) || 10 * p;
    const out = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(+t.toFixed(6));
    return { ticks: out, step };
  }
  function frame() {
    const wrap = $('chart');
    const W = Math.max(280, Math.round(wrap.clientWidth || 340));
    const H = Math.round(Math.min(280, Math.max(190, W * 0.55)));
    return { wrap, W, H, pl: 34, pr: 8, pt: 18, pb: 22 };
  }
  function yScale(F, lo, hi) { return (v) => F.pt + (1 - (v - lo) / (hi - lo)) * (F.H - F.pt - F.pb); }
  function range(values, v) {
    let lo = Math.min(...values), hi = Math.max(...values);
    if (VARS[v].zero) lo = 0;
    const pad = Math.max(v === 'press' ? 1 : v === 'temp' ? 1 : 0.5, (hi - lo) * 0.1);
    if (!VARS[v].zero) lo -= pad;
    hi += pad;
    if (v === 'rain') hi = Math.max(hi, 2);
    if (v === 'sun') hi = Math.max(hi, 4);
    if (v === 'wind') hi = Math.max(hi, 10);
    if (VARS[v].clamp) { lo = Math.max(VARS[v].clamp[0], lo); hi = Math.min(VARS[v].clamp[1], hi); }
    const t = niceTicks(lo, hi, 4);
    return { lo: Math.min(lo, t.ticks[0]), hi, ticks: t.ticks };
  }
  function grid(F, y, ticks, v) {
    const u = v === 'temp' ? '°' : v === 'hum' ? '%' : '';
    return ticks.map(t => '<line x1="' + F.pl + '" x2="' + (F.W - F.pr) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '" stroke="rgba(255,255,255,.06)"/>' +
      '<text x="' + (F.pl - 6) + '" y="' + (y(t) + 3.5).toFixed(1) + '" text-anchor="end">' + num(t, t % 1 ? 1 : 0) + u + '</text>').join('');
  }
  const tipHtml = '<div class="h-tip" hidden></div>';
  function showTip(F, x, html) {
    const tip = F.wrap.querySelector('.h-tip');
    tip.hidden = false;
    tip.innerHTML = html;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(F.W - w / 2, Math.max(w / 2, x)) + 'px';
  }
  function hideTip(F) { const t = F.wrap.querySelector('.h-tip'); if (t) t.hidden = true; }

  function dayChart(R) {
    const F = frame(), v = S.v, cfg = VARS[v];
    $('chart-title').textContent = { temp: 'Temperatura cada 10 minutos', hum: 'Humedad cada 10 minutos', wind: 'Viento y ráfagas cada 10 minutos', press: 'Presión cada 10 minutos', rain: 'Lluvia acumulada en el día', sun: 'Índice UV cada 10 minutos' }[v];
    $('chart-hint').textContent = R.length ? 'Tocá o pasá el dedo por el gráfico para ver cada lectura.' : '';
    const pts = R.filter(r => r[cfg.key] != null);
    if (!pts.length) { F.wrap.innerHTML = '<div class="h-empty">' + (S.d < (firstDay || today()) ? 'La estación empezó a guardar datos el ' + dLong(firstDay || today()) + '.' : 'No hay lecturas guardadas para este día.') + '</div>'; $('chart-hint').textContent = ''; return; }
    const lines = v === 'wind' ? [{ k: 'gust_kmh', c: cfg.color, w: 2 }, { k: 'wind_kmh', c: '#7f74b8', w: 1.6 }] : [{ k: cfg.key, c: cfg.color, w: 2.2 }];
    const all = lines.flatMap(l => vals(R, l.k));
    const { lo, hi, ticks } = range(all, v);
    const y = yScale(F, lo, hi);
    const x = (m) => F.pl + (m / 1440) * (F.W - F.pl - F.pr);
    const base = F.H - F.pb;
    let s = '<svg viewBox="0 0 ' + F.W + ' ' + F.H + '" width="' + F.W + '" height="' + F.H + '" role="img" aria-label="' + $('chart-title').textContent + '">';
    s += '<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + cfg.color + '" stop-opacity=".28"/><stop offset="1" stop-color="' + cfg.color + '" stop-opacity="0"/></linearGradient></defs>';
    s += grid(F, y, ticks, v);
    [0, 6, 12, 18, 24].forEach(h => { s += '<text x="' + x(h * 60).toFixed(1) + '" y="' + (F.H - 5) + '" text-anchor="' + (h === 0 ? 'start' : h === 24 ? 'end' : 'middle') + '">' + String(h).padStart(2, '0') + 'h</text>'; });
    const xy = R.map(r => x(minuteOfDay(r.observed_at)));
    lines.forEach((l, li) => {
      let path = '', area = '', prev = null, segStart = null;
      R.forEach((r, i) => {
        if (r[l.k] == null) { prev = null; return; }
        const px = xy[i], py = y(r[l.k]);
        const brk = !prev || (new Date(r.observed_at) - new Date(prev.observed_at)) > 35 * 60000;
        if (brk) { if (segStart != null && li === 0) area += 'L' + prevX.toFixed(1) + ' ' + base + 'L' + segStart.toFixed(1) + ' ' + base + 'Z'; segStart = px; area += 'M' + px.toFixed(1) + ' ' + base + 'L' + px.toFixed(1) + ' ' + py.toFixed(1); }
        else area += 'L' + px.toFixed(1) + ' ' + py.toFixed(1);
        path += (brk ? 'M' : 'L') + px.toFixed(1) + ' ' + py.toFixed(1);
        prev = r; prevX = px;
      });
      if (li === 0 && segStart != null) area += 'L' + prevX.toFixed(1) + ' ' + base + 'L' + segStart.toFixed(1) + ' ' + base + 'Z';
      if (li === 0) s += '<path d="' + area + '" fill="url(#ga)"/>';
      s += '<path d="' + path + '" fill="none" stroke="' + l.c + '" stroke-width="' + l.w + '" stroke-linejoin="round" stroke-linecap="round"/>';
    });
    var prevX;
    // Máxima y mínima marcadas.
    const mark = (r, color, above) => {
      if (!r) return '';
      const px = x(minuteOfDay(r.observed_at)), py = y(r[cfg.key]);
      const anchor = px < F.pl + 30 ? 'start' : px > F.W - 30 ? 'end' : 'middle';
      return '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="4.5" fill="' + color + '" stroke="#0f1d27" stroke-width="2"/>' +
        '<text x="' + px.toFixed(1) + '" y="' + (above ? py - 9 : py + 17).toFixed(1) + '" text-anchor="' + anchor + '" style="fill:' + color + ';font-weight:500">' + f(r[cfg.key], v) + '</text>';
    };
    const mx = ext(pts, cfg.key, 1), mn = ext(pts, cfg.key, -1);
    if (v === 'temp' || v === 'hum' || v === 'press') s += mark(mx, v === 'temp' ? WARM : cfg.color, true) + (mn !== mx ? mark(mn, v === 'temp' ? COLD : cfg.color, false) : '');
    else if (mx && mx[cfg.key] > 0 && v !== 'rain') s += mark(mx, cfg.color, true);
    if (S.d === today()) {
      const nx = x(minuteOfDay(Date.now()));
      s += '<line x1="' + nx.toFixed(1) + '" x2="' + nx.toFixed(1) + '" y1="' + F.pt + '" y2="' + base + '" stroke="rgba(255,255,255,.22)" stroke-dasharray="2 3"/>' +
        '<text x="' + (nx + (nx > F.W - 40 ? -4 : 4)).toFixed(1) + '" y="' + (F.pt - 6) + '" text-anchor="' + (nx > F.W - 40 ? 'end' : 'start') + '">ahora</text>';
    }
    s += '<line class="xh" y1="' + F.pt + '" y2="' + base + '" stroke="rgba(255,255,255,.35)" visibility="hidden"/><circle class="xp" r="5" fill="' + cfg.color + '" stroke="#0f1d27" stroke-width="2" visibility="hidden"/>';
    s += '</svg>' + tipHtml;
    F.wrap.innerHTML = s;
    if (v === 'wind') F.wrap.insertAdjacentHTML('beforeend', '<div class="h-legend" style="display:flex;gap:14px;font-size:11.5px;color:#9fb4c3;margin-top:4px"><span><i style="display:inline-block;width:10px;height:3px;background:' + cfg.color + ';vertical-align:middle;margin-right:5px"></i>Ráfaga</span><span><i style="display:inline-block;width:10px;height:3px;background:#7f74b8;vertical-align:middle;margin-right:5px"></i>Viento</span></div>');

    // Marcador al tocar: la lectura más cercana.
    const svg = F.wrap.querySelector('svg'), xh = svg.querySelector('.xh'), xp = svg.querySelector('.xp');
    const idx = R.map((r, i) => i).filter(i => R[i][cfg.key] != null);
    function show(e) {
      const rc = svg.getBoundingClientRect();
      const px = (e.clientX - rc.left) * (F.W / rc.width);
      let best = idx[0];
      idx.forEach(i => { if (Math.abs(xy[i] - px) < Math.abs(xy[best] - px)) best = i; });
      const r = R[best], qx = xy[best], qy = y(r[cfg.key]);
      xh.setAttribute('x1', qx); xh.setAttribute('x2', qx); xh.setAttribute('visibility', 'visible');
      xp.setAttribute('cx', qx); xp.setAttribute('cy', qy); xp.setAttribute('visibility', 'visible');
      let txt = hm(r.observed_at) + ' · <b>' + f(r[cfg.key], v) + '</b>';
      if (v === 'wind') txt = hm(r.observed_at) + ' · ráfaga <b>' + num(r.gust_kmh, 0) + '</b> · viento ' + num(r.wind_kmh, 0) + ' km/h' + (r.wind_dir != null ? ' ' + rumbo(r.wind_dir) : '');
      if (v === 'temp' && r.humidity != null) txt += ' · ' + num(r.humidity, 0) + '%';
      if (v === 'rain' && r.rain_rate_mmh > 0) txt += ' · ' + num(r.rain_rate_mmh, 1) + ' mm/h';
      if (v === 'sun' && r.solar_wm2 != null) txt += ' · ' + num(r.solar_wm2, 0) + ' W/m²';
      showTip(F, qx * rc.width / F.W, txt);
    }
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerleave', () => { xh.setAttribute('visibility', 'hidden'); xp.setAttribute('visibility', 'hidden'); hideTip(F); });
  }

  // Mes: una barra por día. Año: una por mes. Todo: una por mes desde el primer dato.
  function buckets() {
    const v = VARS[S.v];
    const fromRows = (rows) => {
      if (!rows.length) return null;
      if (v.agg === 'range') {
        const lo = vals(rows, v.lo), hi = vals(rows, v.hi);
        if (!lo.length) return null;
        return { lo: Math.min(...lo), hi: Math.max(...hi), n: rows.length };
      }
      const a = vals(rows, v.field);
      if (!a.length) return null;
      return { val: v.how === 'sum' ? sum(a) : Math.max(...a), n: rows.length };
    };
    const src = source();
    const srcBy = new Map(src.map(r => [r.day, r]));
    if (S.m === 'mes') {
      const n = daysInMonth(S.d), out = [];
      for (let i = 1; i <= n; i++) {
        const d = monthKey(S.d) + '-' + String(i).padStart(2, '0');
        const r = srcBy.get(d);
        out.push({ key: d, label: String(i), tick: i === 1 || i % 5 === 0, title: dShort(d), b: r ? fromRows([r]) : null, go: { m: 'dia', d } });
      }
      return out;
    }
    if (S.m === 'todo' && S.v === 'rain') {
      const out = [];
      for (let y = +minDay().slice(0, 4); y <= +today().slice(0, 4); y++) {
        const rows = src.filter(r => +r.day.slice(0, 4) === y);
        out.push({ key: String(y), label: String(y), tick: true, title: String(y), b: fromRows(rows) || { val: 0, n: 0 }, go: { m: 'anio', d: y + '-01-01' } });
      }
      return out;
    }
    let months = [];
    if (S.m === 'anio') for (let i = 0; i < 12; i++) months.push(S.d.slice(0, 4) + '-' + String(i + 1).padStart(2, '0'));
    else { let m = monthKey(minDay()); while (m <= monthKey(today())) { months.push(m); m = monthKey(addMonths(m + '-01', 1)); } }
    return months.map((m, i) => {
      const rows = src.filter(r => monthKey(r.day) === m);
      const mi = +m.slice(5, 7) - 1;
      const label = MES3[mi].charAt(0).toUpperCase();
      const year = S.m === 'todo' && (mi === 0 || i === 0) ? m.slice(0, 4) : '';
      return { key: m, label, year, tick: true, title: MESES[mi] + ' ' + m.slice(0, 4), b: fromRows(rows), go: { m: 'mes', d: m + '-01' } };
    });
  }

  let selected = null;
  let lastSig = '';
  function aggChart() {
    const F = frame(), v = S.v, cfg = VARS[v];
    if (S.m === 'todo' && v !== 'rain') F.pb = 36;
    const B = buckets();
    const per = S.m === 'mes' ? 'día' : (S.m === 'todo' && v === 'rain') ? 'año' : 'mes';
    $('chart-title').textContent = cfg.agg === 'range'
      ? 'Mínima y máxima de cada ' + per
      : ({ wind: 'Ráfaga máxima de cada ', rain: 'Lluvia de cada ', sun: 'UV máximo de cada ' }[v]) + per;
    $('chart-hint').textContent = B.some(x => x.b) ? 'Tocá una barra para ver el dato y tocala de nuevo para abrir ese ' + per + '.' : '';
    const has = B.filter(x => x.b);
    if (!has.length) { F.wrap.innerHTML = '<div class="h-empty">Todavía no hay datos guardados en este período.</div>'; return; }
    const all = cfg.agg === 'range' ? has.flatMap(x => [x.b.lo, x.b.hi]) : has.map(x => x.b.val);
    const { lo, hi, ticks } = range(all, v);
    const y = yScale(F, lo, hi);
    const slot = (F.W - F.pl - F.pr) / B.length;
    const bw = Math.max(3, Math.min(cfg.agg === 'range' ? 12 : 18, slot * 0.62));
    const cx = (i) => F.pl + slot * (i + 0.5);
    const base = F.H - F.pb;
    let s = '<svg viewBox="0 0 ' + F.W + ' ' + F.H + '" width="' + F.W + '" height="' + F.H + '" role="img" aria-label="' + $('chart-title').textContent + '">';
    s += '<defs><linearGradient id="gr" gradientUnits="userSpaceOnUse" x1="0" y1="' + y(hi) + '" x2="0" y2="' + y(lo) + '">' +
      (cfg.grad ? '<stop offset="0" stop-color="' + WARM + '"/><stop offset="1" stop-color="' + COLD + '"/>' : '<stop offset="0" stop-color="' + cfg.color + '"/><stop offset="1" stop-color="' + cfg.color + '" stop-opacity=".55"/>') +
      '</linearGradient></defs>';
    s += grid(F, y, ticks, v);
    B.forEach((x, i) => {
      if (x.tick) s += '<text x="' + cx(i).toFixed(1) + '" y="' + (base + 15) + '" text-anchor="middle">' + x.label + '</text>';
      if (x.year) s += '<text x="' + (F.pl + slot * i + 1).toFixed(1) + '" y="' + (base + 29) + '" style="fill:#9fb4c3">' + x.year + '</text>';
      const sel = selected === x.key;
      s += '<rect class="bar-hit" data-i="' + i + '" x="' + (F.pl + slot * i).toFixed(1) + '" y="' + F.pt + '" width="' + slot.toFixed(1) + '" height="' + (base - F.pt) + '" fill="' + (sel ? 'rgba(255,255,255,.06)' : 'transparent') + '"/>';
      if (!x.b) return;
      let y1, y2;
      if (cfg.agg === 'range') { y1 = y(x.b.hi); y2 = y(x.b.lo); if (y2 - y1 < bw) { const m = (y1 + y2) / 2; y1 = m - bw / 2; y2 = m + bw / 2; } }
      else { y1 = y(x.b.val); y2 = base; if (x.b.val > 0 && y2 - y1 < 2) y1 = y2 - 2; }
      if (y2 > y1) s += '<rect class="bar" x="' + (cx(i) - bw / 2).toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (y2 - y1).toFixed(1) + '" rx="' + Math.min(bw / 2, 6).toFixed(1) + '" fill="url(#gr)" pointer-events="none"' + (sel ? ' stroke="#f2f6f8" stroke-width="1.5"' : '') + '/>';
    });
    s += '</svg>' + tipHtml;
    F.wrap.innerHTML = s;
    const svg = F.wrap.querySelector('svg');
    const txt = (x) => {
      if (!x.b) return x.title + ' · sin datos';
      const val = cfg.agg === 'range' ? '<b>' + f(x.b.lo, v) + ' – ' + f(x.b.hi, v) + '</b>' : '<b>' + f(x.b.val, v) + '</b>';
      return x.title + ' · ' + val;
    };
    const at = (e) => {
      const rc = svg.getBoundingClientRect();
      const i = Math.floor(((e.clientX - rc.left) * (F.W / rc.width) - F.pl) / slot);
      return i >= 0 && i < B.length ? i : -1;
    };
    svg.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const i = at(e);
      if (i < 0) return hideTip(F);
      showTip(F, cx(i) * svg.getBoundingClientRect().width / F.W, txt(B[i]));
    });
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(F); });
    svg.addEventListener('click', (e) => {
      const i = at(e);
      if (i < 0) return;
      const x = B[i];
      // Con mouse se abre directo; con el dedo, el primer toque muestra el dato y el segundo abre.
      if (x.b && (e.pointerType === 'mouse' || selected === x.key)) { selected = null; Object.assign(S, x.go); render(); return; }
      selected = x.key;
      aggChart();
      showTip(F, cx(i) * svg.getBoundingClientRect().width / F.W, txt(x));
    });
  }

  // ---------- Lluvias: botón de registrar, acumulado del año y lista ----------
  const PENCIL = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
  function renderRainExtras() {
    if (S.v === 'dam') return;
    const isRain = S.v === 'rain';
    const act = $('chart-action');
    act.innerHTML = !isRain ? '' : canWrite() ? '<button type="button" class="h-act" id="add-rain">+ Registrar</button>'
      : !session ? '<a class="h-act" href="./?login">Iniciá sesión para registrar</a>' : '';
    renderCum();
    renderRainList();
  }

  // Acumulado del año: una línea por año (el elegido resaltado), como en el Pluviómetro.
  const YEAR_COLORS = ['#7cc4ec', '#f0a46e', '#6fd0c0', '#c3b3f5', '#f5d06e', '#a9bfe6'];
  function renderCum() {
    const card = $('cum-card');
    if (S.v !== 'rain' || (S.m !== 'anio' && S.m !== 'todo') || !rain.length) { card.hidden = true; return; }
    card.hidden = false;
    const rows = rainRows();
    const years = [...new Set(rows.map(r => +r.day.slice(0, 4)))].sort();
    const sel = S.m === 'anio' ? +S.d.slice(0, 4) : +today().slice(0, 4);
    if (!years.includes(sel)) years.push(sel);
    const wrap = $('cum');
    const W = Math.max(280, Math.round(wrap.clientWidth || 340)), H = Math.round(Math.min(260, Math.max(180, W * 0.5)));
    const F = { wrap, W, H, pl: 38, pr: 8, pt: 14, pb: 22 };
    const doy = (d) => (parse(d) - Date.UTC(+d.slice(0, 4), 0, 1)) / 86400000;
    const series = years.map(y => {
      let acc = 0; const pts = [[0, 0]];
      rows.filter(r => +r.day.slice(0, 4) === y).forEach(r => { acc += r.rain_mm; pts.push([doy(r.day), acc]); });
      const end = y === +today().slice(0, 4) ? doy(today()) : 365;
      pts.push([end, acc]);
      return { y, pts, total: acc };
    });
    const hi = Math.max(10, ...series.map(s => s.total)) * 1.08;
    const { ticks } = niceTicks(0, hi, 4);
    const y = yScale(F, 0, hi), x = (d) => F.pl + d / 365 * (W - F.pl - F.pr);
    let h = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Lluvia acumulada por año">';
    h += ticks.map(t => '<line x1="' + F.pl + '" x2="' + (W - F.pr) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '" stroke="rgba(255,255,255,.06)"/><text x="' + (F.pl - 6) + '" y="' + (y(t) + 3.5).toFixed(1) + '" text-anchor="end">' + num(t, 0) + '</text>').join('');
    MES3.forEach((m, i) => { if (i % 2 === 0) h += '<text x="' + x(i * 30.4 + 15).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle">' + m.charAt(0).toUpperCase() + '</text>'; });
    series.sort((a, b) => (a.y === sel) - (b.y === sel)).forEach(sr => {
      const on = sr.y === sel, c = YEAR_COLORS[years.indexOf(sr.y) % YEAR_COLORS.length];
      const d = sr.pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1) + (i < sr.pts.length - 1 ? ' H' + x(sr.pts[i + 1][0]).toFixed(1) : '')).join(' ');
      h += '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (on ? 2.6 : 1.4) + '" stroke-opacity="' + (on ? 1 : .5) + '" stroke-linejoin="round"/>';
      const last = sr.pts[sr.pts.length - 1];
      if (on) h += '<circle cx="' + x(last[0]).toFixed(1) + '" cy="' + y(last[1]).toFixed(1) + '" r="4" fill="' + c + '" stroke="#0f1d27" stroke-width="2"/>';
    });
    h += '</svg>';
    wrap.innerHTML = h;
    $('cum-legend').innerHTML = years.map(yr => { const sr = series.find(s => s.y === yr); return '<span' + (yr === sel ? ' style="color:#f2f6f8;font-weight:600"' : '') + '><i style="background:' + YEAR_COLORS[years.indexOf(yr) % YEAR_COLORS.length] + '"></i>' + yr + ' · ' + num(sr.total, 0) + ' mm</span>'; }).join('');
  }

  let listAll = false;
  function renderRainList() {
    const card = $('rain-card');
    if (S.v !== 'rain') { card.hidden = true; return; }
    let R;
    if (S.m === 'dia') R = rainBy.has(S.d) ? [rainBy.get(S.d)] : [];
    else R = periodRows(rain).slice().reverse();
    if (S.m === 'todo' && !R.length) { card.hidden = true; return; }
    card.hidden = false;
    $('rain-title').textContent = S.m === 'dia' ? 'Registro del día' : S.m === 'mes' ? 'Lluvias del mes' : S.m === 'anio' ? 'Lluvias del año' : 'Todas las lluvias registradas';
    if (!R.length) {
      $('rain-list').innerHTML = '<div class="h-empty" style="padding:18px 8px">Sin lluvias registradas' + (S.m === 'dia' ? ' este día' : '') + '.</div>';
      return;
    }
    const LIMIT = S.m === 'mes' ? 40 : 12, shown = listAll ? R : R.slice(0, LIMIT);
    $('rain-list').innerHTML = shown.map(r =>
      '<div class="h-rain"><span class="d">' + (S.m === 'dia' ? dShort(r.day) : '<a href="#" data-day="' + r.day + '">' + (S.m === 'mes' ? DIAS[new Date(parse(r.day)).getUTCDay()].slice(0, 3) + ' ' + +r.day.slice(8, 10) : dShort(r.day) + (S.m === 'todo' ? " '" + r.day.slice(2, 4) : '')) + '</a>') + '</span>' +
      '<span class="n">' + escapeHtml(r.note) + '</span>' +
      '<span class="m">' + f(r.mm, 'rain') + (r.source === 'estacion' ? '<span class="src">estación</span>' : '') + '</span>' +
      (canWrite() ? '<button type="button" class="h-edit" data-edit="' + r.day + '" aria-label="Corregir el ' + dShort(r.day) + '">' + PENCIL + '</button>' : '') + '</div>').join('') +
      (R.length > shown.length ? '<button type="button" class="h-more" id="more-rain">Ver las ' + R.length + '</button>' : '');
  }
  const escapeHtml = (t) => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- Registrar / corregir / borrar ----------
  let editing = null;
  function openModal(day) {
    if (!canWrite()) return;
    const e = day ? rainBy.get(day) : null;
    editing = e ? e.day : null;
    $('modal-title').textContent = e ? 'Corregir lluvia del ' + dLong(e.day) : 'Registrar lluvia';
    $('f-date').value = e ? e.day : (S.m === 'dia' ? S.d : today());
    $('f-date').max = today();
    $('f-date').readOnly = !!e;
    $('f-mm').value = e ? e.mm : '';
    $('f-note').value = e ? e.note : '';
    $('f-del').hidden = !e;
    $('f-err').hidden = true;
    $('modal-bg').hidden = false;
    setTimeout(() => $('f-mm').focus(), 50);
  }
  function closeModal() { $('modal-bg').hidden = true; editing = null; }
  async function afterWrite() {
    await loadRain();
    closeModal();
    render();
  }
  function showErr(t) { $('f-err').textContent = t; $('f-err').hidden = false; }
  $('rain-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const date = $('f-date').value, mm = parseFloat(String($('f-mm').value).replace(',', '.')), note = $('f-note').value.trim();
    if (!date || isNaN(mm) || mm < 0) return showErr('Revisá la fecha y los milímetros.');
    if (!editing && rainBy.has(date) && !confirm('Ya hay ' + f(rainBy.get(date).mm, 'rain') + ' registrados el ' + dLong(date) + '. ¿Reemplazarlos?')) return;
    $('f-save').disabled = true;
    const { error } = await client.from('rain_entries').upsert({ user_id: zoneId, date, mm, note: note || null, source: 'manual', updated_at: new Date().toISOString() }, { onConflict: 'user_id,date' });
    $('f-save').disabled = false;
    if (error) return showErr('No se pudo guardar. Probá de nuevo.');
    afterWrite();
  });
  $('f-del').addEventListener('click', async () => {
    if (!editing || !confirm('¿Borrar la lluvia del ' + dLong(editing) + '?')) return;
    $('f-del').disabled = true;
    const { error } = await client.from('rain_entries').delete().eq('user_id', zoneId).eq('date', editing);
    $('f-del').disabled = false;
    if (error) return showErr('No se pudo borrar. Probá de nuevo.');
    afterWrite();
  });
  $('f-cancel').addEventListener('click', closeModal);
  $('modal-bg').addEventListener('click', (e) => { if (e.target === $('modal-bg')) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('modal-bg').hidden) closeModal(); });
  document.addEventListener('click', (e) => {
    if (e.target.closest('#add-rain')) return openModal(null);
    const ed = e.target.closest('[data-edit]');
    if (ed) return openModal(ed.dataset.edit);
    if (e.target.closest('#more-rain')) { listAll = true; renderRainList(); return; }
    const a = e.target.closest('#rain-list a[data-day]');
    if (a) { e.preventDefault(); S.m = 'dia'; S.d = a.dataset.day; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  // ---------- Diques ----------
  const damNames = () => [...new Set(dams.map(r => r.dam))].sort((a, b) => a.localeCompare(b, 'es'));
  const mFmt = (v) => num(v, 2) + ' m';
  const vsSpill = (r) => r.spill == null ? '' : r.level >= r.spill ? 'vierte +' + num(r.level - r.spill, 2) + ' m' : 'faltan ' + num(r.spill - r.level, 2) + ' m';
  function renderDam() {
    $('counts-card').hidden = true;
    $('cum-card').hidden = true;
    $('rain-card').hidden = true;
    setStatus('');
    const all = dams.filter(r => r.dam === damSel);
    const sel = '<select class="h-select" id="dam-sel" aria-label="Dique">' + damNames().map(n => '<option' + (n === damSel ? ' selected' : '') + '>' + escapeHtml(n) + '</option>').join('') + '</select>';
    $('chart-action').innerHTML = sel;
    let R, t0, t1, title;
    if (S.m === 'dia') {
      // El registro de ese día (o el último anterior) y la evolución de los 12 meses previos.
      const upto = all.filter(r => r.day <= S.d);
      const cur = upto[upto.length - 1], prev = upto[upto.length - 2];
      if (!cur) { $('tiles').hidden = true; $('chart').innerHTML = '<div class="h-empty">No hay registros de ' + escapeHtml(damSel) + ' hasta este día.</div>'; $('chart-title').textContent = damSel; $('chart-hint').textContent = ''; }
      else {
        $('tiles').hidden = false;
        $('tiles').innerHTML = tile('Cota', num(cur.level, 2) + '<small>m</small>', cur.day === S.d ? 'registro del día' : 'último registro: ' + dShort(cur.day)) +
          tile('Vertedero', cur.spill == null ? '—' : num(cur.spill, 2) + '<small>m</small>', vsSpill(cur), cur.spill != null && cur.level >= cur.spill ? 'cold' : '') +
          tile('Cambio', prev ? (cur.level - prev.level > 0 ? '+' : '') + num(cur.level - prev.level, 2) + '<small>m</small>' : '—', prev ? 'desde el ' + dShort(prev.day) + (prev.day.slice(0, 4) !== cur.day.slice(0, 4) ? ' ' + prev.day.slice(0, 4) : '') : '') +
          tile('Registros', String(all.length), 'desde ' + dLong(all[0].day));
        t1 = parse(S.d) + 86400000; t0 = parse(addMonths(S.d.slice(0, 8) + '01', -11));
        R = all.filter(r => parse(r.day) >= t0 && parse(r.day) < t1);
        title = damSel + ' · últimos 12 meses';
        damChart(R, t0, t1, title);
      }
      // Todos los diques ese día (o su último registro anterior).
      const list = damNames().map(n => { const u = dams.filter(r => r.dam === n && r.day <= S.d); return u[u.length - 1]; }).filter(Boolean);
      showDamList(list, 'Todos los diques' + (list.some(r => r.day !== S.d) ? ' · último registro' : ' el ' + dShort(S.d)), true);
      return;
    }
    if (S.m === 'mes') { t0 = parse(monthKey(S.d) + '-01'); t1 = parse(addMonths(monthKey(S.d) + '-01', 1)); title = damSel + ' en ' + MESES[+S.d.slice(5, 7) - 1]; }
    else if (S.m === 'anio') { t0 = Date.UTC(+S.d.slice(0, 4), 0, 1); t1 = Date.UTC(+S.d.slice(0, 4) + 1, 0, 1); title = damSel + ' en ' + S.d.slice(0, 4); }
    else { t0 = Date.UTC(+minDay().slice(0, 4), 0, 1); t1 = parse(today()) + 86400000; title = damSel + ' · todos los registros'; }
    R = all.filter(r => parse(r.day) >= t0 && parse(r.day) < t1);
    if (!R.length) $('tiles').hidden = true;
    else {
      const mx = ext(R, 'level', 1), mn = ext(R, 'level', -1), last = R[R.length - 1], first = R[0];
      const when = (r) => S.m === 'mes' ? 'el ' + +r.day.slice(8, 10) : 'el ' + dShort(r.day) + (S.m === 'todo' ? ' ' + r.day.slice(0, 4) : '');
      $('tiles').hidden = false;
      $('tiles').innerHTML = tile('Máxima', num(mx.level, 2) + '<small>m</small>', when(mx), 'cold') + tile('Mínima', num(mn.level, 2) + '<small>m</small>', when(mn)) +
        tile('Último registro', num(last.level, 2) + '<small>m</small>', when(last) + (vsSpill(last) ? ' · ' + vsSpill(last) : '')) +
        tile('Cambio', R.length > 1 ? (last.level - first.level > 0 ? '+' : '') + num(last.level - first.level, 2) + '<small>m</small>' : '—', R.length > 1 ? 'en ' + R.length + ' registros' : '1 registro');
    }
    damChart(R, t0, t1, title);
    showDamList(R.slice().reverse(), 'Registros de ' + damSel, false);
  }
  function damChart(R, t0, t1, title) {
    const F = frame();
    $('chart-title').textContent = title;
    if (!R.length) { F.wrap.innerHTML = '<div class="h-empty">No hay registros de ' + escapeHtml(damSel) + ' en este período.</div>'; $('chart-hint').textContent = ''; return; }
    $('chart-hint').textContent = 'Cada punto es un registro; donde pasaron más de 45 días sin datos, el tramo va punteado. La línea horizontal es el vertedero.';
    const spill = R[R.length - 1].spill;
    const vs = R.map(r => r.level).concat(spill != null ? [spill] : []);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const pad = Math.max(0.3, (hi - lo) * 0.12); lo -= pad; hi += pad;
    const { ticks } = niceTicks(lo, hi, 4);
    const y = yScale(F, lo, hi), x = (d) => F.pl + (parse(d) - t0) / (t1 - t0) * (F.W - F.pl - F.pr);
    const base = F.H - F.pb, c = VARS.dam.color;
    let h = '<svg viewBox="0 0 ' + F.W + ' ' + F.H + '" width="' + F.W + '" height="' + F.H + '" role="img" aria-label="' + escapeHtml(title) + '">';
    h += '<defs><linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".25"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>';
    h += ticks.map(t => '<line x1="' + F.pl + '" x2="' + (F.W - F.pr) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '" stroke="rgba(255,255,255,.06)"/><text x="' + (F.pl - 6) + '" y="' + (y(t) + 3.5).toFixed(1) + '" text-anchor="end">' + num(t, t % 1 ? 1 : 0) + '</text>').join('');
    // Etiquetas del eje de tiempo.
    const days = (t1 - t0) / 86400000;
    if (days <= 31) [1, 5, 10, 15, 20, 25, 30].forEach(dd => { const t = t0 + (dd - 1) * 86400000; if (t < t1) h += '<text x="' + x(iso(t)).toFixed(1) + '" y="' + (F.H - 5) + '" text-anchor="middle">' + dd + '</text>'; });
    else { let t = t0; while (t < t1) { const d = new Date(t); const lbl = days > 800 ? (d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : '') : MES3[d.getUTCMonth()].charAt(0).toUpperCase(); if (lbl) h += '<text x="' + x(iso(t)).toFixed(1) + '" y="' + (F.H - 5) + '" text-anchor="' + (days > 800 ? 'start' : 'middle') + '">' + lbl + '</text>'; t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); } }
    if (spill != null) h += '<line x1="' + F.pl + '" x2="' + (F.W - F.pr) + '" y1="' + y(spill).toFixed(1) + '" y2="' + y(spill).toFixed(1) + '" stroke="#9fd8f5" stroke-opacity=".6" stroke-dasharray="5 4"/><text x="' + (F.W - F.pr) + '" y="' + (y(spill) - 5).toFixed(1) + '" text-anchor="end" style="fill:#9fd8f5">vertedero ' + num(spill, 2) + '</text>';
    const xy = R.map(r => [x(r.day), y(r.level)]);
    const line = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    // Si pasan más de 45 días entre registros, ese tramo va punteado (no sabemos qué pasó en el medio).
    const gap = (i) => i > 0 && parse(R[i].day) - parse(R[i - 1].day) > 45 * 86400000;
    const solid = xy.map((p, i) => (i && !gap(i) ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const dashed = xy.map((p, i) => gap(i) ? 'M' + xy[i - 1][0].toFixed(1) + ' ' + xy[i - 1][1].toFixed(1) + ' L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) : '').join(' ');
    if (xy.length > 1) h += '<path d="' + line + ' L' + xy[xy.length - 1][0].toFixed(1) + ' ' + base + ' L' + xy[0][0].toFixed(1) + ' ' + base + ' Z" fill="url(#gd)"/><path d="' + solid + '" fill="none" stroke="' + c + '" stroke-width="2" stroke-linejoin="round"/>' +
      (dashed.trim() ? '<path d="' + dashed + '" fill="none" stroke="' + c + '" stroke-opacity=".5" stroke-width="1.6" stroke-dasharray="3 5"/>' : '');
    h += xy.map(p => '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (R.length > 60 ? 2 : 3.2) + '" fill="' + c + '"/>').join('');
    h += '<line class="xh" y1="' + F.pt + '" y2="' + base + '" stroke="rgba(255,255,255,.35)" visibility="hidden"/><circle class="xp" r="5.5" fill="' + c + '" stroke="#0f1d27" stroke-width="2" visibility="hidden"/>';
    h += '</svg>' + tipHtml;
    F.wrap.innerHTML = h;
    const svg = F.wrap.querySelector('svg'), xh = svg.querySelector('.xh'), xp = svg.querySelector('.xp');
    const show = (e) => {
      const rc = svg.getBoundingClientRect(), px = (e.clientX - rc.left) * (F.W / rc.width);
      let i = 0; xy.forEach((p, k) => { if (Math.abs(p[0] - px) < Math.abs(xy[i][0] - px)) i = k; });
      xh.setAttribute('x1', xy[i][0]); xh.setAttribute('x2', xy[i][0]); xh.setAttribute('visibility', 'visible');
      xp.setAttribute('cx', xy[i][0]); xp.setAttribute('cy', xy[i][1]); xp.setAttribute('visibility', 'visible');
      showTip(F, xy[i][0] * rc.width / F.W, dLong(R[i].day) + ' · <b>' + mFmt(R[i].level) + '</b>' + (vsSpill(R[i]) ? ' · ' + vsSpill(R[i]) : ''));
    };
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerleave', () => { xh.setAttribute('visibility', 'hidden'); xp.setAttribute('visibility', 'hidden'); hideTip(F); });
  }
  function showDamList(R, title, byDam) {
    const card = $('dam-card');
    card.hidden = false;
    $('dam-title').textContent = title;
    if (!R.length) { $('dam-list').innerHTML = '<div class="h-empty" style="padding:18px 8px">Sin registros.</div>'; return; }
    const LIMIT = byDam ? 99 : 12, shown = listAll ? R : R.slice(0, LIMIT);
    $('dam-list').innerHTML = shown.map(r => '<div class="h-rain"><span class="d" style="width:auto;flex:1">' +
      (byDam ? '<a href="#" data-dam="' + escapeHtml(r.dam) + '">' + escapeHtml(r.dam) + '</a>' + (r.day !== S.d ? ' <small style="color:#5f7788">' + dShort(r.day) + '</small>' : '')
        : '<a href="#" data-day="' + r.day + '">' + dShort(r.day) + (S.m === 'todo' || S.m === 'dia' ? " '" + r.day.slice(2, 4) : '') + '</a>') +
      '</span><span class="n" style="flex:none;text-align:right">' + vsSpill(r) + '</span><span class="m">' + mFmt(r.level) + '</span></div>').join('') +
      (R.length > shown.length ? '<button type="button" class="h-more" id="more-dam">Ver los ' + R.length + '</button>' : '');
  }
  document.addEventListener('change', (e) => { if (e.target.id === 'dam-sel') { damSel = e.target.value; render(); } });
  document.addEventListener('click', (e) => {
    if (e.target.closest('#more-dam')) { listAll = true; renderDam(); return; }
    const a = e.target.closest('#dam-list a');
    if (!a) return;
    e.preventDefault();
    if (a.dataset.dam) { damSel = a.dataset.dam; render(); return; }
    S.m = 'dia'; S.d = a.dataset.day; render(); window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ---------- Dibujar todo ----------
  async function render() {
    const seq = ++renderSeq;
    const sig = S.m + S.d + S.v + damSel;
    if (sig !== lastSig) { listAll = false; lastSig = sig; }
    clamp();
    saveUrl();
    renderHead();
    renderRecords();
    if (S.v === 'dam') { renderDam(); return; }
    $('dam-card').hidden = true;
    if (S.m === 'dia') {
      $('counts-card').hidden = true;
      // Mientras carga se muestra el resumen del día si ya lo tenemos.
      let R;
      try { setStatus(readingsCache.has(S.d) ? '' : 'Cargando…'); R = await loadDay(S.d); }
      catch (e) { if (seq === renderSeq) { setStatus('No se pudieron leer las lecturas. Revisá la conexión.'); } return; }
      if (seq !== renderSeq) return;
      setStatus('');
      $('tiles').innerHTML = dayTiles(R) || '';
      $('tiles').hidden = !$('tiles').innerHTML;
      dayChart(R);
      renderRainExtras();
    } else {
      const R = periodRows();
      $('tiles').innerHTML = aggTiles(R);
      $('tiles').hidden = !R.length;
      renderCounts();
      aggChart();
      renderRainExtras();
      setStatus('');
    }
  }
  function setStatus(t) { $('status').textContent = t; }

  // ---------- Eventos ----------
  $('seg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]');
    if (!b || b.dataset.m === S.m) return;
    S.m = b.dataset.m; selected = null; render();
  });
  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b || b.dataset.v === S.v) return;
    S.v = b.dataset.v; render();
  });
  $('prev').addEventListener('click', () => move(-1));
  $('next').addEventListener('click', () => move(1));
  $('pick').addEventListener('change', (e) => {
    const val = e.target.value;
    if (!val) return;
    S.d = val.length === 7 ? val + '-01' : val;
    render();
  });
  $('records').addEventListener('click', (e) => {
    const a = e.target.closest('a[data-day], a[data-go]');
    if (!a) return;
    e.preventDefault();
    if (a.dataset.go) { const [m, d] = a.dataset.go.split(':'); S.m = m; S.d = d; S.v = 'rain'; }
    else { S.m = 'dia'; S.d = a.dataset.day; if (/lluvi/i.test(a.closest('.h-row').textContent)) S.v = 'rain'; }
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea')) return;
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  });
  let rz;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => (S.m === 'dia' || S.v === 'dam' ? render() : (aggChart(), renderCum())), 150); });
  // Si se está mirando hoy, se actualiza cada 5 minutos y al volver a la app.
  async function refresh() {
    if (document.hidden) return;
    await Promise.all([loadDaily(), loadRain()]);
    if (S.d === today() || S.m !== 'dia') render();
  }
  setInterval(refresh, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  (async () => {
    setStatus('Cargando…');
    try { session = (await client.auth.getSession()).data.session; } catch (e) { session = null; }
    client.auth.onAuthStateChange((ev, s2) => { session = s2; if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') render(); });
    await Promise.all([loadDaily(), loadRain(), loadDams()]);
    render();
  })();
})();
