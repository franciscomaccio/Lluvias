// Tarjeta "¿Qué conviene hoy?": si es buen momento para diez actividades, en dos grupos (En casa y Al aire
// libre). Las reglas están en conviene-reglas.js; acá se piden los datos y se dibuja.
// - Ahora y lluvia caída: la estación elegida en Configuración.
// - Lo que viene: pronóstico por hora de Open-Meteo para la zona de esa estación.
(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const HOME = { lat: -31.442, lon: -64.314 }; // si no se puede leer la estación
  const FRESH_MIN = 20;       // lecturas más viejas no cuentan como "ahora"
  const CACHE_KEY = 'climaConviene2';
  const CACHE_MAX = 6 * 3600e3; // un pronóstico más viejo ya no se usa
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const $ = (id) => document.getElementById(id);
  const elegida = () => { try { return localStorage.getItem('climaEstacion') || ''; } catch (e) { return ''; } };

  // ---------- Escalado de la tarjeta 1080×1920 ----------
  const stage = $('stage');
  const card = $('card');
  function fit() {
    const w = stage.getBoundingClientRect().width;
    card.style.transform = 'scale(' + (w / 1080) + ')';
  }
  new ResizeObserver(fit).observe(stage);

  const isNum = (v) => v !== null && v !== undefined && v !== '' && !isNaN(v);
  const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
  const mmTxt = (v) => v.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' mm';
  function setStatus(t) { $('status').textContent = t; }

  // ---------- Datos ----------
  let om = null;      // respuesta de Open-Meteo
  let omAt = 0;       // cuándo se pidió
  let key = elegida(); // estación a la que corresponden los datos
  let last = null;    // última lectura de la estación
  let filas = null;   // contador de lluvia de los últimos 3 días
  let retry = null;

  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && c.key === key && Date.now() - c.at < CACHE_MAX) { om = c.om; omAt = c.at; }
  } catch (e) { /* sin copia guardada */ }

  async function loadForecast() {
    clearTimeout(retry);
    const k = key;
    try {
      let q = client.from('stations').select('lat, lon');
      q = k ? q.eq('id', k) : q.eq('builtin', true);
      const { data } = await q.maybeSingle();
      const lat = data && isNum(data.lat) ? +data.lat : HOME.lat;
      const lon = data && isNum(data.lon) ? +data.lon : HOME.lon;
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
        '&hourly=temperature_2m,apparent_temperature,uv_index,cloud_cover,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,shortwave_radiation,is_day' +
        '&forecast_days=4&timezone=auto');
      if (!r.ok) throw new Error('forecast ' + r.status);
      const j = await r.json();
      if (k !== key) return; // se cambió de estación mientras tanto
      om = { hourly: j.hourly, utc_offset_seconds: j.utc_offset_seconds };
      omAt = Date.now();
      setStatus('');
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ key: k, at: omAt, om })); } catch (e) { /* lleno */ }
    } catch (e) {
      if (k !== key) return;
      setStatus(om ? 'No se pudo actualizar; se muestra el último pronóstico. Reintentando…' : 'No se pudo leer el pronóstico. Reintentando…');
      retry = setTimeout(loadForecast, 20000);
    }
    render();
  }

  async function loadStation() {
    const k = key;
    const since = new Date(Date.now() - 72 * 3600e3).toISOString();
    const now = k ? client.from('station_live').select('*').eq('station_id', k) : client.from('station_latest').select('*').eq('id', 1);
    let hist = client.from(k ? 'station_history' : 'station_readings').select('observed_at, rain_daily_mm');
    if (k) hist = hist.eq('station_id', k);
    const [a, b] = await Promise.all([now.maybeSingle(), hist.gte('observed_at', since).order('observed_at', { ascending: true }).limit(1000)]);
    if (k !== key) return;
    if (!a.error && a.data) last = a.data;
    if (!b.error && b.data) filas = b.data;
    render();
  }

  // ---------- Dibujo ----------
  const ICONOS = {
    ropa: '<path d="M4 20Q50 34 96 20" fill="none" stroke="#dfe8ee" stroke-width="4" stroke-linecap="round"/><path d="M32 28l-18 13 9 14 8-5v36h38V50l8 5 9-14-18-13c-4 8-32 8-36 0z" fill="#7cc4ec"/><path d="M34 20v12M66 20v12" stroke="#ffc94a" stroke-width="6" stroke-linecap="round"/>',
    riego: '<path d="M30 40h38v38a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8z" fill="#56cf90"/><path d="M34 40c0-22 30-22 30 0" fill="none" stroke="#56cf90" stroke-width="6"/><path d="M30 66L12 42" stroke="#56cf90" stroke-width="8" stroke-linecap="round"/><path d="M4 44l14-10" stroke="#56cf90" stroke-width="7" stroke-linecap="round"/><path d="M68 50c20-4 20 26 0 24" fill="none" stroke="#56cf90" stroke-width="6"/><path d="M8 56v8M16 72v8M5 78v8" stroke="#7cc4ec" stroke-width="5" stroke-linecap="round"/>',
    auto: '<path d="M22 50l9-20a8 8 0 0 1 7-5h26a8 8 0 0 1 7 5l9 20 8 6v20H12V56z" fill="#ff9a85"/><path d="M31 48l6-14h28l6 14z" fill="#12222d"/><circle cx="29" cy="76" r="10" fill="#12222d" stroke="#dfe8ee" stroke-width="4"/><circle cx="71" cy="76" r="10" fill="#12222d" stroke="#dfe8ee" stroke-width="4"/><circle cx="84" cy="22" r="7" fill="#7cc4ec"/><circle cx="16" cy="28" r="5" fill="#7cc4ec"/><circle cx="92" cy="38" r="4" fill="#7cc4ec"/>',
    pasto: '<path d="M14 88V62M24 88V50M34 88V60M44 88V48M54 88V62M64 88V54M74 88V64M84 88V58" stroke="#56cf90" stroke-width="7" stroke-linecap="round"/><path d="M92 10L62 40" stroke="#dfe8ee" stroke-width="5" stroke-linecap="round"/><path d="M32 40l6-14h22l12 14z" fill="#ff9a85"/><rect x="24" y="38" width="54" height="9" rx="4" fill="#dfe8ee"/>',
    ventilar: '<rect x="12" y="12" width="50" height="76" rx="5" fill="none" stroke="#dfe8ee" stroke-width="6"/><path d="M37 12v76M12 50h50" stroke="#dfe8ee" stroke-width="4"/><path d="M48 34h32c12 0 11-17 0-16M48 50h40M48 66h30c12 0 11 17 0 16" fill="none" stroke="#7cc4ec" stroke-width="6" stroke-linecap="round"/>',
    caminar: '<circle cx="58" cy="15" r="9" fill="#ffd27a"/><path d="M52 30L46 56l16 14 4 22M46 56l-8 18-16 14" fill="none" stroke="#7cc4ec" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M52 32L34 40l-6 14M54 32l10 14 14 4" fill="none" stroke="#ffd27a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>',
    bici: '<circle cx="24" cy="66" r="18" fill="none" stroke="#dfe8ee" stroke-width="5"/><circle cx="76" cy="66" r="18" fill="none" stroke="#dfe8ee" stroke-width="5"/><path d="M24 66l14-28h28L48 66zM48 66L36 32M76 66L62 26h12" fill="none" stroke="#56cf90" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><path d="M28 31h16" stroke="#ffc94a" stroke-width="7" stroke-linecap="round"/>',
    perro: '<path d="M24 46h42l6-18 6-8 4 10 12 6-2 10-12 3-4 14v23H66V68H36v18H26V64c-4-6-4-12-2-18z" fill="#d9a066"/><path d="M24 48C14 46 10 38 12 28" fill="none" stroke="#d9a066" stroke-width="7" stroke-linecap="round"/><circle cx="82" cy="34" r="2.6" fill="#12222d"/><path d="M66 46l12 5" stroke="#ff6b5b" stroke-width="6" stroke-linecap="round"/>',
    sol: '<circle cx="50" cy="50" r="20" fill="#ffc94a"/><path d="M50 10v10M50 80v10M10 50h10M80 50h10M22 22l7 7M71 71l7 7M78 22l-7 7M29 71l-7 7" stroke="#ffc94a" stroke-width="6" stroke-linecap="round"/>',
    asado: '<path d="M50 40c9 9 17 17 17 28a17 17 0 0 1-34 0c0-7 4-12 8-16 1 5 3 7 6 8 0-8-1-13 3-20z" fill="#ff8a4a"/><path d="M50 62c4 4 7 7 7 12a7 7 0 0 1-14 0c0-5 4-7 7-12z" fill="#ffd24a"/><path d="M10 36h80" stroke="#dfe8ee" stroke-width="5" stroke-linecap="round"/><path d="M16 36v54M84 36v54" stroke="#dfe8ee" stroke-width="5" stroke-linecap="round"/><path d="M26 30c0-14 14-16 24-14s26 0 26 10c0 5-4 6-8 6H32c-4 0-6 0-6-2z" fill="#c4574b"/><path d="M36 24c6-3 14 0 24-1" stroke="#ffd9cf" stroke-width="4" stroke-linecap="round" fill="none"/>',
  };
  const GRUPOS = {
    casa: { nombre: 'En casa', filas: [['ropa', 'Tender la ropa'], ['riego', 'Regar'], ['pasto', 'Cortar el pasto'], ['auto', 'Lavar el auto'], ['ventilar', 'Ventilar la casa']] },
    aire: { nombre: 'Al aire libre', filas: [['caminar', 'Caminar o correr'], ['bici', 'Andar en bici'], ['perro', 'Pasear al perro'], ['sol', 'Tomar sol'], ['asado', 'Hacer un asado']] },
  };
  // El grupo que se miró último queda elegido en este dispositivo.
  let grupo = 'casa';
  try { if (GRUPOS[localStorage.getItem('climaConvieneGrupo')]) grupo = localStorage.getItem('climaConvieneGrupo'); } catch (e) { /* nada */ }
  const pintarGrupos = () => {
    $('grupos').innerHTML = Object.keys(GRUPOS).map(g => '<button type="button" data-g="' + g + '" aria-pressed="' + (g === grupo) + '">' + GRUPOS[g].nombre + '</button>').join('');
  };
  $('grupos').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.g === grupo) return;
    grupo = b.dataset.g;
    try { localStorage.setItem('climaConvieneGrupo', grupo); } catch (er) { /* nada */ }
    pintarGrupos(); render();
    $('grupos').querySelector('[data-g="' + grupo + '"]').focus({ preventScroll: true });
  });
  pintarGrupos();

  function tira(horas, niveles) {
    const W = 838, P = W / 24, base = 34;
    let s = '';
    niveles.forEach((n, i) => {
      const alto = n === 2 ? 34 : n === 1 ? 20 : n === 0 ? 8 : 3;
      s += '<rect class="' + (n === null ? 'nx' : 'n' + n) + '" x="' + (i * P + 2).toFixed(1) + '" y="' + (base - alto) + '" width="' + (P - 4).toFixed(1) + '" height="' + alto + '" rx="' + Math.min(6, alto / 2) + '"/>';
      const h = horas[i].hour;
      if (h === 0 && i > 0) s += '<line x1="' + (i * P).toFixed(1) + '" x2="' + (i * P).toFixed(1) + '" y1="-2" y2="40" stroke="rgba(255,255,255,.4)" stroke-width="2" stroke-dasharray="4 5"/>';
      // La hora va donde empieza su barra; al lado de "ahora" no se escribe para que no se encimen.
      if (i === 0) s += '<text class="cv-h" x="2" y="60">ahora</text>';
      else if (h % 3 === 0 && i > 2) s += '<text class="cv-h" x="' + (i * P + 2).toFixed(1) + '" y="60">' + h + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' 64" aria-hidden="true">' + s + '</svg>';
  }

  let res = null;    // último resultado, para el detalle
  let llovio = null;
  function render() {
    const now = Date.now();
    const f = new Date(now).toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
    $('c-date').textContent = f.charAt(0).toUpperCase() + f.slice(1);

    const at = last ? Date.parse(last.observed_at) : 0;
    const fresh = !!last && now - at < FRESH_MIN * 60e3;
    $('c-upd').classList.toggle('stale', !fresh);
    $('c-age').textContent = last ? (fresh ? 'en vivo · ' : 'actualizado ') +
      new Date(at).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '—';

    llovio = filas ? window.ConvieneReglas.lluviaCaida(filas, now, (t) => dayKey(new Date(t))) : null;
    const est = last ? { fresh, raining: Number(last.rain_rate_mmh) > 0, temp: last.temp_c, hum: last.humidity, wind: last.wind_kmh, gust: last.gust_kmh, feels: last.feels_like_c, uv: last.uvi } : null;
    res = om && now - omAt < CACHE_MAX ? window.ConvieneReglas.calcular({ om, now, est, llovio }) : null;

    if (!res) {
      $('now').innerHTML = '&nbsp;';
      $('list').innerHTML = '<div class="cv-empty">' + ($('status').textContent ? 'Sin pronóstico por ahora' : 'Buscando el pronóstico…') + '</div>';
      return;
    }
    const c = res.horas[0], pico = Math.max(...res.horas.map(h => h.prob));
    $('now').innerHTML = 'Ahora <b>' + Math.round(c.temp) + '°</b> · humedad <b>' + Math.round(c.hum) + '%</b> · viento <b>' + Math.round(c.wind) + ' km/h</b> · ' +
      (c.raining ? '<b>llueve</b>' : 'lluvia 24 h <b>' + pico + '%</b>');
    // Si el foco del teclado está en una fila, se conserva al redibujar.
    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    $('list').innerHTML = GRUPOS[grupo].filas.map(([k, nombre]) => {
      const r = res[k];
      return '<button type="button" class="cv-row ' + r.tono + '" data-k="' + k + '" aria-haspopup="dialog">' +
        '<span class="cv-ic"><svg viewBox="0 0 100 100" aria-hidden="true">' + ICONOS[k] + '</svg></span>' +
        '<span><div class="cv-name">' + nombre + '</div><div class="cv-title">' + esc(r.titulo) + '</div><div class="cv-why">' + esc(r.motivo) + '</div></span>' +
        '<span class="cv-strip">' + tira(res.horas, r.niveles) + '</span></button>';
    }).join('');
    if (foco) { const b = $('list').querySelector('[data-k="' + foco + '"]'); if (b) b.focus({ preventScroll: true }); }
  }

  // ---------- Detalle ----------
  const dlg = $('dlg');
  const EXPLICA = {
    ropa: () => '<p>Se estima cuánto tarda en secarse con la <b>temperatura, la humedad, el viento y el sol</b> de cada hora. Es buen momento si se seca en 6 horas o menos y no hay lluvia de 40% o más antes de descolgarla.</p>' +
      '<p>Queda en “se puede” si tarda más, si hay algo de chance de lluvia o si las ráfagas pasan de 45 km/h.</p>',
    riego: () => '<p>Primero se mira si hace falta. ' + (llovio ? 'La estación midió <b>' + mmTxt(llovio.h24) + '</b> en 24 h y <b>' + mmTxt(llovio.h72) + '</b> en 3 días.' : 'Ahora no hay datos de lluvia caída de la estación.') +
      ' No hace falta con 3 mm en 24 h, 6 en 2 días o 12 en 3 días. Si vienen 3 mm o más con 60% de chance, conviene esperar.</p>' +
      '<p>Si hace falta, el mejor momento es con <b>poco sol y poco viento</b>: temprano a la mañana o al atardecer. No tiene en cuenta el tipo de planta ni las macetas, que se secan antes.</p>',
    auto: () => '<p>Conviene si no se espera lluvia (50% o más) en las <b>36 horas siguientes</b>, para que dure limpio.</p>' +
      '<p>Queda en “se puede” si la lluvia es dudosa, si hay ráfagas de 45 km/h o más que levantan tierra, o si el sol pega tan fuerte que el agua deja manchas.</p>',
    pasto: () => '<p>Conviene de 8 a 21 h, con luz y con el <b>pasto seco</b>: unas 5 horas después de la lluvia y con menos de 88% de humedad (rocío).</p>' +
      '<p>Baja a “se puede” o “no conviene” con mucho calor, índice UV de 8 o más o chance de lluvia.</p>',
    ventilar: () => '<p>Es buen momento si afuera hay <b>entre 14° y 26°</b>, sin lluvia, sin ráfagas de 45 km/h y sin humedad muy alta. Con 29° o más entraría calor.</p>' +
      '<p>Mira solo el aire de afuera, no la temperatura de tu casa.</p>',
    caminar: () => '<p>Mira la <b>temperatura que se siente</b>, la lluvia, el viento y el sol. Lo ideal es entre 5° y 28°, con índice UV menor a 8 y ráfagas de menos de 40 km/h.</p>' +
      '<p>No conviene desde 33° de sensación, con lluvia de 40% o más o con UV de 11 o más.</p>',
    bici: () => '<p>Como caminar, pero <b>el viento pesa más</b>: desde 20 km/h, o ráfagas de 35, queda en “se puede”; con 32 km/h, o ráfagas de 50, no conviene.</p><p>De noche queda en “se puede”, con luces.</p>',
    perro: () => '<p>Además de la lluvia y el calor, estima la <b>temperatura del asfalto</b> con el aire y el sol: al rayo del sol puede estar unos 25° más caliente que el aire y quemarle las patas.</p>' +
      '<p>Es una cuenta aproximada. Para estar seguro, apoyá el dorso de la mano: si no aguantás 7 segundos, está muy caliente.</p>',
    sol: () => '<p>Se guía por el <b>índice UV</b>. Es buen momento con UV menor a 6; de 6 a 8, poco rato; desde 8 conviene la sombra. La OMS recomienda protegerse la piel desde UV 3.</p>' +
      '<p>También mira nubes, lluvia y temperatura. Según tu piel o tu salud puede convenirte menos sol que esto.</p>',
    asado: () => '<p>Se miran las dos próximas comidas: <b>mediodía</b> de 11 a 15 h y <b>noche</b> de 19 a 24 h, contando el rato del fuego.</p>' +
      '<p>No conviene con 50% o más de chance de lluvia o ráfagas de 55 km/h. Avisa si hay algo de lluvia, viento, aire seco, mucho calor o frío. No mira si hay prohibición de hacer fuego en tu zona.</p>',
  };
  // Todos los criterios juntos. Los números son los de conviene-reglas.js: si cambian allá, van acá.
  const CRITERIOS = {
    ropa: 'Estima el secado con temperatura, humedad, viento y sol. Buen momento: se seca en 6 h o menos, sin lluvia antes y con ráfagas de menos de 45 km/h.',
    riego: 'No hace falta si cayeron 3 mm en 24 h, 6 en 2 días o 12 en 3 días. Si vienen 3 mm o más con 60% de chance, conviene esperar. Si no, busca poco sol y viento de menos de 20 km/h.',
    pasto: 'De 8 a 21 h y con luz, con el pasto seco, menos de 29° de sensación y UV menor a 8.',
    auto: 'De 7 a 22 h, sin lluvia en las 36 h siguientes, con ráfagas de menos de 45 km/h y sin sol muy fuerte, que deja manchas.',
    ventilar: 'Entre 14° y 26° afuera, sin lluvia, con ráfagas de menos de 45 km/h y humedad menor a 90%. No mira la temperatura de tu casa.',
    caminar: 'Sensación de 5° a 28°, UV menor a 8 y ráfagas de menos de 40 km/h. Desde 33° de sensación no conviene.',
    bici: 'Sensación de 5° a 30°, UV menor a 8, viento de menos de 20 km/h y ráfagas de menos de 35. De noche, “se puede”, con luces.',
    perro: 'Estima el calor del asfalto con el aire y el sol: desde 43° avisa y desde 50° no conviene. También pide menos de 27° de sensación.',
    sol: 'UV de 1 a 5. Con 6 o 7, poco rato y con protector; desde 8, mejor a la sombra. La OMS recomienda protegerse la piel desde UV 3.',
    asado: 'Mira de 11 a 15 h y de 19 a 24 h. No conviene con 50% de chance de lluvia o ráfagas de 55 km/h; avisa desde 25% o 38 km/h, y con mucho calor o frío.',
  };
  $('crit').addEventListener('click', () => {
    $('dlg-body').innerHTML = '<h2>Cómo se calcula</h2>' +
      '<p>Cada una de las próximas 24 horas se clasifica en <b>buen momento</b>, <b>se puede</b> o <b>no conviene</b>. La hora actual usa lo que mide la estación; las que siguen, el pronóstico por hora de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>' +
      '<p>Desde 25% de chance de lluvia se avisa, y desde 40% casi nada es buen momento.</p>' +
      Object.values(GRUPOS).map(g => '<h3>' + g.nombre + '</h3><dl class="cv-lista">' +
        g.filas.map(([k, n]) => '<dt>' + n + '</dt><dd>' + CRITERIOS[k] + '</dd>').join('') + '</dl>').join('') +
      '<p class="cv-note">Salvo el UV, los límites son una estimación propia, sin comprobar con mediciones, y pueden fallar.</p>';
    dlg.showModal();
    dlg.scrollTop = 0;
  });
  $('list').addEventListener('click', (e) => {
    const b = e.target.closest('.cv-row');
    if (!b || !res) return;
    const k = b.dataset.k, r = res[k];
    $('dlg-body').innerHTML = '<h2>' + GRUPOS[grupo].filas.find(x => x[0] === k)[1] + '</h2><p><b>' + esc(r.titulo) + '.</b> ' + esc(r.motivo) + '</p>' + EXPLICA[k]() +
      '<p class="cv-note">Es una estimación con mi estación y el pronóstico de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, y puede fallar.</p>';
    dlg.showModal();
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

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
      const file = new File([blob], 'que-conviene-' + dayKey(new Date()) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '¿Qué conviene hoy?' });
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

  render();
  loadStation().catch(() => {});
  loadForecast();
  setInterval(() => { if (!document.hidden) loadStation().catch(() => {}); }, 60 * 1000);
  setInterval(render, 60 * 1000);
  setInterval(loadForecast, 30 * 60 * 1000);
  // Si se eligió otra estación en Configuración, se vuelve a pedir todo para esa zona.
  const recheck = () => {
    if (elegida() === key) return;
    key = elegida(); om = null; omAt = 0; last = null; filas = null;
    render(); loadStation().catch(() => {}); loadForecast();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    recheck(); loadStation().catch(() => {});
    if (Date.now() - omAt > 30 * 60e3) loadForecast();
  });
  window.addEventListener('storage', (e) => { if (e.key === 'climaEstacion') recheck(); });
  window.addEventListener('clima-estacion', recheck);
})();
