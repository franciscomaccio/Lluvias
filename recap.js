// Tarjeta "Recap del año": lo más destacado del año en la estación principal, como historias para compartir.
// Lluvia: registro del pluviómetro (rain_entries de la zona principal) y, si un día no tiene, lo que midió
// la estación. Temperatura, viento, UV e intensidad: resumen diario de la estación (station_daily),
// que existe desde el 6/12/2026, así que esa pantalla solo aparece en los años con estación.
(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const DURA = 6500; // ms por pantalla
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const $ = (id) => document.getElementById(id);

  // ---------- Escalado de la tarjeta 1080×1920 ----------
  const stage = $('stage');
  const card = $('card');
  function fit() { card.style.transform = 'scale(' + (stage.getBoundingClientRect().width / 1080) + ')'; }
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
  const fecha = (s) => +s.slice(8, 10) + ' de ' + MONTHS[+s.slice(5, 7) - 1];
  const fechaCorta = (s) => +s.slice(8, 10) + ' ' + MONTHS[+s.slice(5, 7) - 1].slice(0, 3) + '.';
  const wday = (s) => asDate(s).toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long' });
  const hora = (iso) => iso ? new Date(iso).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const dias = (n) => fmt(n) + (n === 1 ? ' día' : ' días');

  // ---------- Datos ----------
  const daily = new Map(); // día -> fila de station_daily
  const rainBy = new Map(); // día -> mm del pluviómetro
  let firstDay = null, year = +today().slice(0, 4), years = [];
  // Nombre de la estación principal (de ella son los datos): "Estación Fran - Malagueño, …" → "Estación Fran".
  let NOMBRE = 'la estación';
  const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function load() {
    const [d, p, b] = await Promise.all([
      client.from('station_daily').select('*').order('day').limit(20000),
      client.from('profiles').select('id').eq('is_default', true).limit(1),
      client.from('stations').select('name').eq('builtin', true).maybeSingle(),
    ]);
    const n = b && b.data && String(b.data.name || '').split(' - ')[0].trim();
    if (n) NOMBRE = n;
    $('h-place').textContent = NOMBRE;
    daily.clear();
    ((d && d.data) || []).forEach(r => {
      for (const k in r) if (k !== 'day' && !k.endsWith('_at') && r[k] != null) r[k] = Number(r[k]);
      if (r.n > 0) daily.set(r.day, r);
    });
    const zone = p.data && p.data[0];
    if (zone) {
      const { data } = await client.from('rain_entries').select('date, mm').eq('user_id', zone.id).order('date').limit(20000);
      rainBy.clear();
      (data || []).forEach(r => rainBy.set(r.date, Number(r.mm)));
      if (data && data.length) firstDay = data[0].date;
    }
    const sFirst = daily.size ? [...daily.keys()][0] : null;
    if (!firstDay || (sFirst && sFirst < firstDay)) firstDay = sFirst;
    if (!firstDay) { setStatus('No se pudo leer el registro de lluvia.'); return; }
    const y0 = +firstDay.slice(0, 4), y1 = +today().slice(0, 4);
    years = [];
    for (let y = y0; y <= y1; y++) years.push(y);
    const pedido = +new URLSearchParams(location.search).get('anio'); // ?anio=2026 abre ese año
    if (years.includes(pedido)) year = pedido;
    build();
  }

  const rainOf = (day) => rainBy.has(day) ? rainBy.get(day) : (daily.has(day) && isNum(daily.get(day).rain_mm) ? daily.get(day).rain_mm : 0);
  const LLUVIA = 0.5; // desde cuánto un día cuenta como "con lluvia"

  // Suma de lluvia entre dos fechas (inclusive).
  function suma(a, b) { let s = 0; for (let x = a; x <= b; x = addDays(x, 1)) s += rainOf(x); return s; }

  function stats(y) {
    const hoy = today();
    const start = y + '-01-01' < firstDay ? firstDay : y + '-01-01';
    const end = y + '-12-31' > hoy ? hoy : y + '-12-31';
    const days = [];
    for (let x = start; x <= end; x = addDays(x, 1)) days.push({ day: x, rain: rainOf(x) });
    const total = days.reduce((s, r) => s + r.rain, 0);
    const rainy = days.filter(r => r.rain >= LLUVIA).length;
    const top = days.reduce((a, r) => r.rain > a.rain ? r : a, days[0]);
    const months = Array.from({ length: 12 }, (_, m) => {
      const pref = y + '-' + String(m + 1).padStart(2, '0');
      const ds = days.filter(r => r.day.startsWith(pref));
      return { m, mm: ds.reduce((s, r) => s + r.rain, 0), dias: ds.filter(r => r.rain >= LLUVIA).length, vivo: ds.length > 0 };
    });
    const vivos = months.filter(x => x.vivo);
    const wet = vivos.reduce((a, x) => x.mm > a.mm ? x : a, vivos[0]);
    // El mes más seco solo entre los meses completos.
    const completos = vivos.filter(x => end >= y + '-' + String(x.m + 1).padStart(2, '0') + '-28' && (x.m < +end.slice(5, 7) - 1 || end.endsWith('-12-31')));
    const dry = (completos.length ? completos : vivos).reduce((a, x) => x.mm < a.mm ? x : a, (completos.length ? completos : vivos)[0]);
    // Rachas: días seguidos sin lluvia y con lluvia.
    let seca = { n: 0 }, moja = { n: 0 }, run = null;
    days.forEach(r => {
      const tipo = r.rain >= LLUVIA ? 'm' : 's';
      if (!run || run.tipo !== tipo) run = { tipo, n: 0, a: r.day };
      run.n++; run.b = r.day;
      if (tipo === 's' && run.n > seca.n) seca = Object.assign({}, run);
      if (tipo === 'm' && run.n > moja.n) moja = Object.assign({}, run);
    });
    // Comparación con los otros años: total del año y lo que llevaba a esta misma fecha.
    const md = end.slice(4);
    const comp = years.filter(o => o <= y).map(o => {
      const a = o + '-01-01' < firstDay ? firstDay : o + '-01-01';
      const finO = o + '-12-31' > hoy ? hoy : o + '-12-31';
      return { y: o, total: suma(a, finO), aFecha: suma(a, (o + md) > finO ? finO : o + md), completo: finO.endsWith('-12-31') };
    });
    const prev = comp.find(c => c.y === y - 1);
    const otros = comp.filter(c => c.y !== y && c.completo);
    const prom = otros.length ? otros.reduce((s, c) => s + c.total, 0) / otros.length : null;
    // Estación (desde que mide).
    const st = [...daily.values()].filter(r => r.day >= start && r.day <= end);
    const best = (key, mayor) => st.filter(r => isNum(r[key])).reduce((a, r) => (!a || (mayor ? r[key] > a[key] : r[key] < a[key])) ? r : a, null);
    const estacion = st.length ? {
      desde: st[0].day, n: st.length,
      hi: best('temp_max', true), lo: best('temp_min', false), gust: best('gust_max', true),
      uv: best('uvi_max', true), rate: best('rain_rate_max', true),
    } : null;
    return { y, start, end, completo: end.endsWith('-12-31'), total, rainy, top, months, wet, dry, seca, moja, comp, prev, prom, estacion };
  }

  // ---------- Pantallas ----------
  // Cada pantalla: tema (colores del fondo) y HTML. Los números grandes tienen data-n para animarse.
  function slides(s) {
    const L = [];
    const big = (v, txt, unit) => '<span class="r-num" data-n="' + v + '">' + txt + '</span>' + (unit ? '<span class="r-unit">' + unit + '</span>' : '');
    const parcial = s.completo ? '' : ' (al ' + fecha(s.end) + ')';

    L.push({ tema: 0, html:
      '<div class="r-kicker">Tu año en el cielo de</div>' +
      '<div class="r-title xl">' + esc(NOMBRE) + '</div>' +
      '<div class="r-yearbig">' + s.y + '</div>' +
      '<p class="r-text">Lluvias, sequías y récords' + (s.estacion ? ' de la estación' : ' del pluviómetro') + (s.completo ? '.' : ', hasta el ' + fecha(s.end) + '.') + '</p>' +
      '<div class="r-hint no-captura">Tocá para seguir →</div>' });

    // Lluvia total.
    let vs = '';
    if (s.prev) {
      const d = s.total - s.prev.aFecha;
      const pct = s.prev.aFecha ? Math.round(d / s.prev.aFecha * 100) : null;
      vs = '<div class="r-pill">' + (Math.abs(d) < 1 ? 'Casi igual que ' : (d > 0 ? '<b>' + mm(d) + ' mm más</b> que ' : '<b>' + mm(-d) + ' mm menos</b> que ') + '') +
        (s.completo ? 'en ' + s.prev.y : 'a esta altura de ' + s.prev.y) + (pct !== null && Math.abs(d) >= 1 ? ' (' + (pct > 0 ? '+' : '−') + Math.abs(pct) + ' %)' : '') + '</div>';
    }
    L.push({ tema: 1, html:
      '<div class="r-kicker">En ' + s.y + ' cayeron</div>' +
      '<div class="r-big">' + big(s.total, mm(s.total), 'mm') + '</div>' +
      '<p class="r-text">Llovió <b>' + dias(s.rainy) + '</b>' + parcial + '. Eso es ' + (s.rainy ? '<b>un día de cada ' + fmt(Math.round(((asDate(s.end) - asDate(s.start)) / 864e5 + 1) / s.rainy)) + '</b>.' : 'nada.') + '</p>' + vs +
      '<div class="r-drops" aria-hidden="true">' + Array.from({ length: 14 }, (_, i) => '<i style="left:' + (6 + i * 6.7) + '%;animation-delay:' + (i * 0.37 % 2).toFixed(2) + 's"></i>').join('') + '</div>' });

    // Día más lluvioso.
    if (s.top && s.top.rain > 0) L.push({ tema: 2, html:
      '<div class="r-kicker">El día que más llovió</div>' +
      '<div class="r-title">' + cap(wday(s.top.day)) + '<br>' + fecha(s.top.day) + '</div>' +
      '<div class="r-big">' + big(s.top.rain, mm(s.top.rain), 'mm') + '</div>' +
      '<p class="r-text">En un solo día cayó <b>el ' + fmt(Math.round(s.top.rain / s.total * 100)) + ' %</b> de la lluvia de todo el año.</p>' +
      '<div class="r-cup" aria-hidden="true"><div style="height:' + Math.min(100, s.top.rain / Math.max(100, s.top.rain) * 100).toFixed(0) + '%"></div></div>' });

    // Mes por mes.
    const mmax = Math.max(1, ...s.months.map(x => x.mm));
    L.push({ tema: 3, html:
      '<div class="r-kicker">Mes por mes</div>' +
      '<div class="r-title">' + cap(MONTHS[s.wet.m]) + ' fue<br>el más lluvioso</div>' +
      '<p class="r-text"><b>' + mm(s.wet.mm) + ' mm</b> en ' + dias(s.wet.dias) + '. El más seco: <b>' + MONTHS[s.dry.m] + '</b>, ' + (s.dry.mm ? 'con ' + mm(s.dry.mm) + ' mm' : 'sin una gota') + '.</p>' +
      '<div class="r-months">' + s.months.map((x, i) =>
        '<div class="r-mcol' + (x.m === s.wet.m ? ' top' : '') + (x.m === s.dry.m ? ' dry' : '') + (x.vivo ? '' : ' futuro') + '">' +
        '<div class="r-mval">' + (x.vivo ? fmt(Math.round(x.mm)) : '') + '</div>' +
        '<div class="r-mbar"><i style="height:' + (x.mm / mmax * 100).toFixed(1) + '%;animation-delay:' + (i * 0.06).toFixed(2) + 's"></i></div>' +
        '<div class="r-mname">' + MES[i] + '</div></div>').join('') + '</div>' });

    // La sequía.
    if (s.seca.n >= 7) L.push({ tema: 4, html:
      '<div class="r-kicker">La sequía más larga</div>' +
      '<div class="r-big">' + big(s.seca.n, fmt(s.seca.n), 'días') + '</div>' +
      '<div class="r-title sm">sin una gota</div>' +
      '<p class="r-text">Del <b>' + fecha(s.seca.a) + '</b> al <b>' + fecha(s.seca.b) + '</b>' + (s.seca.b === s.end && !s.completo ? ', y sigue' : '') + '.</p>' +
      '<div class="r-sun" aria-hidden="true"></div>' });

    // La racha lluviosa.
    if (s.moja.n >= 2) L.push({ tema: 5, gotitas: s.moja.n, html:
      '<div class="r-kicker">La racha más lluviosa</div>' +
      '<div class="r-big">' + big(s.moja.n, fmt(s.moja.n), 'días') + '</div>' +
      '<div class="r-title sm">seguidos con lluvia</div>' +
      '<p class="r-text">Del <b>' + fecha(s.moja.a) + '</b> al <b>' + fecha(s.moja.b) + '</b>: <b>' + mm(suma(s.moja.a, s.moja.b)) + ' mm</b> en total.</p>' +
      '<div class="r-streak" aria-hidden="true">' + Array.from({ length: s.moja.n }, (_, i) => '<i style="animation-delay:' + (i * 0.12).toFixed(2) + 's"></i>').join('') + '</div>' });

    // Comparación con otros años.
    if (s.comp.length > 1) {
      const cmax = Math.max(...s.comp.map(c => c.total));
      const rank = [...s.comp].filter(c => c.completo || c.y === s.y).sort((a, b) => b.aFecha - a.aFecha).findIndex(c => c.y === s.y) + 1;
      L.push({ tema: 6, html:
        '<div class="r-kicker">Año contra año</div>' +
        '<div class="r-title">' + (s.prom === null ? s.y : s.total >= s.prom ? 'Más lluvioso<br>que el promedio' : s.completo ? 'Más seco<br>que el promedio' : 'Por ahora,<br>debajo del promedio') + '</div>' +
        '<p class="r-text">' + (s.prom !== null ? 'Promedio de los años anteriores: <b>' + mm(s.prom) + ' mm</b>. ' : '') +
        (s.completo ? '' : 'La marca blanca es lo que llevaba cada año al ' + fechaCorta(s.end)) + '</p>' +
        '<div class="r-years">' + s.comp.map((c, i) =>
          '<div class="r-yrow' + (c.y === s.y ? ' yo' : '') + '"><div class="r-ylab">' + c.y + '</div>' +
          '<div class="r-ybar"><i style="width:' + (c.total / cmax * 100).toFixed(1) + '%;animation-delay:' + (i * 0.15).toFixed(2) + 's"></i>' +
          (!s.completo && c.y !== s.y ? '<b class="r-ymark" style="left:' + (c.aFecha / cmax * 100).toFixed(1) + '%"></b>' : '') + '</div>' +
          '<div class="r-yval">' + mm(c.total) + '</div></div>').join('') + '</div>' +
        (rank ? '<div class="r-pill">' + (rank === 1 ? '<b>El más lluvioso</b> del registro' : 'Puesto <b>' + rank + '</b> de ' + s.comp.length) + (s.completo ? '' : ' a esta fecha') + '</div>' : '') });
    }

    // La estación.
    const e = s.estacion;
    if (e) {
      const t = (label, val, sub) => '<div class="r-tile"><div class="r-tl">' + label + '</div><div class="r-tv">' + val + '</div><div class="r-ts">' + sub + '</div></div>';
      L.push({ tema: 7, html:
        '<div class="r-kicker">' + (e.desde > s.y + '-01-15' ? 'Este año llegó la estación' : 'Lo que midió la estación') + '</div>' +
        '<div class="r-title">Los récords<br>de la estación</div>' +
        '<p class="r-text">' + (e.desde > s.y + '-01-15' ? 'Mide desde el <b>' + fecha(e.desde) + '</b>: ' : '') + dias(e.n) + ' de datos cada 10 minutos.</p>' +
        '<div class="r-grid">' +
        (e.hi ? t('Más calor', deg(e.hi.temp_max) + '°', fechaCorta(e.hi.day) + ' · ' + hora(e.hi.temp_max_at)) : '') +
        (e.lo ? t('Más frío', deg(e.lo.temp_min) + '°', fechaCorta(e.lo.day) + ' · ' + hora(e.lo.temp_min_at)) : '') +
        (e.gust ? t('Ráfaga', fmt(e.gust.gust_max) + '<small>km/h</small>', [cardinal(e.gust.gust_dir) && 'del ' + cardinal(e.gust.gust_dir), fechaCorta(e.gust.day)].filter(Boolean).join(' · ')) : '') +
        (e.uv ? t('UV máximo', fmt(e.uv.uvi_max), fechaCorta(e.uv.day) + ' · ' + hora(e.uv.uvi_max_at)) : '') +
        (e.rate && e.rate.rain_rate_max > 0 ? t('Lluvia más intensa', fmt(e.rate.rain_rate_max, 1) + '<small>mm/h</small>', fechaCorta(e.rate.day) + ' · ' + hora(e.rate.rain_rate_max_at)) : '') +
        '</div>' });
    }

    // Cierre: todo junto.
    const fila = (k, v) => '<div class="r-row"><span>' + k + '</span><b>' + v + '</b></div>';
    L.push({ tema: 8, html:
      '<div class="r-kicker">Así fue</div>' +
      '<div class="r-title">' + s.y + ' en ' + esc(NOMBRE) + '</div>' +
      '<div class="r-list">' +
      fila('Lluvia total', mm(s.total) + ' mm') +
      fila('Días con lluvia', fmt(s.rainy)) +
      (s.top && s.top.rain > 0 ? fila('Día más lluvioso', mm(s.top.rain) + ' mm · ' + fechaCorta(s.top.day)) : '') +
      fila('Mes más lluvioso', cap(MONTHS[s.wet.m]) + ' · ' + mm(s.wet.mm) + ' mm') +
      (s.seca.n >= 7 ? fila('Sequía más larga', dias(s.seca.n)) : '') +
      (s.moja.n >= 2 ? fila('Racha lluviosa', dias(s.moja.n)) : '') +
      (e && e.hi ? fila('Máxima', deg(e.hi.temp_max) + '°') : '') +
      (e && e.lo ? fila('Mínima', deg(e.lo.temp_min) + '°') : '') +
      (e && e.gust ? fila('Ráfaga', fmt(e.gust.gust_max) + ' km/h') : '') +
      '</div>' +
      (s.completo ? '' : '<p class="r-text small">Datos hasta el ' + fecha(s.end) + '.</p>') +
      '<div class="r-acciones no-captura"><div class="r-again" id="again">↺ Ver de nuevo</div>' +
      '<div class="r-again r-video-btn" id="hacer-video">▶ Compartir en video</div></div>' });
    return L;
  }

  // ---------- Reproducción ----------
  let lista = [], idx = 0, t0 = 0, transcurrido = 0, pausa = false, raf = 0, fin = false;
  const barras = $('barras'), cont = $('slides');

  function build() {
    $('h-year').textContent = year;
    $('prev-y').disabled = years.indexOf(year) <= 0;
    $('next-y').disabled = years.indexOf(year) >= years.length - 1;
    lista = slides(stats(year));
    barras.innerHTML = lista.map(() => '<span><i></i></span>').join('');
    cont.innerHTML = lista.map((sl, i) => '<section class="r-slide" data-i="' + i + '">' + sl.html + '</section>').join('');
    const again = $('again');
    if (again) again.addEventListener('click', (ev) => { ev.stopPropagation(); show(0); });
    const vid = $('hacer-video');
    if (vid) vid.addEventListener('click', (ev) => { ev.stopPropagation(); if (window.RecapVideo) RecapVideo.hacer(); });
    show(0);
  }

  // Deja a la vista una pantalla, sin animaciones ni sonido (lo usa también el video).
  function pintar(i) {
    card.dataset.tema = lista[i].tema;
    [...cont.children].forEach((el, k) => el.classList.toggle('on', k === i));
  }

  function show(i) {
    idx = Math.max(0, Math.min(lista.length - 1, i));
    fin = false;
    pintar(idx);
    [...barras.children].forEach((b, k) => { b.firstChild.style.width = k < idx ? '100%' : '0%'; });
    contar(cont.children[idx]);
    if (window.RecapSonido) RecapSonido.pantalla(lista[idx].tema, lista[idx].gotitas || 0);
    transcurrido = 0; t0 = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    if (pausa || document.hidden) { t0 = now - transcurrido; raf = requestAnimationFrame(tick); return; }
    transcurrido = now - t0;
    const p = Math.min(1, transcurrido / DURA);
    barras.children[idx].firstChild.style.width = (p * 100).toFixed(2) + '%';
    if (p >= 1) {
      if (idx < lista.length - 1) { show(idx + 1); return; }
      fin = true; return; // en la última se queda
    }
    raf = requestAnimationFrame(tick);
  }

  // Los números grandes cuentan desde 0 hasta el valor.
  function contar(sl) {
    sl.querySelectorAll('.r-num[data-n]').forEach(el => {
      const fin = +el.dataset.n, txt = el.dataset.final || (el.dataset.final = el.textContent), dec = /,/.test(txt) ? 1 : 0, t = performance.now();
      const paso = (now) => {
        const p = Math.min(1, (now - t) / 1100), e = 1 - Math.pow(1 - p, 3);
        el.textContent = p < 1 ? fmt(fin * e, dec) : txt;
        if (p < 1) requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    });
  }

  // Tocar a la izquierda vuelve, a la derecha avanza; mantener apretado pausa.
  let apretado = null, largo = false;
  card.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target.closest('button')) return;
    largo = false;
    apretado = setTimeout(() => { largo = true; pausa = true; card.classList.add('pausa'); if (window.RecapSonido) RecapSonido.pausar(true); }, 260);
  });
  const soltar = () => { clearTimeout(apretado); if (pausa) { pausa = false; card.classList.remove('pausa'); if (window.RecapSonido) RecapSonido.pausar(false); } };
  card.addEventListener('pointerup', soltar);
  card.addEventListener('pointercancel', () => { soltar(); largo = true; });
  card.addEventListener('pointerleave', soltar);
  card.addEventListener('click', (ev) => {
    if (largo || ev.target.closest('button, .r-acciones')) { largo = false; return; }
    const r = card.getBoundingClientRect();
    if (ev.clientX - r.left < r.width * 0.3) show(idx - 1);
    else if (idx < lista.length - 1) show(idx + 1);
  });

  $('prev-y').addEventListener('click', () => { const k = years.indexOf(year); if (k > 0) { year = years[k - 1]; build(); } });
  $('next-y').addEventListener('click', () => { const k = years.indexOf(year); if (k < years.length - 1) { year = years[k + 1]; build(); } });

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

  // Compartir abre un menú chico: la pantalla que se ve como imagen, o todo el recap en video.
  const shareBtn = $('share-btn');
  const toolbar = document.querySelector('.toolbar');
  const menuC = document.createElement('div');
  menuC.className = 'mas-menu r-share-menu';
  menuC.setAttribute('role', 'menu');
  menuC.hidden = true;
  menuC.innerHTML =
    '<button type="button" class="tbtn icon-btn" data-op="imagen" role="menuitem" aria-label="Compartir esta pantalla como imagen">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="M4 17l4.5-4.5 3.5 3.5 2.5-2.5 5.5 5"/></svg></button>' +
    '<button type="button" class="tbtn icon-btn" data-op="video" role="menuitem" aria-label="Compartir todo el recap en video">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="12.5" height="12" rx="2.5"/><path d="M16 10.5l4.5-2.5v8L16 13.5"/></svg></button>';
  (toolbar || document.body).appendChild(menuC);
  const abrirC = (on) => { menuC.hidden = !on; shareBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); if (toolbar) toolbar.classList.toggle('menu-abierto', on); };
  shareBtn.setAttribute('aria-haspopup', 'true');
  shareBtn.addEventListener('click', (e) => { e.stopPropagation(); abrirC(menuC.hidden); });
  menuC.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-op]');
    if (!b) return;
    e.stopPropagation();
    abrirC(false);
    if (b.dataset.op === 'video') { if (window.RecapVideo) RecapVideo.hacer(); }
    else compartirImagen();
  });
  document.addEventListener('click', (e) => { if (!menuC.hidden && !menuC.contains(e.target)) abrirC(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menuC.hidden) abrirC(false); });

  async function compartirImagen() {
    shareBtn.disabled = true;
    pausa = true;
    setStatus('Generando imagen…');
    card.classList.add('captura');
    try {
      const blob = await window.htmlToImage.toBlob(card, {
        width: 1080, height: 1920, pixelRatio: 1,
        style: { transform: 'none', borderRadius: '0' },
        filter: (n) => !(n.classList && n.classList.contains('no-captura')),
      });
      const file = new File([blob], 'recap-' + year + '-' + (idx + 1) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Recap ' + year });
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
      card.classList.remove('captura');
      shareBtn.disabled = false;
      pausa = false;
    }
  }

  // Para la vista previa y las pruebas: ?pantalla=N abre directo en esa pantalla, quieta.
  const q = new URLSearchParams(location.search);
  window.ClimaRecap = {
    show: (i) => show(i), pausar: (on) => { pausa = on; },
    // Para el video (recap-video.js).
    card, year: () => year, actual: () => idx, pantallas: () => lista.map(x => ({ tema: x.tema, gotitas: x.gotitas || 0 })),
    pintar: (i) => pintar(i),
  };

  if (window.RecapSonido) RecapSonido.montar(card);
  load().then(() => {
    if (q.has('pantalla')) { show(+q.get('pantalla') - 1); pausa = true; }
  });
})();
