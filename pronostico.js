// Pronóstico corto (próximas 12 h).
// 1) pronosticoCombinado: la lluvia sale del pronóstico por hora de Open-Meteo y la estación dice
//    si ya está lloviendo. Es lo que se muestra en la tarjeta.
// 2) pronosticoCorto: solo con la estación, método Zambretti. Queda en el detalle y se muestra en
//    la tarjeta únicamente si no hay pronóstico de Open-Meteo. En diciembre de 2026 se comparó con
//    25 días de lecturas y casi no anticipaba la lluvia.
//
// Método Zambretti (barómetro de Negretti & Zambra, 1915) adaptado al hemisferio sur:
// usa la presión, su tendencia en 3 h, el viento y la época del año. Además:
// - compara la presión con la normal de Córdoba para ese mes,
// - descuenta la "marea" diaria de la presión (sube y baja sola dos veces por día),
// - si la humedad está muy alta, inclina el resultado hacia lluvia.
// Es una estimación simple, no un pronóstico oficial.
(() => {
  'use strict';

  const isNum = (v) => v !== null && v !== undefined && v !== '' && !isNaN(v);
  const TOP = 1050, BOTTOM = 950, RANGE = TOP - BOTTOM;

  // Textos de Zambretti (A..Z) en español simple, con el ícono que les corresponde.
  const TEXTS = [
    ['Buen tiempo estable', 'sol'],
    ['Buen tiempo', 'sol'],
    ['Mejorando', 'sol'],
    ['Bueno, algo inestable más tarde', 'parcial'],
    ['Bueno, posibles chaparrones', 'parcial'],
    ['Bastante bueno, mejorando', 'parcial'],
    ['Bastante bueno, quizá chaparrones al principio', 'parcial'],
    ['Bastante bueno, chaparrones más tarde', 'parcial'],
    ['Algún chaparrón, después mejora', 'lluvia'],
    ['Variable, mejorando', 'parcial'],
    ['Bastante bueno, probables chaparrones', 'parcial'],
    ['Algo inestable, despeja más tarde', 'nublado'],
    ['Inestable, probablemente mejora', 'nublado'],
    ['Chaparrones con ratos de sol', 'lluvia'],
    ['Chaparrones, cada vez más inestable', 'lluvia'],
    ['Variable, algo de lluvia', 'lluvia'],
    ['Inestable, con ratos lindos', 'nublado'],
    ['Inestable, lluvia más tarde', 'nublado'],
    ['Inestable, lluvia por momentos', 'lluvia'],
    ['Muy inestable, por momentos mejora', 'lluvia'],
    ['Lluvia por momentos, empeorando', 'lluvia'],
    ['Lluvia por momentos, muy inestable', 'lluvia'],
    ['Lluvias frecuentes', 'lluvia'],
    ['Muy inestable, con lluvia', 'lluvia'],
    ['Tormentoso, puede mejorar', 'tormenta'],
    ['Tormentoso, mucha lluvia', 'tormenta'],
  ];
  // Índice en TEXTS según el tramo de presión (22 tramos entre 950 y 1050 hPa).
  const RISING = [25, 25, 25, 24, 24, 19, 16, 12, 11, 9, 8, 6, 5, 2, 1, 1, 0, 0, 0, 0, 0, 0];
  const STEADY = [25, 25, 25, 25, 25, 25, 23, 23, 22, 18, 15, 13, 10, 4, 1, 1, 0, 0, 0, 0, 0, 0];
  const FALLING = [25, 25, 25, 25, 25, 25, 25, 25, 23, 23, 21, 20, 17, 14, 7, 3, 1, 1, 1, 0, 0, 0];

  // Corrección por viento en el hemisferio sur (% del rango): el viento del sur
  // (post-frontal) mejora, el del norte (cálido y húmedo, pre-frontal) empeora.
  const WIND_ADJ = { S: 6, SSO: 5, SO: 5, OSO: 2, O: -0.5, ONO: -2, NO: -5, NNO: -8.5,
    N: -12, NNE: -10, NE: -6, ENE: -4.5, E: -3, ESE: -0.5, SE: 1.5, SSE: 3 };
  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

  // Marea barométrica semidiurna: máximos cerca de las 10 y las 22 (hora solar),
  // mínimos cerca de las 4 y las 16. Amplitud aproximada para latitud 31°.
  const TIDE_HPA = 0.9;
  function tide(date, lon) {
    const solarHours = (date.getUTCHours() + date.getUTCMinutes() / 60 + lon / 15 + 24) % 24;
    return TIDE_HPA * Math.cos(2 * Math.PI * (solarHours - 10) / 12);
  }

  const ms = (r) => new Date(r.observed_at).getTime();

  // readings: lecturas ascendentes (cada 10 min, más la última al minuto). Devuelve null si faltan datos.
  function forecast(readings, opts) {
    const lon = (opts && isNum(opts.lon)) ? Number(opts.lon) : -64.36;
    const pts = readings.filter(r => isNum(r.pressure_hpa));
    const last = pts[pts.length - 1];
    if (!last) return null;
    const tLast = ms(last);
    // Hace falta una lectura de hace unas 3 h (se aceptan desde 2,5 h).
    const past = pts.find(r => ms(r) >= tLast - 3 * 3600e3);
    if (!past || tLast - ms(past) < 2.5 * 3600e3) return { pending: true };

    // Presión suavizada (promedio de 15 min) para que una lectura suelta no mueva todo.
    const avgAround = (t) => {
      const near = pts.filter(r => Math.abs(ms(r) - t) <= 7.5 * 60e3);
      return near.reduce((a, r) => a + Number(r.pressure_hpa), 0) / near.length;
    };
    const pNow = avgAround(tLast - 5 * 60e3);
    const pPast = avgAround(ms(past) + 5 * 60e3);
    const hours = (tLast - ms(past)) / 3600e3;
    // Cambio en 3 h sin la marea diaria.
    const rawChange = (pNow - pPast) * 3 / hours;
    const tideChange = (tide(new Date(tLast), lon) - tide(new Date(ms(past)), lon)) * 3 / hours;
    const change = rawChange - tideChange;
    const trend = change >= 1.6 ? 'sube' : (change <= -1.6 ? 'baja' : 'estable');

    // Zambretti se pensó para Inglaterra, donde la presión normal es 1013 hPa. En Córdoba
    // la normal cambia con la estación (unos 1008 en enero y 1017 en julio), así que se
    // compara contra la normal del mes: si no, en verano siempre daría "inestable".
    const month = new Date(tLast).getUTCMonth() + 1;
    const normal = 1012.5 + 4.5 * Math.cos(2 * Math.PI * (month - 7) / 12);
    const normalAdj = 1013 - normal;
    let p = pNow + normalAdj;

    // Viento promedio de la última hora (vector); si está calmo no se usa.
    const lastHour = readings.filter(r => ms(r) >= tLast - 3600e3 && isNum(r.wind_dir) && isNum(r.wind_kmh));
    let wx = 0, wy = 0;
    lastHour.forEach(r => {
      const a = Number(r.wind_dir) * Math.PI / 180, s = Number(r.wind_kmh);
      wx += s * Math.sin(a); wy += s * Math.cos(a);
    });
    let windDir = null, windAdj = 0;
    const windSpeed = lastHour.length ? Math.hypot(wx, wy) / lastHour.length : null;
    if (windSpeed !== null && windSpeed >= 3) {
      const deg = (Math.atan2(wx, wy) * 180 / Math.PI + 360) % 360;
      windDir = DIRS[Math.round(deg / 22.5) % 16];
      windAdj = WIND_ADJ[windDir] / 100 * RANGE;
      p += windAdj;
    }

    // Verano en el hemisferio sur (octubre a marzo): la tendencia pesa más.
    const summer = month >= 10 || month <= 3;
    let seasonAdj = 0;
    if (summer && trend === 'sube') seasonAdj = 7 / 100 * RANGE;
    if (summer && trend === 'baja') seasonAdj = -7 / 100 * RANGE;
    p += seasonAdj;

    // Aire casi saturado y presión que no sube: más chances de lluvia.
    const hum = isNum(last.humidity) ? Number(last.humidity) : null;
    let humAdj = 0;
    if (hum !== null && hum >= 90 && trend !== 'sube') humAdj = -4 / 100 * RANGE;
    else if (hum !== null && hum >= 80 && trend === 'baja') humAdj = -2 / 100 * RANGE;
    p += humAdj;

    p = Math.min(TOP - 0.01, Math.max(BOTTOM, p));
    const option = Math.floor((p - BOTTOM) / (RANGE / 22));
    const idx = (trend === 'sube' ? RISING : trend === 'baja' ? FALLING : STEADY)[option];
    const [text, icon] = TEXTS[idx];
    return {
      text, icon, letter: String.fromCharCode(65 + idx), trend,
      // Detalle para explicar el cálculo.
      at: new Date(tLast), pastAt: new Date(ms(past)), pNow, pPast, hours,
      rawChange, tideChange, change,
      normal, normalAdj, windDir, windSpeed, windAdj, summer, seasonAdj, hum, humAdj, adjusted: p,
    };
  }

  // ---------- Combinado: Open-Meteo + lluvia medida ----------
  const HOUR = 3600e3, AHEAD = 12;
  const POSIBLE = 40, PROBABLE = 60; // % de probabilidad de lluvia en la hora más comprometida
  // om: { t: [ms], prob: [%], rain: [mm], code: [WMO] } por hora; cada valor de lluvia es de la hora
  // que TERMINA en t. now: ms. raining: si la estación está midiendo lluvia ahora.
  // Devuelve null si el pronóstico no cubre las próximas horas (viejo o incompleto).
  function combined(om, opts) {
    if (!om || !om.t) return null;
    const now = opts.now, raining = !!opts.raining;
    const hrs = [];
    om.t.forEach((t, i) => {
      if (t <= now || t > now + AHEAD * HOUR || !isNum(om.prob && om.prob[i])) return;
      hrs.push({ from: t - HOUR, t, prob: Number(om.prob[i]), rain: om.rain && isNum(om.rain[i]) ? Number(om.rain[i]) : null,
        code: om.code && isNum(om.code[i]) ? Number(om.code[i]) : null });
    });
    if (hrs.length < AHEAD - 1) return null;

    const peak = hrs.reduce((a, h) => h.prob > a.prob ? h : a);
    const start = hrs.find(h => h.prob >= POSIBLE) || null;
    const mm = hrs.every(h => h.rain === null) ? null : hrs.reduce((a, h) => a + (h.rain || 0), 0);
    const storm = hrs.some(h => h.code >= 95 && h.prob >= POSIBLE);

    // Cielo: lo que más se repite en las 12 h (los códigos de lluvia cuentan como nublado).
    const sky = { sol: 0, parcial: 0, nublado: 0 };
    hrs.forEach(h => { if (h.code !== null) sky[h.code <= 1 ? 'sol' : h.code === 2 ? 'parcial' : 'nublado']++; });
    const cielo = Object.keys(sky).reduce((a, k) => sky[k] > sky[a] ? k : a, 'parcial');

    // Hora desde la que puede llover; null si es ya mismo.
    const since = start && start.from > now ? start.from : null;
    let text, icon;
    if (raining) {
      // Si pasadas las próximas 2 h todavía hay chances, no se dice que para.
      const sigue = hrs.some(h => h.from >= now + 2 * HOUR && h.prob >= POSIBLE);
      icon = storm ? 'tormenta' : 'lluvia';
      text = sigue ? 'Llueve y puede seguir' : 'Llueve, después pararía';
    } else if (peak.prob >= POSIBLE) {
      const fuerte = peak.prob >= PROBABLE;
      icon = storm ? 'tormenta' : 'lluvia';
      text = storm ? (fuerte ? 'Tormentas probables' : 'Posibles tormentas') : (fuerte ? 'Lluvia probable' : 'Puede llover');
    } else if (peak.prob >= 20) {
      icon = cielo === 'sol' ? 'parcial' : cielo; text = 'Poca chance de lluvia';
    } else {
      icon = cielo; text = 'Sin lluvia a la vista';
    }
    return { text, icon, since: raining ? null : since, prob: peak.prob, peakFrom: peak.from, peakTo: peak.t, mm, raining };
  }

  window.pronosticoCorto = forecast;
  window.pronosticoCombinado = combined;
})();
