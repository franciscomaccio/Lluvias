(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const STALE_MIN = 20; // sin lecturas nuevas en este lapso, se marca como desactualizado
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const $ = (id) => document.getElementById(id);
  // Estación elegida en Configuración (estaciones.js). Vacío = la de Tejas, como siempre.
  let STATION = null;
  try { STATION = localStorage.getItem('climaEstacion') || null; } catch (e) { /* sin localStorage */ }
  const volverATejas = () => { try { localStorage.removeItem('climaEstacion'); } catch (e) { /* nada */ } location.reload(); };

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
  const dateLabel = (d) => {
    const s = d.toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const timeLabel = (d) => d.toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
  const MONTHS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const cardinal = (deg) => !isNum(deg) ? '' : DIRS[Math.round(deg / 22.5) % 16];
  function uvLabel(uv) {
    if (!isNum(uv)) return '';
    if (uv < 3) return 'Bajo';
    if (uv < 6) return 'Moderado';
    if (uv < 8) return 'Alto';
    if (uv < 11) return 'Muy alto';
    return 'Extremo';
  }

  // ---------- Estado del clima (fondo e ícono) ----------
  let LAT = -31.47, LON = -64.36; // Malagueño; se reemplaza por el perfil

  // Elevación del sol en grados (aproximación NOAA, suficiente para día/noche).
  function sunElevation(date) {
    const rad = Math.PI / 180;
    const d = (date.getTime() / 86400000) - 10957.5; // días desde J2000
    const g = (357.529 + 0.98560028 * d) * rad;
    const q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
    const e = (23.439 - 0.00000036 * d) * rad;
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / rad;
    const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    const ha = ((gmst * 15 + LON - ra) % 360) * rad;
    return Math.asin(Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
  }

  // sol | parcial | nublado | lluvia | noche
  function weatherState() {
    const last = readings[readings.length - 1];
    if (!last) return null;
    if (Number(last.rain_rate_mmh) > 0) return 'lluvia';
    const at = new Date(last.observed_at);
    const elev = sunElevation(at);
    if (elev < 3) return 'noche';
    // Radiación medida vs. la esperada con cielo despejado (promedio de las últimas 3 lecturas).
    const recent = readings.slice(-3).filter(r => isNum(r.solar_wm2));
    if (!recent.length) return 'sol';
    const solar = recent.reduce((a, r) => a + Number(r.solar_wm2), 0) / recent.length;
    const clear = 1000 * Math.pow(Math.sin(elev * Math.PI / 180), 1.15) * 0.82;
    const ratio = solar / Math.max(40, clear);
    if (ratio > 0.65) return 'sol';
    if (ratio > 0.35) return 'parcial';
    return 'nublado';
  }

  const CLOUD_PATH = 'M28 74h46a16 16 0 0 0 1-32 22 22 0 0 0-42-6 18 18 0 0 0-5 38z';
  const sunSvg = (cx, cy, r, ray) => '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#ffc94a"/><g class="wx-rayos" style="transform-origin:' + cx + 'px ' + cy + 'px">' +
    [0, 45, 90, 135, 180, 225, 270, 315].map(a => '<line x1="' + cx + '" y1="' + (cy - r - ray - 6) + '" x2="' + cx + '" y2="' + (cy - r - 6) +
      '" stroke="#ffc94a" stroke-width="5" stroke-linecap="round" transform="rotate(' + a + ' ' + cx + ' ' + cy + ')"/>').join('') + '</g>';
  // Las clases wx-* de adentro se animan solo en el ícono grande (estacion.css).
  const nube = (color, tr) => '<g class="wx-nube"><path d="' + CLOUD_PATH + '" fill="' + color + '"' + (tr ? ' transform="' + tr + '"' : '') + '/></g>';
  const WX = {
    sol: { label: 'Soleado', svg: sunSvg(50, 50, 20, 10) },
    parcial: { label: 'Parcialmente nublado', svg: sunSvg(62, 36, 15, 7) + nube('#dfe8ee', 'translate(-8,10) scale(.92)') },
    nublado: { label: 'Nublado', svg: nube('#dfe8ee') },
    lluvia: { label: 'Lluvia', svg: nube('#c9d6df', 'translate(0,-12)') +
      [[34, 72], [50, 76], [66, 72]].map(([x, y]) => '<line class="wx-gota" x1="' + x + '" y1="' + y + '" x2="' + (x - 5) + '" y2="' + (y + 14) + '" stroke="#7cc4ec" stroke-width="5" stroke-linecap="round"/>').join('') },
    noche: { label: 'Noche', svg: '<path class="wx-luna" d="M62 18a32 32 0 1 0 22 52A26 26 0 0 1 62 18z" fill="#e8eef7"/>' +
      [[76, 26, 2.4], [88, 44, 1.7], [70, 46, 1.5]].map(([x, y, r]) => '<circle class="wx-estrella" cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#e8eef7"/>').join('') },
  };
  const LAYERS = {
    sol: '<div class="glow"></div>',
    parcial: '<div class="glow dim"></div><div class="cl c1"></div><div class="cl c3"></div>',
    nublado: '<div class="cl c1"></div><div class="cl c2"></div><div class="cl c3"></div>',
    lluvia: '<div class="streaks"></div><div class="cl c1"></div><div class="cl c2"></div>',
    noche: '<div class="stars"></div><div class="moonglow"></div>',
  };
  let shownState = null;
  function applyWeather() {
    const st = weatherState();
    if (!st || st === shownState) return;
    shownState = st;
    WX_STATES.forEach(k => card.classList.toggle('wx-' + k, k === st));
    $('wx-layer').innerHTML = LAYERS[st];
    $('wx-icon').innerHTML = '<svg viewBox="0 0 100 100" role="img" aria-label="' + WX[st].label + '">' + WX[st].svg + '</svg>' +
      '<div class="wx-label">' + WX[st].label + '</div>';
  }
  const WX_STATES = Object.keys(WX);

  // ---------- Pronóstico corto (pronostico.js) ----------
  const FC_ICON = Object.assign({}, Object.fromEntries(Object.entries(WX).map(([k, v]) => [k, v.svg])), {
    tormenta: '<path d="' + CLOUD_PATH + '" fill="#aab8c3" transform="translate(0,-12)"/>' +
      '<path d="M54 60 40 82h10l-6 16 18-24H52l6-14z" fill="#ffc94a"/>',
    nocheParcial: '<path d="M66 12a24 24 0 1 0 18 38A20 20 0 0 1 66 12z" fill="#e8eef7"/>' +
      '<path d="' + CLOUD_PATH + '" fill="#dfe8ee" transform="translate(-8,10) scale(.92)"/>',
  });
  let fc = null;     // Zambretti, solo con la estación
  let fcOm = null;   // combinado con Open-Meteo: lo que se muestra
  let omTried = false; // ya se intentó pedir el pronóstico por hora
  function renderForecast() {
    fc = window.pronosticoCorto ? window.pronosticoCorto(readings, { lon: LON }) : null;
    const last = readings[readings.length - 1];
    const now = Date.now();
    // "Está lloviendo" solo cuenta si la lectura es reciente.
    const raining = !!last && now - new Date(last.observed_at) < STALE_MIN * 60000 && Number(last.rain_rate_mmh) > 0;
    fcOm = window.pronosticoCombinado ? window.pronosticoCombinado(om, { now, raining }) : null;
    const box = $('fc');
    if (!fc && !fcOm) { box.hidden = true; return; }
    box.hidden = false;
    const label = $('fc-label');
    if (fcOm) {
      const night = sunElevation(new Date(now)) < 3;
      const ic = night && fcOm.icon === 'sol' ? 'noche' : night && fcOm.icon === 'parcial' ? 'nocheParcial' : fcOm.icon;
      $('fc-icon').innerHTML = '<svg viewBox="0 0 100 100">' + FC_ICON[ic] + '</svg>';
      $('fc-text').textContent = fcOm.text + (fcOm.since ? ' desde las ' + hourOf(fcOm.since) + ' h' : '');
      label.textContent = 'Próximas 12 h · lluvia ' + (fcOm.prob > 0 ? 'hasta ' : '') + fmt(fcOm.prob) + '%';
      if (fcDlg.open) fillForecastDialog();
      return;
    }
    label.textContent = omTried ? 'Próximas horas · solo tu estación' : 'Próximas horas';
    if (!omTried) return; // todavía se está pidiendo: queda "Calculando…"
    if (fc.pending) {
      $('fc-icon').innerHTML = '';
      $('fc-text').textContent = 'Hacen falta 3 h de datos';
      return;
    }
    // De noche, el sol se cambia por la luna.
    const night = sunElevation(fc.at) < 3;
    const icon = night && fc.icon === 'sol' ? 'noche' : night && fc.icon === 'parcial' ? 'nocheParcial' : fc.icon;
    $('fc-icon').innerHTML = '<svg viewBox="0 0 100 100">' + FC_ICON[icon] + '</svg>';
    $('fc-text').textContent = fc.text;
    if (fcDlg.open) fillForecastDialog();
  }

  // Modal que explica, con los datos reales, cómo salió el pronóstico.
  const fcDlg = document.createElement('dialog');
  fcDlg.className = 'info fc-dlg';
  document.body.appendChild(fcDlg);
  fcDlg.addEventListener('click', (e) => { if (e.target === fcDlg || e.target.closest('.info-close')) fcDlg.close(); });
  $('fc').addEventListener('click', () => { fillForecastDialog(); fcDlg.showModal(); });

  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const sign = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d);
  // Primera parte del cuadro: de dónde sale lo que se muestra en la tarjeta.
  function combinedHtml() {
    if (!fcOm) {
      return omTried ? '<p class="fc-p">Ahora no se pudo leer el pronóstico de Open-Meteo, así que se muestra el de tu estación sola, que casi no anticipa la lluvia.</p>' : '';
    }
    const last = readings[readings.length - 1];
    const steps = [
      ['El pronóstico por hora',
        'Open-Meteo usa modelos del tiempo que siguen lo que se forma lejos de acá. ' +
        (fcOm.prob > 0
          ? 'En las próximas 12 horas, la hora con más chance de lluvia es de ' + b(hourOf(fcOm.peakFrom) + ' a ' + hourOf(fcOm.peakTo) + ' h') + ', con ' + b(fmt(fcOm.prob) + '%') + '.'
          : 'No da chance de lluvia en las próximas 12 horas.') +
        (isNum(fcOm.mm) && fcOm.mm >= 0.5 ? ' En total espera unos ' + b(fmt(fcOm.mm, fcOm.mm < 10 ? 1 : 0) + ' mm') + '.' : '')],
      ['Lo que mide tu estación',
        (fcOm.raining ? 'Está lloviendo ahora: ' + b(fmt(last.rain_rate_mmh, 1) + ' mm/h') + '. Eso manda sobre el pronóstico.' : 'Ahora no está midiendo lluvia.') +
        (fc && !fc.pending ? ' La presión ' + b({ sube: 'sube', baja: 'baja', estable: 'está estable' }[fc.trend]) + ', pero eso no cambia el resultado: es solo un dato.' : '')],
    ];
    return '<ol class="fc-steps">' + steps.map(([t, d]) => '<li><b class="fc-step-t">' + t + '</b><span>' + d + '</span></li>').join('') + '</ol>' +
      '<p class="fc-p">Resultado: <b class="fc-res">' + $('fc-text').textContent + '</b>.</p>' +
      '<p class="fc-p fc-note">Desde 40% se avisa que puede llover, y desde 60%, que es probable. ' +
      'Es una estimación y puede fallar. Datos de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>';
  }
  const hpa = (v, d = 1) => b(fmt(v, d) + ' hPa');
  function fillForecastDialog() {
    let html = '<button class="info-close" type="button" aria-label="Cerrar">×</button>' +
      '<h2>¿Cómo se calcula el pronóstico?</h2>' + combinedHtml();
    if (fcOm) html += '<h3 class="fc-h3">Qué dice tu estación sola</h3>';
    if (!fc || fc.pending) {
      html += '<p class="fc-p">Esta parte compara la presión de ahora con la de hace 3 horas. ' +
        'Todavía no hay 3 horas de lecturas, así que hay que esperar un poco.</p>';
      fcDlg.innerHTML = html;
      return;
    }
    const tr = { sube: 'sube', baja: 'baja', estable: 'está estable' }[fc.trend];
    const steps = [];
    steps.push(['La presión del aire',
      'Es el peso del aire sobre nosotros. Cuando baja, suele venir mal tiempo; cuando sube, suele mejorar. ' +
      'A las ' + b(timeLabel(fc.at)) + ' la estación mide ' + hpa(fc.pNow) + ' y a las ' + b(timeLabel(fc.pastAt)) + ' medía ' +
      hpa(fc.pPast) + ': cambió ' + b(sign(fc.pNow - fc.pPast) + ' hPa') + '.']);
    steps.push(['La "marea" de la presión',
      'Todos los días la presión sube y baja sola, un poco, dos veces: es más alta cerca de las 11 y las 23 y más baja cerca de las 5 y las 17. ' +
      'Entre esas dos horas se esperaba un cambio de ' + b(sign(fc.tideChange) + ' hPa') + ' solo por eso. ' +
      'Descontándolo, el cambio real en 3 h es ' + b(sign(fc.change) + ' hPa') + ', así que la presión ' + b(tr) +
      ' <span class="fc-note">(se toma como cambio si supera 1,6 hPa).</span>']);
    steps.push(['Lo normal para esta época',
      'El método se inventó en Inglaterra, donde la presión normal es 1013 hPa. Acá en ' + MES[fc.at.getMonth()] + ' lo normal ronda los ' +
      hpa(fc.normal, 0) + ', así que para comparar se ' + (fc.normalAdj >= 0 ? 'suman ' : 'restan ') + b(fmt(Math.abs(fc.normalAdj), 1) + ' hPa') + '.']);
    steps.push(['El viento',
      fc.windDir
        ? 'En la última hora sopló en promedio a ' + b(fmt(fc.windSpeed) + ' km/h') + ' del ' + b(fc.windDir) + '. ' +
          'Acá el viento del norte trae aire cálido y húmedo, que suele llegar antes de un frente; el del sur llega después y despeja. ' +
          'Por eso el viento suma o resta a la presión: esta vez ' + b(sign(fc.windAdj) + ' hPa') + '.'
        : 'En la última hora el viento estuvo casi calmo' + (isNum(fc.windSpeed) ? ' (' + b(fmt(fc.windSpeed) + ' km/h') + ' en promedio)' : '') +
          ', así que no se tuvo en cuenta.']);
    steps.push(['La época del año',
      fc.seasonAdj
        ? 'Es verano: los cambios de presión pesan más, porque traen tormentas o despejan rápido. Se ' +
          (fc.seasonAdj > 0 ? 'suman ' : 'restan ') + b(fmt(Math.abs(fc.seasonAdj), 0) + ' hPa') + '.'
        : fc.summer ? 'Es verano, pero como la presión está estable no se corrige nada.'
          : 'No es verano, así que no se corrige nada.']);
    steps.push(['La humedad',
      'Ahora hay ' + b(fmt(fc.hum) + '%') + ' de humedad. ' +
      (fc.humAdj ? 'Con el aire tan cargado de agua, la lluvia es más probable: se restan ' + b(fmt(Math.abs(fc.humAdj), 0) + ' hPa') + '.'
        : 'Recién con más de 90% (o 80% si la presión baja) se inclina el resultado hacia lluvia, así que no cambia nada.')]);

    // Escala de 950 a 1050 hPa con la presión medida y la ajustada.
    const pos = (v) => Math.min(100, Math.max(0, (v - 950) / 100 * 100)).toFixed(1) + '%';
    const scale = '<div class="fc-scale"><div class="fc-bar"></div>' +
      '<span class="fc-mark med" style="left:' + pos(fc.pNow) + '"></span>' +
      '<span class="fc-mark adj" style="left:' + pos(fc.adjusted) + '"></span></div>' +
      '<div class="fc-scale-labels"><span>950 · tormenta</span><span>1050 · buen tiempo</span></div>' +
      '<div class="fc-legend"><span><i class="med"></i>medida ' + fmt(fc.pNow, 1) + '</span><span><i class="adj"></i>con ajustes ' + fmt(fc.adjusted, 1) + '</span></div>';

    html += '<p class="fc-p">Se usa el <b>método Zambretti</b>, una regla inventada en 1915 para los barómetros de las casas, adaptada a nuestro hemisferio. ' +
      (fcOm ? 'Mira el barómetro de un solo lugar y las tormentas de verano se le escapan, así que no decide lo que se ve en la tarjeta. ' : '') +
      'Estos son los datos de tu estación que entraron en la cuenta:</p><ol class="fc-steps">' +
      steps.map(([t, d]) => '<li><b class="fc-step-t">' + t + '</b><span>' + d + '</span></li>').join('') + '</ol>' +
      '<h3 class="fc-h3">Resultado</h3>' + scale +
      '<p class="fc-p">Con la presión ajustada en ' + hpa(fc.adjusted) + ' y la presión que ' + b(tr) +
      ', la tabla de Zambretti da la letra ' + b(fc.letter) + ': <b class="fc-res">' + fc.text + '</b>.</p>' +
      '<p class="fc-p fc-note">Vale para las próximas 6 a 12 horas y es una estimación simple con una sola estación: puede fallar. ' +
      'Para algo oficial, mirá el pronóstico del <a href="https://www.smn.gob.ar/" target="_blank" rel="noopener">SMN</a>.</p>';
    fcDlg.innerHTML = html;
  }

  // ---------- Datos ----------
  let readings = []; // últimas 24 h, ascendente (historial cada 10 min + lo último al minuto)
  let latest = null;  // fila de station_latest: se actualiza cada minuto

  // Suma una lectura (o reemplaza la de la misma hora) y descarta lo de hace más de 24 h.
  function addReading(r) {
    if (!r || !r.observed_at) return;
    const t = new Date(r.observed_at).getTime();
    readings = readings.filter(x => new Date(x.observed_at).getTime() !== t);
    readings.push(r);
    readings.sort((a, b) => new Date(a.observed_at) - new Date(b.observed_at));
    const cutoff = Date.now() - 24 * 3600 * 1000;
    readings = readings.filter(x => new Date(x.observed_at).getTime() >= cutoff);
    if (typeof addRainRow === 'function') addRainRow(r);
  }

  function applyLatest(r) {
    if (!r || !r.observed_at) return;
    if (latest && new Date(r.observed_at) < new Date(latest.observed_at)) return;
    latest = r;
    addReading(r);
    render();
  }

  // Lo último (una sola fila). Si la tabla todavía no existe, no pasa nada.
  async function loadLatest() {
    const { data, error } = STATION
      ? await client.from('station_live').select('*').eq('station_id', STATION).maybeSingle()
      : await client.from('station_latest').select('*').eq('id', 1).maybeSingle();
    if (!error && data) applyLatest(data);
  }
  let yearRain = null; // { total, days, month, byMonth[12] }

  async function loadReadings() {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    let q = client.from(STATION ? 'station_history' : 'station_readings').select('*');
    if (STATION) q = q.eq('station_id', STATION);
    const { data, error } = await q
      .gte('observed_at', since)
      .order('observed_at', { ascending: true })
      .limit(1000);
    if (error) { setStatus('No se pudieron cargar los datos de la estación.'); return; }
    readings = data || [];
    if (latest) addReading(latest);
    readings.forEach(addRainRow);
    render();
  }

  async function loadYearRain() {
    if (STATION) {
      // Otra estación: nombre y ubicación de la tabla stations; la lluvia del año sale de la
      // propia estación (rain_yearly_mm), sin el detalle por mes del pluviómetro.
      const { data: st, error } = await client.from('stations').select('name, location_label, lat, lon').eq('id', STATION).maybeSingle();
      if (!error && !st) { volverATejas(); return; } // ya no se ve (privada o borrada)
      if (st) {
        $('c-place').textContent = st.name;
        if (isNum(st.lat) && isNum(st.lon)) { LAT = Number(st.lat); LON = Number(st.lon); }
      }
      return;
    }
    const { data: profiles } = await client.from('profiles').select('id, location_label, is_default, lat, lon');
    const def = (profiles || []).find(p => p.is_default) || (profiles || [])[0];
    if (!def) return;
    if (def.location_label) $('c-place').textContent = def.location_label;
    if (isNum(def.lat) && isNum(def.lon)) { LAT = Number(def.lat); LON = Number(def.lon); }
    const today = dayKey(new Date());
    const year = today.slice(0, 4);
    const { data } = await client
      .from('rain_entries')
      .select('date, mm')
      .eq('user_id', def.id)
      .gte('date', year + '-01-01')
      .lte('date', year + '-12-31');
    if (!data) return;
    const byMonth = new Array(12).fill(0);
    data.forEach(e => { byMonth[Number(e.date.slice(5, 7)) - 1] += Number(e.mm || 0); });
    yearRain = {
      total: byMonth.reduce((a, b) => a + b, 0),
      days: data.filter(e => Number(e.mm) > 0).length,
      month: byMonth[Number(today.slice(5, 7)) - 1],
      byMonth,
    };
    render();
  }

  // ---------- Tarjeta privada "Adentro" ----------
  // Solo decide si aparece en la lista de tarjetas (ver privado.js); los datos los protege RLS.
  if (window.ClimaPrivado) window.ClimaPrivado.watch(client);
  if (window.ClimaAvisos) window.ClimaAvisos.init(client);

  if (STATION) {
    client
      .channel('station_live_' + STATION)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'station_live', filter: 'station_id=eq.' + STATION }, (payload) => {
        applyLatest(payload.new);
      })
      .subscribe();
  } else {
    client
      .channel('station_readings_live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'station_readings' }, (payload) => {
        addReading(payload.new);
        render();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'station_latest' }, (payload) => {
        applyLatest(payload.new);
      })
      .subscribe();
  }

  // Mín/máx de una columna en las lecturas de hoy.
  function todayRange(col) {
    const today = dayKey(new Date());
    const vals = readings
      .filter(r => dayKey(new Date(r.observed_at)) === today && isNum(r[col]))
      .map(r => Number(r[col]));
    return vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : null;
  }

  function pressureTrend() {
    const last = readings[readings.length - 1];
    if (!last) return '';
    const target = new Date(last.observed_at).getTime() - 3 * 3600 * 1000;
    const past = readings.find(r => new Date(r.observed_at).getTime() >= target);
    if (!past || past === last || !isNum(past.pressure_hpa) || !isNum(last.pressure_hpa)) return '';
    const diff = last.pressure_hpa - past.pressure_hpa;
    if (Math.abs(diff) < 0.8) return 'Estable';
    return (diff > 0 ? 'Subiendo ' : 'Bajando ') + fmt(Math.abs(diff), 1) + ' en 3 h';
  }

  const b = (t) => '<b>' + t + '</b>';
  const sep = '<span class="sep"></span>';
  const minMax = (col, d, u) => {
    const r = todayRange(col);
    return r ? 'Máx ' + b(fmt(r.max, d) + u) + sep + 'Mín ' + b(fmt(r.min, d) + u) : '&nbsp;';
  };


  // ---------- Lluvia por rango (última lluvia / hoy / desde una hora) ----------
  // La lluvia del día de la estación se corta a las 00:00. Para no partir una misma lluvia
  // en dos, se reconstruye lo que cayó en cada intervalo (subas de rain_daily_mm, con el
  // reinicio de medianoche) y se agrupan los ratos con lluvia separados por menos de 6 h.
  const RAIN_GAP_MS = 6 * 3600 * 1000;
  const RAIN_HOURS = 72;
  let rainRows = []; // observed_at, rain_daily_mm, rain_rate_mmh de las últimas 72 h, ascendente
  let rainMode = 'auto'; // auto | 24h | hoy | desde
  let rainFrom = null;   // Date de inicio cuando rainMode === 'desde'
  try { const m = localStorage.getItem('climaLluviaModo'); if (m === 'hoy' || m === 'auto' || m === '24h') rainMode = m; } catch (e) { /* nada */ }

  function addRainRow(r) {
    if (!r || !r.observed_at) return;
    const t = new Date(r.observed_at).getTime();
    rainRows = rainRows.filter(x => x.t !== t);
    rainRows.push({ t, d: isNum(r.rain_daily_mm) ? Number(r.rain_daily_mm) : null, rate: Number(r.rain_rate_mmh) || 0 });
    rainRows.sort((a, b) => a.t - b.t);
    const cutoff = Date.now() - RAIN_HOURS * 3600 * 1000;
    rainRows = rainRows.filter(x => x.t >= cutoff);
  }

  async function loadRainRows() {
    const since = new Date(Date.now() - RAIN_HOURS * 3600 * 1000).toISOString();
    let q = client.from(STATION ? 'station_history' : 'station_readings').select('observed_at, rain_daily_mm, rain_rate_mmh');
    if (STATION) q = q.eq('station_id', STATION);
    const { data, error } = await q.gte('observed_at', since).order('observed_at', { ascending: true }).limit(2000);
    if (error || !data) return;
    rainRows = [];
    data.forEach(addRainRow);
    readings.forEach(addRainRow);
    render();
  }

  // Intervalos entre lecturas: cuánto llovió en cada uno y si estuvo lloviendo.
  function rainIntervals() {
    const out = [];
    for (let i = 1; i < rainRows.length; i++) {
      const a = rainRows[i - 1], c = rainRows[i];
      if (a.d === null || c.d === null) continue;
      const reset = dayKey(new Date(a.t)) !== dayKey(new Date(c.t));
      let mm = c.d >= a.d ? c.d - a.d : (reset ? c.d : 0);
      mm = Math.round(mm * 10) / 10;
      // Un hueco largo sin datos no cuenta como tiempo de lluvia entero.
      const span = Math.min(c.t - a.t, 15 * 60 * 1000);
      out.push({ t0: c.t - span, t1: c.t, mm, wet: mm > 0 || c.rate > 0 });
    }
    return out;
  }

  // Suma y duración de la lluvia entre dos instantes.
  function rainBetween(from, to) {
    let mm = 0, ms = 0, first = null, last = null;
    rainIntervals().forEach(iv => {
      if (iv.t1 <= from || iv.t1 > to) return;
      mm += iv.mm;
      if (iv.wet) { ms += iv.t1 - Math.max(iv.t0, from); if (first === null) first = iv.t0; last = iv.t1; }
    });
    return { mm: Math.round(mm * 10) / 10, ms, first, last };
  }

  // Última lluvia: ratos con lluvia separados por menos de 6 h cuentan como una sola.
  function lastRainEvent() {
    const wet = rainIntervals().filter(iv => iv.wet);
    if (!wet.length) return null;
    let start = wet.length - 1;
    while (start > 0 && wet[start].t0 - wet[start - 1].t1 < RAIN_GAP_MS) start--;
    const from = Math.max(wet[start].t0, rainRows[0].t);
    const r = rainBetween(from - 1, Date.now() + 60000);
    return { from, to: wet[wet.length - 1].t1, mm: r.mm, ms: r.ms };
  }

  const midnight = (d) => { // 00:00 de Córdoba (UTC-3, sin horario de verano)
    return new Date(dayKey(d) + 'T00:00:00-03:00').getTime();
  };
  const dayWord = (t) => {
    const k = dayKey(new Date(t));
    if (k === dayKey(new Date())) return 'hoy';
    if (k === dayKey(new Date(Date.now() - 86400000))) return 'ayer';
    return new Date(t).toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long' });
  };
  const when = (t) => dayWord(t) + ' ' + timeLabel(new Date(t));
  const durLabel = (ms) => {
    const min = Math.round(ms / 600000) * 10; // a 10 minutos, que es lo que mide el historial
    if (min < 10) return 'menos de 10 min';
    const h = Math.floor(min / 60), m = min % 60;
    return (h ? h + ' h' : '') + (h && m ? ' ' : '') + (m ? m + ' min' : '');
  };

  // Qué lluvia se muestra ahora: { mode, label, mm, ms, from, to, chartFrom }
  function rainView(r) {
    const now = Date.now();
    if (rainMode === 'desde' && rainFrom && rainRows.length) {
      const x = rainBetween(rainFrom.getTime(), now + 60000);
      return { mode: 'desde', label: 'Lluvia desde ' + when(rainFrom.getTime()), mm: x.mm, ms: x.ms,
        from: rainFrom.getTime(), to: now, chartFrom: rainFrom.getTime() };
    }
    if (rainMode === '24h' && rainRows.length) {
      const f = now - 24 * 3600 * 1000;
      const x = rainBetween(f, now + 60000);
      return { mode: '24h', label: 'Lluvia últimas 24 h', mm: x.mm, ms: x.ms, from: f, to: now, chartFrom: f };
    }
    if (rainMode === 'auto' && rainRows.length) {
      const ev = lastRainEvent();
      // Solo si la lluvia arrancó antes de hoy y terminó hace menos de 24 h; si no, "hoy" ya dice lo mismo.
      if (ev && ev.from < midnight(new Date()) && now - ev.to < 24 * 3600 * 1000) {
        return { mode: 'auto', label: 'Última lluvia', mm: ev.mm, ms: ev.ms, from: ev.from, to: ev.to, chartFrom: ev.from };
      }
    }
    const m0 = midnight(new Date());
    const x = rainRows.length ? rainBetween(m0, now + 60000) : { ms: 0 };
    return { mode: 'hoy', label: 'Lluvia hoy', mm: r ? r.rain_daily_mm : null, ms: x.ms, from: m0, to: now, chartFrom: m0 };
  }

  function rainLine1(r) {
    const v = rainView(r);
    const raining = Number(r.rain_rate_mmh) > 0;
    if (raining) return 'Lloviendo a ' + b(fmt(r.rain_rate_mmh, 1) + ' mm/h') + (v.ms ? sep + 'Lleva ' + b(durLabel(v.ms)) : '');
    if (!(Number(v.mm) > 0)) return 'Sin lluvia';
    return 'Llovió ' + b(durLabel(v.ms)) + (v.mode === 'hoy' ? sep + 'Ya no llueve' : '');
  }
  function rainLine2(r) {
    const v = rainView(r);
    if (v.mode === 'auto') return 'De ' + b(when(v.from)) + ' a ' + b(when(v.to));
    if (v.mode === 'desde') return 'Hasta ' + b(when(v.to));
    if (v.mode === '24h') return 'Desde ' + b(when(v.from)) + ' hasta ahora';
    return 'Este mes ' + b(fmt(yearRain ? yearRain.month : r.rain_monthly_mm, 1) + ' mm');
  }

  // Puntos de lluvia acumulada desde el inicio del rango, para el gráfico.
  function rainCurve(v) {
    const pts = [];
    let acc = 0;
    const from = v.chartFrom;
    const start = rainRows.filter(x => x.t <= from).pop();
    pts.push({ observed_at: new Date(start ? from : (rainRows[0] || { t: from }).t).toISOString(), acum: 0 });
    rainIntervals().forEach(iv => {
      if (iv.t1 <= from) return;
      acc += iv.mm;
      pts.push({ observed_at: new Date(iv.t1).toISOString(), acum: Math.round(acc * 10) / 10 });
    });
    return pts;
  }

  // Cuadro para elegir qué lluvia mostrar y compartir.
  const rainDlg = document.createElement('dialog');
  rainDlg.className = 'info rain-dlg';
  document.body.appendChild(rainDlg);
  rainDlg.addEventListener('click', (e) => {
    if (e.target === rainDlg || e.target.closest('.info-close')) { rainDlg.close(); return; }
    const opt = e.target.closest('[data-rmode]');
    if (opt) {
      setRainMode(opt.dataset.rmode);
      if (opt.dataset.rmode !== 'desde') rainDlg.close();
      else fillRainDialog();
    }
    const day = e.target.closest('[data-rday]');
    if (day) { rainDlg.dataset.day = day.dataset.rday; applyFromInputs(); }
  });
  rainDlg.addEventListener('input', (e) => { if (e.target.id === 'rain-hour') applyFromInputs(); });

  function setRainMode(mode) {
    rainMode = mode;
    if (mode === 'desde' && !rainFrom) {
      // Por defecto: desde que empezó la última lluvia, o ayer a las 20.
      const ev = rainRows.length ? lastRainEvent() : null;
      rainFrom = new Date(ev ? Math.floor(ev.from / 1800000) * 1800000 : midnight(new Date()) - 4 * 3600000);
    }
    if (mode !== 'desde') { try { localStorage.setItem('climaLluviaModo', mode); } catch (e) { /* nada */ } }
    render();
  }

  function applyFromInputs() {
    const hour = (rainDlg.querySelector('#rain-hour') || {}).value || '20:00';
    const base = rainDlg.dataset.day === 'hoy' ? new Date() : new Date(Date.now() - 86400000);
    const t = new Date(dayKey(base) + 'T' + hour + ':00-03:00');
    if (!isNaN(t)) { rainFrom = t; rainMode = 'desde'; render(); fillRainDialog(true); }
  }

  function fillRainDialog(keepInputs) {
    const now = Date.now();
    const ev = lastRainEvent();
    const hoy = rainBetween(midnight(new Date()), now + 60000);
    const d24 = rainBetween(now - 24 * 3600 * 1000, now + 60000);
    const last = readings[readings.length - 1];
    const opt = (mode, title, desc) => '<button type="button" class="rain-opt' + (rainMode === mode ? ' on' : '') +
      '" data-rmode="' + mode + '"><span class="ro-t">' + title + '</span><span class="ro-d">' + desc + '</span></button>';
    if (keepInputs) {
      const d = rainDlg.querySelector('.rain-sum');
      if (d) d.innerHTML = sumHtml();
      return;
    }
    const fromDay = rainFrom && dayKey(rainFrom) === dayKey(new Date()) ? 'hoy' : 'ayer';
    rainDlg.dataset.day = fromDay;
    const hourVal = rainFrom ? timeLabel(rainFrom) : '20:00';
    rainDlg.innerHTML = '<button type="button" class="info-close" aria-label="Cerrar">×</button>' +
      '<h2>¿Qué lluvia mostrar?</h2>' +
      opt('auto', 'Última lluvia', ev
        ? b(fmt(ev.mm, 1) + ' mm') + ' de ' + when(ev.from) + ' a ' + when(ev.to) + '. Junta lo que llovió con cortes de menos de 6 h, aunque pase la medianoche.'
        : 'No llovió en los últimos 3 días.') +
      opt('24h', 'Últimas 24 horas', b(fmt(d24.mm, 1) + ' mm') + ' desde ' + when(now - 24 * 3600 * 1000) + ' hasta ahora.') +
      opt('hoy', 'Hoy', b(fmt(last ? last.rain_daily_mm : hoy.mm, 1) + ' mm') + ' desde las 00:00, como cuenta la estación.') +
      opt('desde', 'Desde una hora', 'Elegí desde cuándo sumar, hasta ahora.') +
      (rainMode === 'desde'
        ? '<div class="rain-from"><div class="rain-days">' +
          ['ayer', 'hoy'].map(d => '<button type="button" data-rday="' + d + '" class="' + (fromDay === d ? 'on' : '') + '">' + (d === 'ayer' ? 'Ayer' : 'Hoy') + '</button>').join('') +
          '</div><input type="time" id="rain-hour" step="1800" value="' + hourVal + '"></div><p class="rain-sum">' + sumHtml() + '</p>'
        : '') +
      '<p class="fc-note">Lo que elijas se ve en la tarjeta y en la imagen que compartís. "Última lluvia" se usa solo cuando la lluvia empezó antes de hoy; si no, se muestra la de hoy.</p>';
  }
  function sumHtml() {
    const v = rainView(readings[readings.length - 1]);
    return v.mode === 'desde' ? b(fmt(v.mm, 1) + ' mm') + ' · llovió ' + durLabel(v.ms) : '';
  }

  function openRainDialog() { fillRainDialog(); rainDlg.showModal(); }

  // ---------- Métricas ----------
  // Cada una sabe mostrarse como dato principal (hero) y como tarjeta.
  const METRICS = [
    {
      key: 'temperatura', label: 'Temperatura', unit: '°', deg: true, col: 'temp_c', dec: 1,
      tileSub: (r) => 'Sensación ' + fmt(r.feels_like_c, 1) + '°',
      line1: (r) => 'Sensación ' + b(fmt(r.feels_like_c, 1) + '°'),
      line2: () => minMax('temp_c', 1, '°'),
    },
    {
      key: 'lluvia', label: 'Lluvia hoy', unit: 'mm', col: 'rain_daily_mm', dec: 1,
      // Según lo elegido: última lluvia (aunque cruce la medianoche), hoy o desde una hora.
      labelOf: (r) => rainView(r).label,
      value: (r) => rainView(r).mm,
      tileSub: (r) => Number(r.rain_rate_mmh) > 0 ? 'Lloviendo · ' + fmt(r.rain_rate_mmh, 1) + ' mm/h'
        : (Number(rainView(r).mm) > 0 ? 'Llovió ' + durLabel(rainView(r).ms) : 'Sin lluvia'),
      line1: rainLine1,
      line2: rainLine2,
    },
    {
      key: 'humedad', label: 'Humedad', unit: '%', col: 'humidity', dec: 0,
      tileSub: (r) => 'Punto de rocío ' + fmt(r.dew_point_c, 1) + '°',
      line1: (r) => 'Punto de rocío ' + b(fmt(r.dew_point_c, 1) + '°'),
      line2: () => minMax('humidity', 0, '%'),
    },
    {
      key: 'viento', label: 'Viento', unit: 'km/h', col: 'wind_kmh', dec: 0,
      tileSub: (r) => [cardinal(r.wind_dir), isNum(r.gust_kmh) ? 'ráfagas ' + fmt(r.gust_kmh) : ''].filter(Boolean).join(' · '),
      line1: (r) => isNum(r.wind_dir) ? 'Del ' + b(cardinal(r.wind_dir)) + ' (' + fmt(r.wind_dir) + '°)' : '&nbsp;',
      line2: (r) => {
        const g = todayRange('gust_kmh');
        return 'Ráfagas ' + b(fmt(r.gust_kmh) + ' km/h') + (g ? sep + 'Máx hoy ' + b(fmt(g.max) + ' km/h') : '');
      },
    },
    {
      key: 'presion', label: 'Presión', unit: 'hPa', col: 'pressure_hpa', dec: 0,
      tileSub: () => pressureTrend(),
      line1: () => pressureTrend() || '&nbsp;',
      line2: () => minMax('pressure_hpa', 1, ''),
    },
    {
      key: 'uv', label: 'Índice UV', unit: '', col: 'uvi', dec: 0,
      tileSub: (r) => uvLabel(r.uvi),
      line1: (r) => uvLabel(r.uvi) ? 'Nivel ' + b(uvLabel(r.uvi).toLowerCase()) : '&nbsp;',
      line2: (r) => {
        const u = todayRange('uvi');
        return 'Radiación ' + b(fmt(r.solar_wm2) + ' W/m²') + (u ? sep + 'Máx hoy ' + b(fmt(u.max)) : '');
      },
    },
    {
      key: 'anual', label: 'Lluvia anual', unit: 'mm', dec: 0, yearly: true,
      value: (r) => yearRain ? yearRain.total : r.rain_yearly_mm,
      tileSub: () => yearRain ? yearRain.days + (yearRain.days === 1 ? ' día con lluvia' : ' días con lluvia') : '',
      line1: () => yearRain ? b(yearRain.days) + (yearRain.days === 1 ? ' día con lluvia' : ' días con lluvia') : '&nbsp;',
      line2: () => yearRain ? 'Este mes ' + b(fmt(yearRain.month, 1) + ' mm') : '&nbsp;',
    },
  ];
  const byKey = Object.fromEntries(METRICS.map(m => [m.key, m]));
  const valueOf = (m, r) => m.value ? m.value(r) : r[m.col];

  let selected = byKey[location.hash.slice(1)] ? location.hash.slice(1) : 'temperatura';

  function select(key) {
    selected = key;
    tcP = 0; tcHover = null;
    history.replaceState(null, '', key === 'temperatura' ? location.pathname + location.search : '#' + key);
    render();
  }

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

    const m = byKey[selected];
    const mainText = fmt(valueOf(m, last), m.heroDec ?? m.dec);
    const hl = $('h-label');
    hl.textContent = m.labelOf ? m.labelOf(last) : m.label;
    // En lluvia, el título se toca para elegir qué lluvia mostrar (la flechita no sale en la imagen).
    const pick = m.key === 'lluvia';
    hl.classList.toggle('pick', pick);
    if (pick) {
      hl.insertAdjacentHTML('beforeend', '<span class="pick-caret no-captura" aria-hidden="true"></span>');
      hl.setAttribute('role', 'button'); hl.tabIndex = 0;
      hl.setAttribute('aria-label', 'Elegir qué lluvia mostrar');
    } else { hl.removeAttribute('role'); hl.removeAttribute('tabindex'); hl.removeAttribute('aria-label'); }
    $('v-main').textContent = mainText;
    const unit = $('v-unit');
    unit.textContent = m.unit;
    unit.className = 'unit' + (m.deg ? ' deg' : '');
    const main = $('v-main').parentElement;
    const len = mainText.length + (m.deg ? 0 : Math.ceil(m.unit.length / 2));
    main.classList.toggle('mid', len >= 5 && len < 7);
    main.classList.toggle('small', len >= 7);
    applyWeather();
    renderForecast();
    $('v-line1').innerHTML = m.line1(last);
    $('v-line2').innerHTML = m.line2(last);

    // Tarjetas: todas menos la seleccionada, en orden fijo.
    $('grid').innerHTML = METRICS.filter(x => x.key !== selected).map(x =>
      '<button type="button" class="tile" data-key="' + x.key + '" aria-label="Ver ' + x.label + ' como dato principal">' +
      '<div class="t-label">' + (x.labelOf ? x.labelOf(last) : x.label) + '</div>' +
      '<div class="t-val"><span>' + fmt(valueOf(x, last), x.dec) + '</span>' +
      (x.unit ? '<small>' + x.unit + '</small>' : '') + '</div>' +
      '<div class="t-sub">' + (x.tileSub(last) || '&nbsp;') + '</div></button>'
    ).join('');

    if (m.yearly) {
      $('chart-title').textContent = 'Lluvia por mes · ' + dayKey(now).slice(0, 4);
      renderMonthBars();
    } else if (m.key === 'lluvia' && rainRows.length) {
      const v = rainView(last);
      $('chart-title').textContent = 'Lluvia acumulada · ' + (v.mode === 'hoy' ? 'desde las 00:00' : v.mode === '24h' ? 'últimas 24 h' : 'desde ' + when(v.chartFrom));
      renderLine(m, rainCurve(v), 'acum');
    } else if (m.key === 'temperatura') {
      renderTemp(m);
    } else {
      $('chart-title').textContent = m.label + ' · últimas 24 h';
      renderLine(m);
    }
  }

  $('h-label').addEventListener('click', () => { if (selected === 'lluvia') openRainDialog(); });
  $('h-label').addEventListener('keydown', (e) => {
    if (selected === 'lluvia' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openRainDialog(); }
  });

  $('grid').addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (t) select(t.dataset.key);
  });

  // Línea única de la métrica elegida, con mín/máx rotulados y tooltip.
  function renderLine(m, source, column) {
    const wrap = $('chart');
    wrap.classList.remove('tc-on');
    const col = column || m.col;
    const pts = (source || readings).filter(r => isNum(r[col]));
    if (pts.length < 2) { wrap.innerHTML = ''; return; }
    const W = 912, H = 260, PAD_T = 44, PAD_B = 44;
    const u = m.deg ? '°' : (m.unit ? ' ' + m.unit : '');
    const dec = m.key === 'presion' ? 1 : m.dec;
    const t0 = new Date(pts[0].observed_at).getTime();
    const t1 = new Date(pts[pts.length - 1].observed_at).getTime();
    const vals = pts.map(p => Number(p[col]));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const minSpan = m.key === 'lluvia' || m.key === 'uv' ? 1 : 2;
    if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; }
    const x = (t) => ((t - t0) / Math.max(1, t1 - t0)) * W;
    const y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
    const xy = pts.map(p => [x(new Date(p.observed_at).getTime()), y(Number(p[col]))]);
    const line = xy.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const area = line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';

    const iMax = vals.indexOf(Math.max(...vals));
    const iMin = vals.indexOf(Math.min(...vals));
    const label = (i, above) => {
      const [px, py] = xy[i];
      const anchor = px < 60 ? 'start' : (px > W - 60 ? 'end' : 'middle');
      return '<circle cx="' + px + '" cy="' + py + '" r="8" fill="#7cc4ec" stroke="#0c1820" stroke-width="4"/>' +
        '<text x="' + px + '" y="' + (above ? py - 20 : py + 40) + '" text-anchor="' + anchor + '" fill="#f2f6f8" font-size="28" font-family="IBM Plex Mono, monospace">' + fmt(vals[i], dec) + u + '</text>';
    };

    wrap.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + m.label + ' de las últimas 24 horas, entre ' + fmt(vals[iMin], dec) + ' y ' + fmt(vals[iMax], dec) + u + '">' +
      '<defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4ec" stop-opacity=".28"/><stop offset="1" stop-color="#7cc4ec" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" y1="' + H + '" x2="' + W + '" y2="' + H + '" stroke="rgba(255,255,255,.12)" stroke-width="2"/>' +
      '<path d="' + area + '" fill="url(#tg)"/>' +
      '<path d="' + line + '" fill="none" stroke="#7cc4ec" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>' +
      label(iMax, true) + (iMin !== iMax && vals[iMin] !== vals[iMax] ? label(iMin, false) : '') +
      '<line class="xh" x1="0" x2="0" y1="0" y2="' + H + '" stroke="rgba(255,255,255,.4)" stroke-width="2" visibility="hidden"/>' +
      '</svg><div class="tip" hidden></div>';

    const svg = wrap.querySelector('svg');
    const xh = wrap.querySelector('.xh');
    const tip = wrap.querySelector('.tip');
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      let best = 0;
      xy.forEach((q, i) => { if (Math.abs(q[0] / W - fx) < Math.abs(xy[best][0] / W - fx)) best = i; });
      xh.setAttribute('x1', xy[best][0]); xh.setAttribute('x2', xy[best][0]);
      xh.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.style.left = (xy[best][0] / W * 100) + '%';
      tip.textContent = timeLabel(new Date(pts[best].observed_at)) + ' · ' + fmt(vals[best], dec) + u;
    });
    svg.addEventListener('pointerleave', () => { xh.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  }

  // ---------- Temperatura: últimas 24 h ↔ próximas 24 h ----------
  // Deslizando sobre el gráfico se corre hacia el pronóstico por hora (Open-Meteo, el mismo de la
  // tarjeta Pronóstico extendido). Mantener apretado medio segundo y arrastrar muestra el marcador.
  const DAY_MS = 864e5;
  let om = null; // pronóstico por hora: { t: [ms], temp: [], prob: [] }
  function setHourly(f) {
    if (!f || !f.t || !f.temp) return;
    const off = (f.offset || 0) * 1000;
    om = { t: f.t.map(s => Date.parse(s + ':00Z') - off), temp: f.temp, prob: f.prob || [], rain: f.rain || [], code: f.code || [] };
  }
  async function loadHourly() {
    // Al toque, lo que haya guardado la tarjeta de pronóstico (si es de esta estación y reciente).
    if (!om) {
      try {
        const c = JSON.parse(localStorage.getItem('climaPronostico') || 'null');
        if (c && c.fc && c.key === (STATION || '') && Date.now() - c.at < 3 * 3600e3) { setHourly(c.fc); render(); }
      } catch (e) { /* nada */ }
    }
    try {
      let q = client.from('stations').select('lat, lon');
      q = STATION ? q.eq('id', STATION) : q.eq('builtin', true);
      const { data } = await q.maybeSingle();
      const lat = data && isNum(data.lat) ? +data.lat : LAT;
      const lon = data && isNum(data.lon) ? +data.lon : LON;
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
        '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code&forecast_days=3&timezone=auto');
      if (!r.ok) throw new Error('forecast ' + r.status);
      const j = await r.json();
      setHourly({ t: j.hourly.time, temp: j.hourly.temperature_2m, prob: j.hourly.precipitation_probability,
        rain: j.hourly.precipitation, code: j.hourly.weather_code, offset: j.utc_offset_seconds });
    } catch (e) { /* sin pronóstico: el gráfico queda como siempre */ }
    omTried = true;
    render();
  }

  let tc = null;      // { m, past: [{t, v}], fut: [{t, v, p, h}], t0, t1 }
  let tcP = 0;        // 0 = últimas 24 h, 1 = próximas 24 h (valores intermedios mientras se mueve)
  let tcHover = null; // instante marcado con el dedo
  let tcAnim = 0, tcGesture = null;
  const TC_W = 912, TC_H = 260, TC_PT = 44, TC_PB = 44;

  function renderTemp(m) {
    const past = readings.filter(r => isNum(r.temp_c)).map(r => ({ t: Date.parse(r.observed_at), v: Number(r.temp_c) }));
    if (past.length < 2) { tc = null; renderLine(m); return; }
    const t0 = past[0].t, t1 = past[past.length - 1].t;
    const fut = [];
    if (om) {
      for (let i = 0; i < om.t.length; i++) {
        const t = om.t[i];
        if (!isNum(om.temp[i]) || t > t1 + DAY_MS + 3600e3) continue;
        // El primer punto, en "Ahora", interpolado entre las dos horas que lo rodean.
        if (t > t1 && !fut.length && i > 0 && isNum(om.temp[i - 1])) {
          const f = (t1 - om.t[i - 1]) / (t - om.t[i - 1]);
          fut.push({ t: t1, v: om.temp[i - 1] + (om.temp[i] - om.temp[i - 1]) * f, p: null, h: false });
        }
        if (t > t1) fut.push({ t, v: Number(om.temp[i]), p: isNum(om.prob[i]) ? Number(om.prob[i]) : null, h: true });
      }
    }
    tc = { m, past, fut: fut.length >= 3 ? fut : [], t0, t1 };
    if (!tc.fut.length) tcP = 0;
    const wrap = $('chart');
    if (!wrap.querySelector('svg.tc')) {
      wrap.innerHTML = '<svg class="tc" viewBox="0 0 ' + TC_W + ' ' + TC_H + '" preserveAspectRatio="none" role="img"></svg>' +
        '<div class="tip" hidden></div>' +
        '<div class="chart-dots no-captura" hidden><button type="button" data-p="0" aria-label="Ver las últimas 24 horas"></button>' +
        '<button type="button" data-p="1" aria-label="Ver el pronóstico de las próximas 24 horas"></button></div>';
    }
    wrap.classList.add('tc-on');
    drawTemp();
  }

  function drawTemp() {
    const wrap = $('chart');
    const svg = wrap.querySelector('svg.tc');
    if (!tc || !svg) return;
    const { m, past, fut, t0, t1 } = tc;
    const W = TC_W, H = TC_H;
    const p = tcP, q = Math.min(1, Math.max(0, p));
    const mix = (a, b) => a + (b - a) * q;
    // Ventana visible: de [t0, t1] (lo registrado) a [t1, t1 + 24 h] (pronóstico).
    const span = mix(t1 - t0, DAY_MS);
    const ws = t0 + (t1 - t0) * p;
    const x = (t) => (t - ws) / span * W;
    const range = (vals) => {
      let lo = Math.min(...vals), hi = Math.max(...vals);
      if (hi - lo < 2) { const c = (hi + lo) / 2; lo = c - 1; hi = c + 1; }
      return [lo, hi];
    };
    const A = range(past.map(d => d.v));
    const B = fut.length ? range(fut.filter(d => d.t <= t1 + DAY_MS).map(d => d.v).concat(past[past.length - 1].v)) : A;
    const lo = mix(A[0], B[0]), hi = mix(A[1], B[1]);
    const y = (v) => TC_PT + (1 - (v - lo) / (hi - lo)) * (H - TC_PT - TC_PB);
    const path = (arr) => arr.map((d, i) => (i ? 'L' : 'M') + x(d.t).toFixed(1) + ' ' + y(d.v).toFixed(1)).join(' ');
    const areaOf = (arr, line) => line + ' L' + x(arr[arr.length - 1].t).toFixed(1) + ' ' + H + ' L' + x(arr[0].t).toFixed(1) + ' ' + H + ' Z';
    const mono = 'font-family="IBM Plex Mono, monospace"';
    const label = (d, above, color, opacity, extra) => {
      const px = x(d.t), py = y(d.v);
      if (opacity <= 0.01 || px < -30 || px > W + 30) return '';
      const anchor = px < 60 ? 'start' : (px > W - 60 ? 'end' : 'middle');
      return '<g opacity="' + opacity.toFixed(2) + '"><circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="8" fill="' + color + '" stroke="#0c1820" stroke-width="4"/>' +
        '<text x="' + px.toFixed(1) + '" y="' + (above ? py - 20 : py + 40).toFixed(1) + '" text-anchor="' + anchor + '" fill="#f2f6f8" font-size="28" ' + mono + '>' + extra + '</text></g>';
    };
    const u = '°';
    let s = '<defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4ec" stop-opacity=".28"/><stop offset="1" stop-color="#7cc4ec" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="tgf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc94a" stop-opacity=".16"/><stop offset="1" stop-color="#ffc94a" stop-opacity="0"/></linearGradient>' +
      '<clipPath id="tclip"><rect x="0" y="-60" width="' + W + '" height="' + (H + 120) + '"/></clipPath></defs>' +
      '<line x1="0" y1="' + H + '" x2="' + W + '" y2="' + H + '" stroke="rgba(255,255,255,.12)" stroke-width="2"/>';
    // Lo registrado.
    const pl = path(past);
    s += '<g clip-path="url(#tclip)"><path d="' + areaOf(past, pl) + '" fill="url(#tg)"/>' +
      '<path d="' + pl + '" fill="none" stroke="#7cc4ec" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>';
    // El pronóstico: probabilidad de lluvia abajo, línea amarilla con un punto por hora.
    if (fut.length && p > 0.005) {
      fut.forEach(d => {
        if (!d.h || !(d.p >= 10) || d.t - t1 < 2.5 * 3600e3) return; // que no tape "Ahora"
        const bw = W / 24 * 0.55, bh = d.p / 100 * 46;
        s += '<rect x="' + (x(d.t) - bw / 2).toFixed(1) + '" y="' + (H - bh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="4" fill="rgba(124,196,236,' + (d.p >= 40 ? '.45' : '.22') + ')"/>';
      });
      const fl = path(fut);
      s += '<path d="' + areaOf(fut, fl) + '" fill="url(#tgf)"/>' +
        '<path d="' + fl + '" fill="none" stroke="#ffc94a" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>';
      fut.forEach(d => { if (d.h) s += '<circle cx="' + x(d.t).toFixed(1) + '" cy="' + y(d.v).toFixed(1) + '" r="5" fill="#ffc94a"/>'; });
    }
    s += '</g>';
    // Rayita de "Ahora".
    if (fut.length && p > 0.005) {
      const nx = x(t1), op = Math.min(1, q * 3).toFixed(2);
      s += '<g opacity="' + op + '"><line x1="' + nx.toFixed(1) + '" x2="' + nx.toFixed(1) + '" y1="6" y2="' + H + '" stroke="rgba(255,255,255,.45)" stroke-width="2" stroke-dasharray="6 8"/>' +
        '<text x="' + (nx + 10).toFixed(1) + '" y="' + (H - 12) + '" fill="rgba(242,246,248,.7)" font-size="24" ' + mono + '>Ahora</text></g>';
    }
    // Máxima y mínima: de lo registrado y del pronóstico, cada una según qué parte se ve.
    const ext = (arr) => {
      let iMax = 0, iMin = 0;
      arr.forEach((d, i) => { if (d.v > arr[iMax].v) iMax = i; if (d.v < arr[iMin].v) iMin = i; });
      return [arr[iMax], arr[iMin]];
    };
    const [pMax, pMin] = ext(past);
    const dec = m.dec;
    s += label(pMax, true, '#7cc4ec', 1 - q, fmt(pMax.v, dec) + u);
    if (pMin !== pMax && pMin.v !== pMax.v) s += label(pMin, false, '#7cc4ec', 1 - q, fmt(pMin.v, dec) + u);
    if (fut.length) {
      const hrs = fut.filter(d => d.h && d.t <= t1 + DAY_MS);
      if (hrs.length) {
        const [fMax, fMin] = ext(hrs);
        const hh = (d) => ' <tspan font-size="22" fill="rgba(242,246,248,.6)">' + hourOf(d.t) + ' h</tspan>';
        s += label(fMax, true, '#ffc94a', q, fmt(fMax.v) + u + hh(fMax));
        if (fMin !== fMax && fMin.v !== fMax.v) s += label(fMin, false, '#ffc94a', q, fmt(fMin.v) + u + hh(fMin));
      }
    }
    // Marcador.
    const tip = wrap.querySelector('.tip');
    const hv = tcHover && nearest(tcHover);
    if (hv) {
      const hx = x(hv.t);
      s += '<line x1="' + hx.toFixed(1) + '" x2="' + hx.toFixed(1) + '" y1="0" y2="' + H + '" stroke="rgba(255,255,255,.4)" stroke-width="2"/>' +
        '<circle cx="' + hx.toFixed(1) + '" cy="' + y(hv.v).toFixed(1) + '" r="7" fill="' + (hv.fc ? '#ffc94a' : '#7cc4ec') + '" stroke="#0c1820" stroke-width="3"/>';
      tip.hidden = false;
      tip.style.left = Math.min(100, Math.max(0, hx / W * 100)) + '%';
      tip.textContent = hv.fc
        ? hourOf(hv.t) + ' h · ' + fmt(hv.v) + u + (isNum(hv.p) ? ' · lluvia ' + hv.p + '%' : '')
        : timeLabel(new Date(hv.t)) + ' · ' + fmt(hv.v, dec) + u;
    } else tip.hidden = true;
    svg.innerHTML = s;
    const future = q > 0.5;
    svg.setAttribute('aria-label', future
      ? 'Pronóstico de temperatura de las próximas 24 horas'
      : m.label + ' de las últimas 24 horas, entre ' + fmt(pMin.v, dec) + ' y ' + fmt(pMax.v, dec) + u);
    const title = m.label + ' · ' + (future ? 'próximas 24 h' : 'últimas 24 h');
    if ($('chart-title').textContent !== title) $('chart-title').textContent = title;
    const dots = wrap.querySelector('.chart-dots');
    dots.hidden = !fut.length;
    dots.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', (i === 1) === future));

    // Punto más cercano al instante marcado, entre lo registrado y las horas del pronóstico visibles.
    function nearest(t) {
      let best = null;
      const consider = (d, isFc) => {
        const px = x(d.t);
        if (px < -1 || px > W + 1) return;
        if (!best || Math.abs(d.t - t) < Math.abs(best.t - t)) best = { t: d.t, v: d.v, p: d.p, fc: isFc };
      };
      past.forEach(d => consider(d, false));
      if (p > 0.005) fut.forEach(d => { if (d.h) consider(d, true); });
      return best;
    }
  }
  const hourOf = (t) => Number(new Date(t).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).slice(0, 2));

  // Instante (ms) bajo el dedo, según la ventana que se ve ahora.
  function timeAt(clientX) {
    const svg = $('chart').querySelector('svg.tc');
    const r = svg.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const q = Math.min(1, Math.max(0, tcP));
    const span = (tc.t1 - tc.t0) + (DAY_MS - (tc.t1 - tc.t0)) * q;
    return tc.t0 + (tc.t1 - tc.t0) * tcP + fx * span;
  }
  function scrubAt(clientX) { tcHover = timeAt(clientX); drawTemp(); }
  function hideScrub() { if (tcHover != null) { tcHover = null; drawTemp(); } }

  function animateTo(target) {
    cancelAnimationFrame(tcAnim);
    const from = tcP, d0 = performance.now();
    const dur = Math.max(180, 420 * Math.abs(target - from));
    const step = (now) => {
      const k = Math.min(1, (now - d0) / dur);
      const e = 1 - Math.pow(1 - k, 3); // sale rápido y frena suave
      tcP = from + (target - from) * e;
      drawTemp();
      if (k < 1) tcAnim = requestAnimationFrame(step);
    };
    tcAnim = requestAnimationFrame(step);
  }

  (function chartGestures() {
    const box = $('chart');
    const active = () => tc && selected === 'temperatura' && box.querySelector('svg.tc');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.chart-dots button');
      if (b && active()) { hideScrub(); animateTo(Number(b.dataset.p)); }
    });
    box.addEventListener('contextmenu', (e) => { if (active()) e.preventDefault(); });
    box.addEventListener('pointerdown', (e) => {
      if (!active() || e.button !== 0 || e.target.closest('.chart-dots')) return;
      cancelAnimationFrame(tcAnim);
      const g = tcGesture = { id: e.pointerId, x0: e.clientX, y0: e.clientY, p0: tcP, mode: 'wait', lx: e.clientX, lt: performance.now(), vx: 0, mouse: e.pointerType === 'mouse' };
      g.timer = setTimeout(() => {
        if (tcGesture !== g || g.mode !== 'wait') return;
        g.mode = 'scrub';
        try { box.setPointerCapture(g.id); } catch (err) { /* nada */ }
        if (navigator.vibrate) navigator.vibrate(8);
        scrubAt(g.lx);
      }, 450);
    });
    box.addEventListener('pointermove', (e) => {
      if (!active()) return;
      const g = tcGesture;
      if (!g) { if (e.pointerType === 'mouse') scrubAt(e.clientX); return; } // mouse sin apretar: marcador
      if (e.pointerId !== g.id) return;
      const now = performance.now(), dt = now - g.lt;
      if (dt > 0) g.vx = 0.7 * ((e.clientX - g.lx) / dt) + 0.3 * g.vx;
      g.lx = e.clientX; g.lt = now;
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (g.mode === 'wait') {
        if (Math.hypot(dx, dy) < 10) return;
        clearTimeout(g.timer);
        if (Math.abs(dx) < Math.abs(dy)) { g.mode = 'none'; return; }
        // Sin pronóstico, el arrastre muestra el marcador como siempre.
        g.mode = tc.fut.length ? 'pan' : 'scrub';
        try { box.setPointerCapture(g.id); } catch (err) { /* nada */ }
        if (g.mode === 'pan') { tcHover = null; box.classList.add('moving'); }
      }
      if (g.mode === 'pan') {
        const w = box.getBoundingClientRect().width;
        let p = g.p0 - dx / w;
        if (p < 0) p /= 4; else if (p > 1) p = 1 + (p - 1) / 4; // resistencia en los bordes
        tcP = p;
        drawTemp();
      } else if (g.mode === 'scrub') scrubAt(e.clientX);
    });
    const end = (e, cancel) => {
      const g = tcGesture;
      if (!g || e.pointerId !== g.id) return;
      tcGesture = null;
      clearTimeout(g.timer);
      box.classList.remove('moving');
      if (g.mode === 'pan') {
        const dx = e.clientX - g.x0;
        let target = Math.round(Math.min(1, Math.max(0, g.p0)));
        if (!cancel && (Math.abs(dx) > 40 || Math.abs(g.vx) > 0.3)) target = (Math.abs(g.vx) > 0.3 ? g.vx : dx) < 0 ? 1 : 0;
        animateTo(target);
      } else if (g.mode === 'scrub' && !g.mouse) hideScrub();
    };
    box.addEventListener('pointerup', (e) => end(e, false));
    box.addEventListener('pointercancel', (e) => end(e, true));
    box.addEventListener('pointerleave', (e) => { if (!tcGesture && e.pointerType === 'mouse' && active()) hideScrub(); });
    // Mientras se usa el marcador, el dedo no mueve la página.
    box.addEventListener('touchmove', (e) => {
      if (tcGesture && (tcGesture.mode === 'scrub' || tcGesture.mode === 'pan') && e.cancelable) e.preventDefault();
    }, { passive: false });
  })();

  // Barras de lluvia por mes del año en curso (desde el histórico).
  function renderMonthBars() {
    const wrap = $('chart');
    wrap.classList.remove('tc-on');
    if (!yearRain) { wrap.innerHTML = ''; return; }
    const W = 912, H = 260, PAD_T = 40, PAD_B = 36, GAP = 14;
    const max = Math.max(1, ...yearRain.byMonth);
    const bw = (W - GAP * 11) / 12;
    const nowMonth = Number(dayKey(new Date()).slice(5, 7)) - 1;
    const bars = yearRain.byMonth.map((v, i) => {
      const h = (v / max) * (H - PAD_T - PAD_B);
      const x0 = i * (bw + GAP);
      const y0 = H - PAD_B - h;
      const r = Math.min(8, h / 2);
      const fill = i === nowMonth ? '#7cc4ec' : 'rgba(124,196,236,.55)';
      // Barra con las esquinas de arriba redondeadas y la base recta.
      const path = h > 0
        ? 'M' + x0 + ' ' + (H - PAD_B) + ' V' + (y0 + r) + ' Q' + x0 + ' ' + y0 + ' ' + (x0 + r) + ' ' + y0 +
          ' H' + (x0 + bw - r) + ' Q' + (x0 + bw) + ' ' + y0 + ' ' + (x0 + bw) + ' ' + (y0 + r) + ' V' + (H - PAD_B) + ' Z'
        : '';
      return (path ? '<path d="' + path + '" fill="' + fill + '"><title>' + fmt(v, 1) + ' mm</title></path>' : '') +
        (v > 0 ? '<text x="' + (x0 + bw / 2) + '" y="' + (y0 - 10) + '" text-anchor="middle" fill="#f2f6f8" font-size="24" font-family="IBM Plex Mono, monospace">' + fmt(v) + '</text>' : '') +
        '<text class="bar-label" x="' + (x0 + bw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + MONTHS[i] + '</text>';
    }).join('');
    wrap.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Lluvia por mes del año en curso">' +
      '<line x1="0" y1="' + (H - PAD_B) + '" x2="' + W + '" y2="' + (H - PAD_B) + '" stroke="rgba(255,255,255,.12)" stroke-width="2"/>' +
      bars + '</svg>';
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
  // Doble toque en la tarjeta en modo historia vuelve al panel normal.
  card.addEventListener('dblclick', () => { if (document.body.classList.contains('story')) setStory(false); });
  if (new URLSearchParams(location.search).has('historia')) setStory(true);

  const shareBtn = $('share-btn');
  shareBtn.addEventListener('click', async () => {
    shareBtn.disabled = true;
    setStatus('Generando imagen…');
    card.classList.add('quieta'); // sin animaciones en la imagen
    try {
      const blob = await window.htmlToImage.toBlob(card, {
        width: 1080, height: 1920, pixelRatio: 1,
        style: { transform: 'none', borderRadius: '0' },
        filter: (n) => !(n.classList && n.classList.contains('no-captura')),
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
      card.classList.remove('quieta');
      shareBtn.disabled = false;
    }
  });

  // ---------- Inicio ----------
  render();
  loadReadings();
  loadLatest();
  loadYearRain();
  loadRainRows();
  loadHourly();
  setTimeout(() => { if (!omTried) { omTried = true; render(); } }, 8000); // si Open-Meteo tarda, mientras tanto va la estación sola
  setInterval(loadHourly, 30 * 60 * 1000);   // pronóstico por hora: gráfico de temperatura y próximas 12 h
  setInterval(loadRainRows, 5 * 60 * 1000); // lluvia de 72 h para "última lluvia" y "desde"
  setInterval(render, 60 * 1000);           // refresca "hace cuánto"
  setInterval(loadLatest, 60 * 1000);       // lo último, por si se corta el tiempo real
  setInterval(loadReadings, 5 * 60 * 1000); // historial, ídem
})();
