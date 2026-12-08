// Tarjeta "Sol, luna y aire": salida y puesta del sol, fase lunar, índice UV y calidad del aire.
// - Sol y luna: cálculo astronómico propio (fórmulas de SunCalc, de V. Agafonkin), sin internet.
// - UV: el de la estación de Tejas si es reciente; si no, y para la curva del día, el de Open-Meteo.
// - Aire: Open-Meteo Air Quality (CAMS), gratis y sin clave. El polen de Open-Meteo existe
//   solo para Europa, así que no se muestra.
(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const OFF = '-03:00'; // Córdoba no tiene horario de verano
  const HOME = { lat: -31.438, lon: -64.312 }; // estación de Tejas del Sur 3
  const STATION_FRESH_MIN = 30;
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
  const fmt = (v, d = 0) => !isNum(v) ? '—'
    : Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const hhmm = (d) => d ? d.toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '—';
  const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const longDate = (d) => cap(d.toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''));
  const shortDate = (d) => d.toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(',', '');
  const hourOf = (d) => String(+hhmm(d).slice(0, 2));
  const dur = (min) => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h + ' h ' + (m < 10 ? '0' : '') + m + ' min'; };
  // Mediodía local del día de `d` (para los cálculos por día).
  const noonOf = (d) => new Date(dayKey(d) + 'T12:00:00' + OFF);
  const midnightOf = (d) => new Date(dayKey(d) + 'T00:00:00' + OFF);
  const DAY = 86400000;

  // ---------- Astronomía (SunCalc) ----------
  const PI = Math.PI, rad = PI / 180, sin = Math.sin, cos = Math.cos, tan = Math.tan, asin = Math.asin, atan = Math.atan2, acos = Math.acos;
  const J1970 = 2440588, J2000 = 2451545, E = rad * 23.4397;
  const toJulian = (date) => date.valueOf() / DAY - 0.5 + J1970;
  const fromJulian = (j) => new Date((j + 0.5 - J1970) * DAY);
  const toDays = (date) => toJulian(date) - J2000;
  const rightAscension = (l, b) => atan(sin(l) * cos(E) - tan(b) * sin(E), cos(l));
  const declination = (l, b) => asin(sin(b) * cos(E) + cos(b) * sin(E) * sin(l));
  const altitude = (H, phi, dec) => asin(sin(phi) * sin(dec) + cos(phi) * cos(dec) * cos(H));
  const siderealTime = (d, lw) => rad * (280.16 + 360.9856235 * d) - lw;
  const astroRefraction = (h) => { if (h < 0) h = 0; return 0.0002967 / tan(h + 0.00312536 / (h + 0.08901179)); };
  const solarMeanAnomaly = (d) => rad * (357.5291 + 0.98560028 * d);
  const eclipticLongitude = (M) => M + rad * (1.9148 * sin(M) + 0.02 * sin(2 * M) + 0.0003 * sin(3 * M)) + rad * 102.9372 + PI;
  const sunCoords = (d) => { const L = eclipticLongitude(solarMeanAnomaly(d)); return { dec: declination(L, 0), ra: rightAscension(L, 0) }; };

  const J0 = 0.0009;
  function sunTimes(date, lat, lng) {
    const lw = rad * -lng, phi = rad * lat, d = toDays(date);
    const n = Math.round(d - J0 - lw / (2 * PI));
    const ds = J0 + lw / (2 * PI) + n;
    const M = solarMeanAnomaly(ds), L = eclipticLongitude(M), dec = declination(L, 0);
    const Jnoon = J2000 + ds + 0.0053 * sin(M) - 0.0069 * sin(2 * L);
    const w = acos((sin(-0.833 * rad) - sin(phi) * sin(dec)) / (cos(phi) * cos(dec)));
    const a = J0 + (w + lw) / (2 * PI) + n;
    const Jset = J2000 + a + 0.0053 * sin(M) - 0.0069 * sin(2 * L);
    return { rise: fromJulian(Jnoon - (Jset - Jnoon)), set: fromJulian(Jset), noon: fromJulian(Jnoon) };
  }

  function moonCoords(d) {
    const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d);
    const l = L + rad * 6.289 * sin(M), b = rad * 5.128 * sin(F);
    return { ra: rightAscension(l, b), dec: declination(l, b), dist: 385001 - 20905 * cos(M) };
  }
  function moonAltitude(date, lat, lng) {
    const lw = rad * -lng, phi = rad * lat, d = toDays(date), c = moonCoords(d);
    const h = altitude(siderealTime(d, lw) - c.ra, phi, c.dec);
    return h + astroRefraction(h);
  }
  // phase: 0 nueva, 0,25 cuarto creciente, 0,5 llena, 0,75 cuarto menguante.
  function moonIllumination(date) {
    const d = toDays(date), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
    const phi = acos(sin(s.dec) * sin(m.dec) + cos(s.dec) * cos(m.dec) * cos(s.ra - m.ra));
    const inc = atan(sdist * sin(phi), m.dist - sdist * cos(phi));
    const angle = atan(cos(s.dec) * sin(s.ra - m.ra), sin(s.dec) * cos(m.dec) - cos(s.dec) * sin(m.dec) * cos(s.ra - m.ra));
    return { fraction: (1 + cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / PI };
  }
  // Salida y puesta de la luna en el día local que empieza en `t` (medianoche).
  function moonTimes(t, lat, lng) {
    const hc = 0.133 * rad, at = (h) => moonAltitude(new Date(t.valueOf() + h * 3600000), lat, lng) - hc;
    let h0 = at(0), rise, set;
    for (let i = 1; i <= 24; i += 2) {
      const h1 = at(i), h2 = at(i + 1);
      const a = (h0 + h2) / 2 - h1, b = (h2 - h0) / 2, xe = -b / (2 * a), ye = (a * xe + b) * xe + h1, d = b * b - 4 * a * h1;
      let roots = 0, x1 = 0, x2 = 0;
      if (d >= 0) {
        const dx = Math.sqrt(d) / (Math.abs(a) * 2);
        x1 = xe - dx; x2 = xe + dx;
        if (Math.abs(x1) <= 1) roots++;
        if (Math.abs(x2) <= 1) roots++;
        if (x1 < -1) x1 = x2;
      }
      if (roots === 1) { if (h0 < 0) rise = i + x1; else set = i + x1; }
      else if (roots === 2) { rise = i + (ye < 0 ? x2 : x1); set = i + (ye < 0 ? x1 : x2); }
      if (rise && set) break;
      h0 = h2;
    }
    const toDate = (h) => h == null ? null : new Date(t.valueOf() + h * 3600000);
    return { rise: toDate(rise), set: toDate(set) };
  }

  const PHASES = [
    [0.0339, 'Luna nueva'], [0.2161, 'Luna creciente'], [0.2839, 'Cuarto creciente'], [0.4661, 'Gibosa creciente'],
    [0.5339, 'Luna llena'], [0.7161, 'Gibosa menguante'], [0.7839, 'Cuarto menguante'], [0.9661, 'Luna menguante'], [1.01, 'Luna nueva'],
  ];
  const phaseName = (p) => PHASES.find(x => p < x[0])[1];

  // Próxima luna llena y nueva: se recorre hora a hora (con 30 días alcanza).
  function nextPhases(from) {
    const out = {};
    let prev = moonIllumination(from).phase;
    for (let h = 1; h <= 31 * 24 && !(out.full && out.new); h++) {
      const t = new Date(from.valueOf() + h * 3600000), p = moonIllumination(t).phase;
      if (!out.full && prev < 0.5 && p >= 0.5) out.full = t;
      if (!out.new && p < prev - 0.5) out.new = t;
      prev = p;
    }
    return out;
  }

  // Dibujo de la luna como se ve desde el hemisferio sur: creciendo se ilumina por la izquierda.
  function moonSvg(phase, fraction, size) {
    const r = size / 2 - 4, c = size / 2;
    const waxing = phase < 0.5;
    const litLeft = waxing; // hemisferio sur
    const rx = Math.abs(1 - 2 * fraction) * r;
    const gibbous = fraction > 0.5;
    // Borde iluminado (media circunferencia) y terminador (media elipse).
    const s1 = litLeft ? 0 : 1;
    const s2 = litLeft ? (gibbous ? 0 : 1) : (gibbous ? 1 : 0);
    const lit = 'M' + c + ' ' + (c - r) + ' A' + r + ' ' + r + ' 0 0 ' + s1 + ' ' + c + ' ' + (c + r) +
      ' A' + rx.toFixed(1) + ' ' + r + ' 0 0 ' + s2 + ' ' + c + ' ' + (c - r) + ' Z';
    return '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '" aria-hidden="true">' +
      '<defs><radialGradient id="mlit" cx="40%" cy="38%" r="70%"><stop offset="0" stop-color="#fffbe9"/><stop offset=".7" stop-color="#ece4c8"/><stop offset="1" stop-color="#cfc6a6"/></radialGradient>' +
      '<radialGradient id="mglow"><stop offset=".6" stop-color="rgba(255,244,200,.18)"/><stop offset="1" stop-color="rgba(255,244,200,0)"/></radialGradient></defs>' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + (c) + '" fill="url(#mglow)" opacity="' + (0.3 + fraction * 0.7).toFixed(2) + '"/>' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="#1c2238" stroke="rgba(255,255,255,.12)" stroke-width="2"/>' +
      (fraction > 0.005 ? '<path d="' + lit + '" fill="url(#mlit)"/>' : '') +
      '<clipPath id="mclip"><path d="' + lit + '"/></clipPath>' +
      '<g fill="rgba(120,110,80,.16)" clip-path="url(#mclip)"><circle cx="' + (c - r * 0.3) + '" cy="' + (c - r * 0.25) + '" r="' + r * 0.16 + '"/>' +
      '<circle cx="' + (c + r * 0.28) + '" cy="' + (c + r * 0.2) + '" r="' + r * 0.22 + '"/><circle cx="' + (c - r * 0.12) + '" cy="' + (c + r * 0.45) + '" r="' + r * 0.1 + '"/></g>' +
      '</svg>';
  }

  // ---------- Escalas ----------
  const UV_LEVELS = [
    { max: 3, name: 'Bajo', color: '#5fd08a' }, { max: 6, name: 'Moderado', color: '#f2d24b' },
    { max: 8, name: 'Alto', color: '#ffa34d' }, { max: 11, name: 'Muy alto', color: '#ff6b5b' },
    { max: 99, name: 'Extremo', color: '#c58cff' },
  ];
  const uvLevel = (uv) => UV_LEVELS.find(l => uv < l.max) || UV_LEVELS[4];
  // Índice de calidad del aire de EE. UU. (el más conocido).
  const AQI = [
    { max: 51, name: 'Buena', color: '#5fd08a' }, { max: 101, name: 'Moderada', color: '#f2d24b' },
    { max: 151, name: 'Mala p/ sensibles', color: '#ffa34d' }, { max: 201, name: 'Mala', color: '#ff6b5b' },
    { max: 301, name: 'Muy mala', color: '#c58cff' }, { max: 1e9, name: 'Peligrosa', color: '#b0476a' },
  ];
  const aqiLevel = (v) => AQI.find(l => v < l.max);

  // ---------- Datos ----------
  let air = null;     // respuesta de Open-Meteo
  let station = null; // { uvi, observed_at } de station_latest

  async function loadAir() {
    const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + HOME.lat + '&longitude=' + HOME.lon +
      '&current=us_aqi,pm2_5,pm10,ozone,uv_index&hourly=uv_index,us_aqi&forecast_days=2&timezone=' + encodeURIComponent(TZ);
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      air = await r.json();
      setStatus('');
    } catch (e) {
      if (!air) setStatus('No se pudo cargar la calidad del aire.');
    }
  }
  async function loadStation() {
    if (typeof SUPABASE_URL === 'undefined') return;
    try {
      const r = await fetch(SUPABASE_URL + '/rest/v1/station_latest?id=eq.1&select=uvi,observed_at', {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
      });
      const rows = r.ok ? await r.json() : [];
      if (rows && rows[0]) station = rows[0];
    } catch (e) { /* sin estación: se usa Open-Meteo */ }
  }

  // Serie horaria de UV como [{t: Date, v}] (hora local → Date).
  function uvSeries() {
    if (!air || !air.hourly) return [];
    return air.hourly.time.map((s, i) => ({ t: new Date(s + ':00' + OFF), v: air.hourly.uv_index[i] }))
      .filter(p => isNum(p.v));
  }

  // ---------- Dibujo ----------
  function render() {
    const now = new Date();
    $('c-date').textContent = longDate(now);
    const sun = sunTimes(noonOf(now), HOME.lat, HOME.lon);
    const sunY = sunTimes(new Date(noonOf(now) - DAY), HOME.lat, HOME.lon);
    const sunT = sunTimes(new Date(noonOf(now).valueOf() + DAY), HOME.lat, HOME.lon);
    const isDay = now >= sun.rise && now < sun.set;
    renderUv(now, sun, sunT, isDay);
    renderSun(now, sun, sunY, sunT, isDay);
    renderMoon(now);
    renderAir();
  }

  function renderUv(now, sun, sunT, isDay) {
    const series = uvSeries();
    const today = dayKey(now);
    const tomorrow = dayKey(new Date(now.valueOf() + DAY));
    // UV de ahora: estación si es reciente; si no, la hora de Open-Meteo.
    let uvNow = null, src = '';
    if (station && isNum(station.uvi) && now - new Date(station.observed_at) < STATION_FRESH_MIN * 60000) {
      uvNow = Number(station.uvi); src = 'estación';
    } else if (air && air.current && isNum(air.current.uv_index)) {
      uvNow = Number(air.current.uv_index); src = 'pronóstico';
    }
    if (!isDay) uvNow = 0;
    const showDay = (isDay || now < sun.rise) ? today : tomorrow;
    const day = series.filter(p => dayKey(p.t) === showDay);
    const max = day.reduce((a, p) => p.v > a.v ? p : a, { v: -1 });
    // Horas para protegerse: UV 3 o más.
    const prot = day.filter(p => p.v >= 3);

    const lvl = uvLevel(uvNow == null ? 0 : uvNow);
    $('uv-label').textContent = isDay ? 'Índice UV ahora' : 'Índice UV · de noche';
    $('uv-val').textContent = uvNow == null ? '—' : fmt(uvNow, uvNow < 10 ? 1 : 0);
    $('uv-val').style.color = isDay ? lvl.color : 'var(--ink)';
    $('uv-name').textContent = isDay ? lvl.name : 'Sin sol';
    $('uv-name').style.color = isDay ? lvl.color : 'var(--ink-soft)';
    const cuando = showDay === today ? 'hoy' : 'mañana';
    $('uv-l1').innerHTML = max.v >= 0
      ? 'Máximo ' + cuando + ' <b style="color:' + uvLevel(max.v).color + '">' + fmt(max.v, 0) + '</b> a las <b>' + hourOf(max.t) + ' h</b>'
      : '&nbsp;';
    $('uv-l2').innerHTML = prot.length
      ? 'Protegete de <b>' + hourOf(prot[0].t) + ' a ' + hourOf(new Date(prot[prot.length - 1].t.valueOf() + 3600000)) + ' h</b>'
      : (max.v >= 0 ? 'Sin necesidad de protección' : '&nbsp;');
    $('uv-src').textContent = !isDay ? '' : src === 'estación' ? 'medido por la estación' : src ? 'estimado (Open-Meteo)' : '';
    drawUvChart(day, now, showDay === today);
  }

  function drawUvChart(day, now, isToday) {
    const W = 912, H = 190, top = 10, base = 156;
    const pts = day.filter(p => { const h = +hhmm(p.t).slice(0, 2); return h >= 6 && h <= 21; });
    if (!pts.length) { $('uv-chart').innerHTML = ''; return; }
    const t0 = pts[0].t.valueOf(), t1 = pts[pts.length - 1].t.valueOf();
    const vmax = Math.max(11, ...pts.map(p => p.v));
    const x = (t) => (t - t0) / (t1 - t0) * W;
    const y = (v) => base - v / vmax * (base - top);
    const bw = W / pts.length - 8;
    let bars = '';
    pts.forEach(p => {
      const bx = x(p.t.valueOf()) - bw / 2 * (p === pts[0] ? 0 : p === pts[pts.length - 1] ? 2 : 1);
      const h = Math.max(3, base - y(p.v));
      bars += '<rect x="' + bx.toFixed(1) + '" y="' + (base - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="6" fill="' + uvLevel(p.v).color + '" opacity="' +
        (isToday && p.t.valueOf() + 3600000 < now ? '.35' : '.9') + '"/>';
    });
    let labels = '';
    pts.forEach(p => {
      const h = +hhmm(p.t).slice(0, 2);
      if (h % 3) return;
      const lx = Math.min(W - 30, Math.max(30, x(p.t.valueOf())));
      labels += '<text x="' + lx.toFixed(1) + '" y="' + (H - 2) + '" text-anchor="middle" class="uv-hour">' + h + ' h</text>';
    });
    let mark = '';
    if (isToday && now.valueOf() >= t0 && now.valueOf() <= t1 + 3600000) {
      const mx = Math.min(W, x(now.valueOf()));
      mark = '<line x1="' + mx.toFixed(1) + '" x2="' + mx.toFixed(1) + '" y1="0" y2="' + base + '" stroke="#fff" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round"/>';
    }
    $('uv-chart').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">' + bars + mark + labels + '</svg>';
  }

  function renderSun(now, sun, sunY, sunT, isDay) {
    const len = (sun.set - sun.rise) / 60000;
    const diff = Math.round(len - (sunY.set - sunY.rise) / 60000);
    $('sun-rise').textContent = hhmm(sun.rise);
    $('sun-set').textContent = hhmm(sun.set);
    $('sun-len').textContent = dur(len) + ' de sol';
    $('sun-diff').textContent = diff === 0 ? 'igual que ayer' : (diff > 0 ? '+' : '−') + Math.abs(diff) + ' min que ayer';
    let note;
    if (isDay) note = 'Se pone en ' + dur((sun.set - now) / 60000).replace(/^0 h /, '');
    else if (now < sun.rise) note = 'Sale en ' + dur((sun.rise - now) / 60000).replace(/^0 h /, '');
    else note = 'Mañana sale a las ' + hhmm(sunT.rise);
    $('sun-note').textContent = note;

    // Arco: de la salida (izquierda) a la puesta (derecha).
    const W = 440, H = 210, base = 186, x0 = 24, x1 = W - 24, top = 26;
    const at = (f) => [x0 + (x1 - x0) * f, base - (base - top) * Math.sin(PI * f)];
    let full = '', done = '';
    const f = Math.max(0, Math.min(1, (now - sun.rise) / (sun.set - sun.rise)));
    for (let i = 0; i <= 60; i++) {
      const [px, py] = at(i / 60);
      full += (i ? ' L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1);
      if (i / 60 <= f + 1e-9) done += (i ? ' L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1);
    }
    const [sx, sy] = at(f);
    if (isDay) done += ' L' + sx.toFixed(1) + ' ' + sy.toFixed(1);
    $('sun-arc').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">' +
      '<defs><linearGradient id="sunfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,200,110,.28)"/><stop offset="1" stop-color="rgba(255,200,110,0)"/></linearGradient>' +
      '<radialGradient id="sunglow"><stop offset="0" stop-color="rgba(255,214,120,.55)"/><stop offset="1" stop-color="rgba(255,214,120,0)"/></radialGradient></defs>' +
      '<line x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '" stroke="rgba(255,255,255,.22)" stroke-width="2"/>' +
      '<path d="' + full + '" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="3" stroke-dasharray="3 10" stroke-linecap="round"/>' +
      (isDay ? '<path d="' + done + ' L' + sx.toFixed(1) + ' ' + base + ' L' + x0 + ' ' + base + ' Z" fill="url(#sunfill)"/>' +
        '<path d="' + done + '" fill="none" stroke="#ffd27a" stroke-width="5" stroke-linecap="round"/>' +
        '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="46" fill="url(#sunglow)"/>' +
        '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="17" fill="#ffd27a"/>' : '') +
      '</svg>';
  }

  function renderMoon(now) {
    const il = moonIllumination(now);
    $('moon-disc').innerHTML = moonSvg(il.phase, il.fraction, 250);
    $('moon-name').textContent = phaseName(il.phase);
    $('moon-pct').textContent = fmt(il.fraction * 100) + '% iluminada · ' + (il.phase < 0.5 ? 'creciendo' : 'achicándose');

    // Próxima salida y puesta (hoy o mañana).
    const m0 = midnightOf(now);
    const days = [0, 1, 2].map(k => moonTimes(new Date(m0.valueOf() + k * DAY), HOME.lat, HOME.lon));
    const next = (key) => days.map(d => d[key]).filter(t => t && t > now)[0] || null;
    const lbl = (t) => {
      if (!t) return '—';
      const dk = dayKey(t), tk = dayKey(now);
      return hhmm(t) + (dk === tk ? '' : dk === dayKey(new Date(now.valueOf() + DAY)) ? ' <small>mañana</small>' : ' <small>' + shortDate(t) + '</small>');
    };
    const up = moonAltitude(now, HOME.lat, HOME.lon) > 0;
    $('moon-rise').innerHTML = lbl(next('rise'));
    $('moon-set').innerHTML = lbl(next('set'));
    $('moon-up').textContent = up ? 'Ahora está en el cielo' : 'Ahora está bajo el horizonte';

    const np = nextPhases(now);
    const when = (t) => {
      if (!t) return '—';
      if (dayKey(t) === dayKey(now)) return 'Hoy';
      if (dayKey(t) === dayKey(new Date(now.valueOf() + DAY))) return 'Mañana';
      return cap(shortDate(t));
    };
    $('moon-full').textContent = when(np.full);
    $('moon-new').textContent = when(np.new);
  }

  function renderAir() {
    const c = air && air.current;
    if (!c) return;
    const aq = isNum(c.us_aqi) ? aqiLevel(c.us_aqi) : null;
    $('aq-val').textContent = fmt(c.us_aqi);
    $('aq-val').style.color = aq ? aq.color : '';
    $('aq-name').textContent = aq ? aq.name : '—';
    $('aq-name').style.color = aq ? aq.color : '';
    $('pm25-val').innerHTML = fmt(c.pm2_5, c.pm2_5 < 10 ? 1 : 0) + '<small>µg/m³</small>';
    $('pm25-sub').textContent = (c.pm2_5 <= 15 ? 'Bien' : 'Alto') + ' · OMS hasta 15';
    $('pm10-val').innerHTML = fmt(c.pm10, c.pm10 < 10 ? 1 : 0) + '<small>µg/m³</small>';
    $('pm10-sub').textContent = (c.pm10 <= 45 ? 'Bien' : 'Alto') + ' · OMS hasta 45';
    const t = new Date(c.time + ':00' + OFF);
    $('c-age').textContent = 'aire ' + hhmm(t) + ' h';
    $('c-upd').classList.toggle('stale', Date.now() - t > 3 * 3600000);
  }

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
      });
      const file = new File([blob], 'sol-luna-aire-' + dayKey(new Date()) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Sol, luna y aire' });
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

  async function load() {
    await Promise.all([loadAir(), loadStation()]);
    render();
  }
  render(); // sol y luna salen al instante, sin internet
  load();
  setInterval(load, 10 * 60 * 1000);
  setInterval(render, 60 * 1000);
})();
