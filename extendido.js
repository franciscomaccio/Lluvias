(() => {
  'use strict';

  // Tarjeta "Pronóstico extendido" para la zona de la estación elegida en Configuración.
  // - Próximas 48 horas y días 1 a 16: Open-Meteo Forecast (elige el mejor modelo para la zona:
  //   ECMWF, GFS, ICON… ; desde el día ~10 los modelos de alta resolución se acaban y la precisión baja).
  // - Días 17 a 30: tendencia del ensamble ECMWF EC46 (51 corridas) vía Open-Meteo Seasonal:
  //   promedio de las corridas y qué parte de ellas trae lluvia. Es orientativa, no un pronóstico día a día.
  // Todo se pide desde el navegador (no pasa por Supabase) y solo se guarda en memoria.
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const $ = (id) => document.getElementById(id);
  const HOME = { name: 'Tejas del Sur', lat: -31.438, lon: -64.312 }; // si no se puede leer la estación
  const DAYS = 16;   // del pronóstico común
  const UNTIL = 30;  // hasta acá llega la tendencia
  const DAY_FROM = 6, NIGHT_FROM = 18; // de día: 6 a 18 h; de noche: 18 a 6 h

  // ---------- Escalado de la tarjeta 1080×1920 ----------
  const stage = $('stage');
  const card = $('card');
  function fit() {
    const w = stage.getBoundingClientRect().width;
    card.style.transform = 'scale(' + (w / 1080) + ')';
  }
  new ResizeObserver(fit).observe(stage);

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const isNum = (v) => v !== null && v !== undefined && v !== '' && !isNaN(v);
  const deg = (v) => isNum(v) ? Math.round(v) + '°' : '—';
  const mm = (v) => v >= 9.5 ? Math.round(v) + '' : (Math.round(v * 2) / 2).toLocaleString('es-AR');
  // Las fechas de Open-Meteo vienen en hora local de la estación ("2026-12-09T14:00"): se tratan
  // como texto y se pasan a Date en UTC solo para sacar el día de la semana.
  const dOf = (ymd) => new Date(ymd + 'T12:00:00Z');
  const wd = (ymd, long) => dOf(ymd).toLocaleDateString('es-AR', { timeZone: 'UTC', weekday: long ? 'long' : 'short' }).replace('.', '');
  const dayNum = (ymd) => +ymd.slice(8, 10);
  const addDays = (ymd, n) => new Date(dOf(ymd).getTime() + n * 86400000).toISOString().slice(0, 10);

  // ---------- Ubicación: la estación elegida (igual que la tarjeta Estación) ----------
  const elegida = () => { try { return localStorage.getItem('climaEstacion') || null; } catch (e) { return null; } };
  let place = null; // { name, lat, lon, key }
  async function loadPlace() {
    const id = elegida();
    let q = client.from('stations').select('id, name, location_label, lat, lon, builtin');
    q = id ? q.eq('id', id) : q.eq('builtin', true);
    const { data } = await q.maybeSingle();
    if (data && isNum(data.lat) && isNum(data.lon)) {
      const name = data.builtin ? HOME.name : shortName(data.location_label || data.name);
      place = { name, lat: +data.lat, lon: +data.lon, key: id || '' };
    } else {
      place = { name: HOME.name, lat: HOME.lat, lon: HOME.lon, key: id || '' };
    }
  }
  // "TejasFran - Malagueño, Córdoba, AR" → "Malagueño, Córdoba"
  function shortName(s) {
    s = String(s || '').replace(/^.*? - /, '').replace(/, (AR|Argentina)$/i, '');
    return s || HOME.name;
  }

  // ---------- Datos ----------
  let fc = null;     // { t[], temp[], prob[], rain[], code[], wind[], gust[], day[], offset }
  let trend = null;  // [{ date, tmax, tmin, chance, rain }]
  let fetchedAt = null;

  async function loadForecast() {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + place.lat + '&longitude=' + place.lon +
      '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day' +
      '&forecast_days=' + DAYS + '&timezone=auto';
    const r = await fetch(url);
    if (!r.ok) throw new Error('forecast ' + r.status);
    const j = await r.json();
    const h = j.hourly;
    fc = { t: h.time, temp: h.temperature_2m, prob: h.precipitation_probability, rain: h.precipitation,
      code: h.weather_code, wind: h.wind_speed_10m, gust: h.wind_gusts_10m, day: h.is_day,
      offset: j.utc_offset_seconds || 0 };
  }

  async function loadTrend() {
    const url = 'https://seasonal-api.open-meteo.com/v1/seasonal?latitude=' + place.lat + '&longitude=' + place.lon +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&models=ecmwf_ec46&forecast_days=' + (UNTIL + 1) + '&timezone=auto';
    const r = await fetch(url);
    if (!r.ok) throw new Error('seasonal ' + r.status);
    const d = (await r.json()).daily;
    const members = (base) => Object.keys(d).filter(k => k === base || k.startsWith(base + '_member'));
    const kMax = members('temperature_2m_max'), kMin = members('temperature_2m_min'), kRain = members('precipitation_sum');
    const mean = (ks, i) => { const v = ks.map(k => d[k][i]).filter(isNum); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    trend = d.time.map((date, i) => {
      const rains = kRain.map(k => d[k][i]).filter(isNum);
      const sorted = rains.slice().sort((a, b) => a - b);
      return {
        date, tmax: mean(kMax, i), tmin: mean(kMin, i),
        // Qué parte de las corridas trae al menos 2 mm ese día (con 1 mm casi todos los días dan
        // "lluvia": el modelo llovizna de más).
        chance: rains.length ? Math.round(100 * rains.filter(v => v >= 2).length / rains.length) : null,
        rain: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null, // mediana
        n: rains.length,
      };
    });
  }

  // El último pronóstico se guarda en el celular para mostrarlo al toque mientras se pide uno
  // nuevo (Open-Meteo a veces tarda o falla). Solo para la misma estación.
  const CACHE_KEY = 'climaPronostico';
  function fromCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (!c || c.key !== (elegida() || '') || Date.now() - c.at > 2 * 86400000) return false;
      place = c.place; fc = c.fc; trend = c.trend; fetchedAt = new Date(c.at);
      return true;
    } catch (e) { return false; }
  }
  function toCache() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ key: place.key, at: fetchedAt.getTime(), place, fc, trend })); } catch (e) { /* lleno */ }
  }

  let retry = null;
  async function load() {
    clearTimeout(retry);
    try {
      const key = place && place.key;
      await loadPlace();
      if (key != null && key !== place.key) { fc = null; trend = null; } // cambió la estación
      // Las 48 h y los días se dibujan apenas llegan; la tendencia se suma después.
      const t = loadTrend().catch(() => null);
      try {
        await loadForecast();
      } catch (e) {
        setStatus(fc ? 'No se pudo actualizar; se muestra el último pronóstico. Reintentando…' : 'No se pudo leer el pronóstico. Reintentando…');
        retry = setTimeout(load, 20000);
        return;
      }
      fetchedAt = new Date();
      setStatus('');
      render();
      await t;
      render();
      toCache();
    } catch (e) {
      setStatus('No se pudo leer el pronóstico. Reintentando…');
      retry = setTimeout(load, 20000);
    }
  }

  // ---------- Íconos ----------
  // Códigos WMO → clase de cielo, ordenadas por "peso" para elegir la que representa un rato.
  const KINDS = {
    clear: { rank: 0, label: 'Despejado', night: 'Despejado' },
    few: { rank: 1, label: 'Algo nublado', night: 'Algo nublado' },
    cloudy: { rank: 2, label: 'Nublado', night: 'Nublado' },
    fog: { rank: 3, label: 'Niebla', night: 'Niebla' },
    drizzle: { rank: 4, label: 'Llovizna', night: 'Llovizna' },
    rain: { rank: 5, label: 'Lluvia', night: 'Lluvia' },
    showers: { rank: 5, label: 'Chaparrones', night: 'Chaparrones' },
    heavy: { rank: 6, label: 'Lluvia fuerte', night: 'Lluvia fuerte' },
    snow: { rank: 6, label: 'Nieve', night: 'Nieve' },
    storm: { rank: 7, label: 'Tormenta', night: 'Tormenta' },
    hail: { rank: 8, label: 'Tormenta con granizo', night: 'Tormenta con granizo' },
  };
  function kindOf(c) {
    if (c == null) return 'cloudy';
    if (c === 0) return 'clear';
    if (c <= 2) return 'few';
    if (c === 3) return 'cloudy';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 51 && c <= 57) return 'drizzle';
    if (c === 65 || c === 67 || c === 82) return 'heavy';
    if (c >= 61 && c <= 67) return 'rain';
    if (c >= 71 && c <= 77) return 'snow';
    if (c >= 80 && c <= 82) return 'showers';
    if (c === 85 || c === 86) return 'snow';
    if (c === 96 || c === 99) return 'hail';
    if (c >= 95) return 'storm';
    return 'cloudy';
  }
  // Para un rato de varias horas: si llueve 2 h o más (o hay tormenta), manda lo más fuerte;
  // si no, el cielo más repetido.
  function kindOfSpan(codes) {
    const ks = codes.map(kindOf);
    const wet = ks.filter(k => KINDS[k].rank >= 4);
    if (ks.some(k => k === 'storm' || k === 'hail') || wet.length >= 2) {
      return wet.reduce((m, k) => KINDS[k].rank > KINDS[m].rank ? k : m, wet[0]);
    }
    const count = {};
    ks.filter(k => KINDS[k].rank < 4).forEach(k => { count[k] = (count[k] || 0) + 1; });
    const best = Object.keys(count).sort((a, b) => count[b] - count[a] || KINDS[b].rank - KINDS[a].rank)[0];
    return best || 'cloudy';
  }

  const SUN = '#ffc94a', MOON = '#e8eef7', CLOUD = '#dfe8ee', CLOUD_DARK = '#a9b8c3', DROP = '#7cc4ec', BOLT = '#ffd24a';
  const CLOUD_PATH = 'M28 74h46a16 16 0 0 0 1-32 22 22 0 0 0-42-6 18 18 0 0 0-5 38z';
  const sunSvg = (cx, cy, r, ray) => '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + SUN + '"/>' +
    [0, 45, 90, 135, 180, 225, 270, 315].map(a => '<line x1="' + cx + '" y1="' + (cy - r - ray - 6) + '" x2="' + cx + '" y2="' + (cy - r - 6) +
      '" stroke="' + SUN + '" stroke-width="6" stroke-linecap="round" transform="rotate(' + a + ' ' + cx + ' ' + cy + ')"/>').join('');
  const moonSvg = (s, dx, dy) => '<path d="M62 18a32 32 0 1 0 22 52A26 26 0 0 1 62 18z" fill="' + MOON + '" transform="translate(' + dx + ',' + dy + ') scale(' + s + ')"/>';
  const cloud = (fill, dy) => '<path d="' + CLOUD_PATH + '" fill="' + fill + '" transform="translate(0,' + (dy || 0) + ')"/>';
  const drops = (n, color) => [[34, 72], [50, 76], [66, 72]].slice(0, n).map(([x, y]) =>
    '<line x1="' + x + '" y1="' + y + '" x2="' + (x - 5) + '" y2="' + (y + 16) + '" stroke="' + color + '" stroke-width="6" stroke-linecap="round"/>').join('');
  function iconSvg(kind, night) {
    let s;
    switch (kind) {
      case 'clear': s = night ? moonSvg(1, 0, 0) : sunSvg(50, 50, 20, 10); break;
      case 'few': s = (night ? moonSvg(0.62, 40, 2) : sunSvg(64, 34, 15, 7)) + '<path d="' + CLOUD_PATH + '" fill="' + CLOUD + '" transform="translate(-8,12) scale(.9)"/>'; break;
      case 'cloudy': s = '<path d="' + CLOUD_PATH + '" fill="' + CLOUD_DARK + '" transform="translate(14,-14) scale(.8)"/>' + cloud(CLOUD, 4); break;
      case 'fog': s = cloud(CLOUD_DARK, -12) + '<g stroke="' + CLOUD + '" stroke-width="6" stroke-linecap="round"><line x1="20" y1="74" x2="80" y2="74"/><line x1="28" y1="86" x2="72" y2="86"/></g>'; break;
      case 'drizzle': s = cloud(CLOUD, -12) + [[36, 74], [52, 78], [68, 74]].map(([x, y]) => '<circle cx="' + x + '" cy="' + (y + 6) + '" r="4" fill="' + DROP + '"/>').join(''); break;
      case 'showers': s = (night ? moonSvg(0.55, 44, -4) : sunSvg(68, 28, 12, 6)) + '<path d="' + CLOUD_PATH + '" fill="' + CLOUD + '" transform="translate(-6,-4) scale(.9)"/>' + drops(2, DROP); break;
      case 'rain': s = cloud('#c9d6df', -12) + drops(3, DROP); break;
      case 'heavy': s = cloud('#9fb0bd', -12) + drops(3, '#4fa8e0') + '<line x1="42" y1="70" x2="37" y2="86" stroke="#4fa8e0" stroke-width="6" stroke-linecap="round" transform="translate(16,10)"/>'; break;
      case 'snow': s = cloud(CLOUD, -12) + [[34, 80], [50, 86], [66, 80]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="5" fill="#fff"/>').join(''); break;
      case 'storm': case 'hail':
        s = cloud('#8d9daa', -14) + '<path d="M54 58l-14 20h10l-6 18 18-24H52l6-14z" fill="' + BOLT + '"/>' +
          (kind === 'hail' ? '<circle cx="30" cy="84" r="5" fill="#fff"/><circle cx="72" cy="82" r="5" fill="#fff"/>' : drops(1, DROP));
        break;
      default: s = cloud(CLOUD, 0);
    }
    return '<svg viewBox="0 0 100 100" aria-hidden="true">' + s + '</svg>';
  }

  // ---------- Cálculos ----------
  // Hora local de la estación, como en las fechas de Open-Meteo: "2026-12-09T14".
  const nowKey = () => new Date(Date.now() + fc.offset * 1000).toISOString().slice(0, 13);
  function startIndex() {
    const k = nowKey();
    const i = fc.t.findIndex(t => t.slice(0, 13) >= k);
    return i < 0 ? 0 : i;
  }
  // Resumen de un rato [a, b) de horas.
  function span(a, b, from) {
    const idx = [];
    for (let i = Math.max(a, from); i < b && i < fc.t.length; i++) idx.push(i);
    if (idx.length < 3) return null;
    const vals = (arr) => idx.map(i => arr[i]).filter(isNum);
    const temps = vals(fc.temp);
    return {
      kind: kindOfSpan(idx.map(i => fc.code[i])),
      tmax: Math.max(...temps), tmin: Math.min(...temps),
      prob: Math.max(0, ...vals(fc.prob)),
      rain: vals(fc.rain).reduce((s, v) => s + v, 0),
      gust: Math.max(0, ...vals(fc.gust)),
      hours: idx,
    };
  }
  function days() {
    const i0 = startIndex();
    const first = fc.t[i0].slice(0, 10);
    const out = [];
    for (let n = 0; n < DAYS; n++) {
      const date = addDays(first, n);
      const at = (h) => fc.t.indexOf(date + 'T' + String(h).padStart(2, '0') + ':00');
      const a = at(DAY_FROM), m = at(NIGHT_FROM);
      if (a < 0 || m < 0) break;
      out.push({ date, n, day: span(a, m, i0), night: span(m, m + 12, i0) });
    }
    return out;
  }

  // ---------- Render ----------
  function render() {
    if (!fc) return;
    const i0 = startIndex();
    const today = fc.t[i0].slice(0, 10);
    $('c-place').textContent = 'Pronóstico extendido';
    $('c-date').textContent = place.name;
    $('c-age').textContent = fetchedAt ? 'actualizado ' + fetchedAt.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) + ' h' : '—';
    renderHero(i0);
    renderHours(i0);
    renderDays(days(), today);
  }

  function renderHero(i0) {
    const night = !fc.day[i0];
    const k = kindOfSpan(fc.code.slice(i0, i0 + 3));
    $('h-icon').innerHTML = iconSvg(k, night);
    $('h-temp').innerHTML = deg(fc.temp[i0]).replace('°', '<span class="deg">°</span>');
    $('h-desc').textContent = 'Ahora · ' + KINDS[k][night ? 'night' : 'label'];
    // Hoy: máxima y mínima de las 24 h que siguen; lluvia de las próximas 48 h.
    const next24 = fc.temp.slice(i0, i0 + 24).filter(isNum);
    $('h-l1').innerHTML = 'Próximas 24 h <b>' + deg(Math.max(...next24)) + '</b> / <b>' + deg(Math.min(...next24)) + '</b>';
    const rain48 = fc.rain.slice(i0, i0 + 48).filter(isNum).reduce((s, v) => s + v, 0);
    const prob48 = Math.max(0, ...fc.prob.slice(i0, i0 + 48).filter(isNum));
    $('h-l2').innerHTML = rain48 >= 0.5
      ? 'Lluvia en 48 h <b>' + mm(rain48) + ' mm</b> · ' + prob48 + '%'
      : 'Sin lluvia a la vista en 48 h' + (prob48 >= 20 ? ' · ' + prob48 + '%' : '');
    const lit = { clear: 'sol', few: 'parcial', cloudy: 'nublado', fog: 'nublado' }[k] || 'lluvia';
    ['sol', 'parcial', 'nublado', 'lluvia', 'noche'].forEach(s => card.classList.toggle('wx-' + s, s === (night ? 'noche' : lit)));
  }

  // Gráfico de 48 h, una columna por hora (se desplaza de costado): ícono, temperatura,
  // franjas de noche, barras de lluvia con mm y probabilidad.
  function renderHours(i0) {
    const N = 48, PX = 72;
    const idx = []; for (let i = i0; i < i0 + N && i < fc.t.length; i++) idx.push(i);
    const W = idx.length * PX;
    const temps = idx.map(i => fc.temp[i]);
    const lo = Math.floor(Math.min(...temps)) - 1, hi = Math.ceil(Math.max(...temps)) + 1;
    const DAY_Y = 30, ICON_Y = 46, ICON = 60, T_TOP = 160, T_BOT = 300, R_TOP = 330, R_BOT = 410, PROB_Y = 446, LBL = 488, H = 500;
    const x = (n) => n * PX + PX / 2;
    const y = (t) => T_BOT - (t - lo) / Math.max(1, hi - lo) * (T_BOT - T_TOP);
    let s = '';
    // Noches sombreadas.
    let run = null;
    idx.forEach((i, n) => {
      if (!fc.day[i] && run == null) run = n;
      if ((fc.day[i] || n === idx.length - 1) && run != null) {
        const end = fc.day[i] ? n : n + 1;
        s += '<rect x="' + (run * PX) + '" y="' + (ICON_Y - 6) + '" width="' + ((end - run) * PX) + '" height="' + (PROB_Y + 14 - ICON_Y) + '" rx="18" class="f-night"/>';
        run = null;
      }
    });
    // Nombre del día arriba: el primero al principio y cada medianoche con una línea.
    s += '<text x="4" y="' + DAY_Y + '" class="f-dayname">Ahora</text>';
    idx.forEach((i, n) => {
      if (n > 0 && fc.t[i].slice(11, 13) === '00') {
        s += '<line x1="' + (n * PX) + '" x2="' + (n * PX) + '" y1="4" y2="' + (PROB_Y + 14) + '" class="f-midnight"/>' +
          '<text x="' + (n * PX + 10) + '" y="' + DAY_Y + '" class="f-dayname">' + esc(cap(wd(fc.t[i].slice(0, 10), true))) + ' ' + dayNum(fc.t[i]) + '</text>';
      }
    });
    // Lluvia: probabilidad como fondo tenue y mm como barra.
    const rMax = Math.max(3, ...idx.map(i => fc.rain[i] || 0));
    idx.forEach((i, n) => {
      const p = fc.prob[i] || 0, r = fc.rain[i] || 0, hb = R_BOT - R_TOP;
      if (p > 0) s += '<rect x="' + (n * PX + 4) + '" y="' + (R_BOT - p / 100 * hb).toFixed(1) + '" width="' + (PX - 8) + '" height="' + (p / 100 * hb).toFixed(1) + '" rx="6" class="f-prob"/>';
      if (r >= 0.1) {
        const h = Math.max(5, r / rMax * hb);
        s += '<rect x="' + (n * PX + 14) + '" y="' + (R_BOT - h).toFixed(1) + '" width="' + (PX - 28) + '" height="' + h.toFixed(1) + '" rx="5" class="f-rain"/>';
      }
      if (r >= 0.3) s += '<text x="' + x(n) + '" y="' + (R_TOP - 8) + '" class="f-mm">' + mm(r) + '</text>';
      s += '<text x="' + x(n) + '" y="' + PROB_Y + '" class="f-pp' + (p >= 40 ? ' wet' : '') + '">' + (p >= 5 ? p + '%' : '') + '</text>';
    });
    // Temperatura.
    const pts = idx.map((i, n) => [x(n), y(fc.temp[i])]);
    const line = pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
    s += '<path d="M' + line + ' L' + pts[pts.length - 1][0] + ' ' + T_BOT + ' L' + pts[0][0] + ' ' + T_BOT + ' Z" class="f-area"/>';
    s += '<path d="M' + line + '" class="f-line"/>';
    idx.forEach((i, n) => {
      s += '<g transform="translate(' + (x(n) - ICON / 2) + ',' + ICON_Y + ')"><svg width="' + ICON + '" height="' + ICON + '" viewBox="0 0 100 100">' +
        iconSvg(kindOf(fc.code[i]), !fc.day[i]).replace(/^<svg[^>]*>|<\/svg>$/g, '') + '</svg></g>';
      s += '<circle cx="' + x(n) + '" cy="' + y(fc.temp[i]).toFixed(1) + '" r="6" class="f-dot"/>' +
        '<text x="' + x(n) + '" y="' + (y(fc.temp[i]) - 18).toFixed(1) + '" class="f-tlabel">' + deg(fc.temp[i]) + '</text>';
      s += '<text x="' + x(n) + '" y="' + LBL + '" class="f-hlabel' + (n === 0 ? ' now' : '') + '">' + +fc.t[i].slice(11, 13) + '<tspan class="f-h">h</tspan></text>';
    });
    const box = $('hours');
    const keep = box.scrollLeft;
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" style="width:' + W + 'px;height:' + H + 'px;max-width:none" role="img" aria-label="Temperatura y lluvia de las próximas 48 horas">' + s + '</svg>';
    box.scrollLeft = keep;
  }

  function cell(p, night) {
    if (!p) return '<div class="f-cell f-empty">—</div>';
    const t = night ? p.tmin : p.tmax;
    const wet = p.rain >= 0.5 || p.prob >= 30;
    return '<div class="f-cell">' + iconSvg(p.kind, night) +
      '<span class="f-t">' + deg(t) + '</span>' +
      '<span class="f-r' + (wet ? ' wet' : '') + '">' + (p.rain >= 0.5 ? mm(p.rain) + ' mm' : p.prob >= 10 ? p.prob + '%' : '') + '</span></div>';
  }
  const DROP_SVG = '<svg class="f-drop" viewBox="0 0 24 24" aria-label="chance de lluvia"><path d="M12 3c3 4.2 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.8 6-11z" fill="currentColor"/></svg>';
  let shownDays = [];
  function renderDays(ds, today) {
    shownDays = ds;
    let html = ds.map((d, i) => {
      const label = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : cap(wd(d.date)) + ' ' + dayNum(d.date);
      return '<button type="button" class="f-row' + (d.n >= 10 ? ' far' : '') + '" data-i="' + i + '">' +
        '<span class="f-day">' + label + '</span>' + cell(d.day, false) + cell(d.night, true) + '</button>';
    }).join('');
    // Del día 17 al 30: tendencia del EC46, en el mismo listado.
    const last = ds.length ? ds[ds.length - 1].date : today;
    const rows = (trend || []).filter(r => r.date > last).slice(0, UNTIL - DAYS).map(r => Object.assign({}, r));
    $('foot-src').textContent = 'Fuente: Open-Meteo' + (rows.length ? ' · desde el día ' + (DAYS + 1) + ', tendencia ECMWF EC46 (' + rows[0].n + ' corridas)' : '');
    if (rows.length) {
      // El EC46 tiene celdas de 36 km y no está corregido para la zona: suele dar unos grados menos.
      // Se le corrige la diferencia promedio con el pronóstico común en los días que se superponen.
      const fix = bias();
      rows.forEach(r => { r.tmax = isNum(r.tmax) ? r.tmax + fix.max : null; r.tmin = isNum(r.tmin) ? r.tmin + fix.min : null; });
      html += '<button type="button" class="f-sep" id="trend-title">Tendencia hasta el día ' + UNTIL + ' · orientativa<span class="no-captura"> ⓘ</span></button>';
      html += rows.map(r => {
        const c = r.chance || 0;
        return '<div class="f-row trend"><span class="f-day">' + cap(wd(r.date)) + ' ' + dayNum(r.date) + '</span>' +
          '<div class="f-cell"><span class="f-tic"></span><span class="f-t">' + deg(r.tmax) + '</span>' +
          '<span class="f-r' + (c >= 50 ? ' wet' : '') + '">' + DROP_SVG + c + '%</span></div>' +
          '<div class="f-cell"><span class="f-tic"></span><span class="f-t">' + deg(r.tmin) + '</span></div></div>';
      }).join('');
    }
    $('days').innerHTML = html;
  }

  function bias() {
    const byDay = {};
    fc.t.forEach((t, i) => { if (!isNum(fc.temp[i])) return; (byDay[t.slice(0, 10)] = byDay[t.slice(0, 10)] || []).push(fc.temp[i]); });
    const dMax = [], dMin = [];
    (trend || []).forEach(r => {
      const v = byDay[r.date];
      if (!v || v.length < 24 || !isNum(r.tmax) || !isNum(r.tmin)) return;
      dMax.push(Math.max(...v) - r.tmax); dMin.push(Math.min(...v) - r.tmin);
    });
    const avg = (a) => a.length >= 5 ? Math.max(-8, Math.min(8, a.reduce((x, y) => x + y, 0) / a.length)) : 0;
    return { max: avg(dMax), min: avg(dMin), n: dMax.length };
  }

  // ---------- Detalle de un día y explicación de la tendencia ----------
  const dlg = $('dlg');
  $('days').addEventListener('click', (e) => {
    if (e.target.closest('.f-sep')) { explain(); return; }
    const b = e.target.closest('.f-row[data-i]');
    if (b) showDay(shownDays[+b.dataset.i]);
  });
  function showDay(d) {
    if (!d) return;
    const i0 = startIndex();
    // De 6 h de ese día a 6 h del siguiente (el día y su noche).
    const from = Math.max(i0, fc.t.indexOf(d.date + 'T' + String(DAY_FROM).padStart(2, '0') + ':00'));
    const rows = [];
    for (let i = from; i < fc.t.length && i < fc.t.indexOf(d.date + 'T' + String(DAY_FROM).padStart(2, '0') + ':00') + 25; i++) {
      if (i !== from && (+fc.t[i].slice(11, 13)) % 2) continue; // cada 2 horas
      const k = kindOf(fc.code[i]);
      rows.push('<tr><td>' + +fc.t[i].slice(11, 13) + ' h</td><td class="f-ic">' + iconSvg(k, !fc.day[i]) + '</td><td>' + deg(fc.temp[i]) + '</td>' +
        '<td>' + (fc.prob[i] != null ? fc.prob[i] + '%' : '') + (fc.rain[i] >= 0.1 ? ' · ' + mm(fc.rain[i]) + ' mm' : '') + '</td>' +
        '<td>' + Math.round(fc.wind[i]) + (fc.gust[i] >= fc.wind[i] + 10 ? '–' + Math.round(fc.gust[i]) : '') + ' km/h</td></tr>');
    }
    const p = (x, n) => x ? '<p><b>' + n + ':</b> ' + KINDS[x.kind].label.toLowerCase() + ', ' + (n === 'Noche' ? 'mínima ' + deg(x.tmin) : 'máxima ' + deg(x.tmax)) +
      (x.rain >= 0.5 ? ', ' + mm(x.rain) + ' mm' : '') + (x.prob ? ' (probabilidad de lluvia ' + x.prob + '%)' : '') +
      (x.gust >= 40 ? ', ráfagas de hasta ' + Math.round(x.gust) + ' km/h' : '') + '.</p>' : '';
    $('dlg-body').innerHTML = '<h2>' + cap(wd(d.date, true)) + ' ' + dayNum(d.date) + '</h2>' + p(d.day, 'Día') + p(d.night, 'Noche') +
      (rows.length ? '<table class="f-table"><thead><tr><th>Hora</th><th></th><th>Temp.</th><th>Lluvia</th><th>Viento</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>' : '') +
      (d.n >= 7 ? '<p class="f-note">Desde una semana en adelante el pronóstico es menos preciso: miralo como tendencia.</p>' : '');
    dlg.showModal();
  }
  function explain() {
    $('dlg-body').innerHTML = '<h2>Cómo se arma este pronóstico</h2>' +
      '<p><b>Próximas 48 horas y hasta el día 16:</b> Open-Meteo elige los mejores modelos para la zona (ECMWF, GFS, ICON y otros) y da el dato hora por hora. ' +
      'El día va de 6 a 18 h y la noche de 18 a 6 h. Los primeros 5 a 7 días son bastante confiables; del 8 al 16 conviene tomarlos como orientación (por eso se ven más tenues).</p>' +
      '<p><b>Del día 17 al 30:</b> no hay pronóstico día a día que sea confiable tan lejos. Se muestra la <b>tendencia</b> del ECMWF de 46 días, que corre 51 versiones del modelo con pequeñas diferencias: ' +
      'la temperatura es el promedio de todas (corregido por lo que difiere del pronóstico común en los días que se superponen, porque este modelo suele dar unos grados menos acá) y el porcentaje es cuántas de ellas dan al menos 2 mm de lluvia ese día. Sirve para ver si viene una semana más cálida, más fresca o más lluviosa que lo normal, no para saber si llueve un día puntual.</p>' +
      '<p>Se actualiza cada 30 minutos (el ECMWF de 46 días se renueva una vez por día). Datos sin corregir para la zona: pueden diferir unos grados de lo que mide la estación.</p>';
    dlg.showModal();
  }
  $('foot-src').addEventListener('click', explain);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  // En la compu: arrastrar con el mouse o usar la rueda también corre las 48 h (en el celular
  // se desliza con el dedo). comun.js no cambia de tarjeta al arrastrar sobre .chart.
  (() => {
    const box = $('hours');
    let drag = null;
    box.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, left: box.scrollLeft };
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const k = card.getBoundingClientRect().width / 1080; // la tarjeta está escalada
      box.scrollLeft = drag.left - (e.clientX - drag.x) / k;
    });
    const end = () => { drag = null; };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      box.scrollLeft += e.deltaY;
    }, { passive: false });
  })();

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
      const file = new File([blob], 'pronostico-' + new Date().toISOString().slice(0, 10) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Pronóstico extendido' });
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

  if (fromCache()) render();
  load();
  setInterval(load, 30 * 60 * 1000);
  setInterval(() => { if (fc) render(); }, 10 * 60 * 1000); // "Ahora" avanza aunque no se vuelva a pedir
  // Si se eligió otra estación en Configuración, se vuelve a pedir para esa zona.
  const recheck = () => { if (place && (elegida() || '') !== place.key) load(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
  window.addEventListener('storage', (e) => { if (e.key === 'climaEstacion') recheck(); });
  setInterval(recheck, 3000);
})();
