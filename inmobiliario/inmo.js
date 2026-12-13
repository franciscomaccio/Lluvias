// Mercado inmobiliario de Córdoba 1983–2026.
// Lee inmo_precios e inmo_macro de Supabase y dibuja todo con d3.
// Los filtros viven en la URL (?zona=…&tipo=…), así una vista se puede compartir.
(() => {
  const DEF = { zona: 'Promedio Córdoba Capital', tipo: 'Departamento', ref: 'blue', metrica: 'ambas', costo: 'privado', desde: 1983, hasta: 2026, pmin: null, pmax: null };
  // Costo de construcción: obra privada (por defecto) o vivienda social tipo del ICC-Cba.
  const COSTO = {
    privado: { campo: 'costo_privado_usd_oficial_m2', cal: 'calidad_costo_privado', txt: 'obra privada, costo directo (sin IVA, terreno ni honorarios)' },
    social: { campo: 'costo_usd_oficial_m2', cal: 'calidad_costo', txt: 'vivienda social tipo de 50 m² (ICC-Cba)' },
  };
  const REF = { blue: 'dólar blue / billete', oficial: 'dólar oficial', accesible: 'dólar accesible', constante: 'dólares de 2026' };
  const $ = (id) => document.getElementById(id);
  const num = (v) => Math.round(v).toLocaleString('es-AR');
  const usd = (v) => 'US$ ' + num(v);
  const pct = (v) => (v > 0 ? '+' : '') + v.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
  const veces = (v) => v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '×';
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  let MERCADO = [], MACRO = [], ANIOS = [], ZONAS = [];

  // ---------- Filtros (en la URL) ----------
  function leerParams() {
    const q = new URLSearchParams(location.search), p = { ...DEF };
    for (const k of Object.keys(DEF)) if (q.has(k) && q.get(k) !== '') p[k] = q.get(k);
    p.desde = Number(p.desde) || DEF.desde; p.hasta = Number(p.hasta) || DEF.hasta;
    p.pmin = p.pmin == null ? null : Number(p.pmin); p.pmax = p.pmax == null ? null : Number(p.pmax);
    if (!ZONAS.includes(p.zona) && ZONAS.length) p.zona = DEF.zona;
    if (!['Departamento', 'Casa', 'Oficina'].includes(p.tipo)) p.tipo = DEF.tipo;
    if (!REF[p.ref]) p.ref = DEF.ref;
    if (!['ambas', 'venta', 'costo'].includes(p.metrica)) p.metrica = DEF.metrica;
    if (!COSTO[p.costo]) p.costo = DEF.costo;
    return p;
  }
  let P = { ...DEF };
  function setParams(cambios) {
    P = { ...P, ...cambios };
    if (P.desde > P.hasta) { if ('desde' in cambios) P.hasta = P.desde; else P.desde = P.hasta; }
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(P)) if (v != null && v !== '' && String(v) !== String(DEF[k])) q.set(k, v);
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
    render();
  }

  // ---------- Cálculos (los mismos del tablero original) ----------
  const macroDe = (anio) => MACRO.find((r) => r.anio === anio);
  function serie() {
    const cpiBase = macroDe(2026).cpi_us;
    return MERCADO
      .filter((r) => r.zona === P.zona && r.tipo === P.tipo && r.anio >= P.desde && r.anio <= P.hasta)
      .map((r) => {
        const k = macroDe(r.anio), c = COSTO[P.costo], costoOf = k[c.campo];
        let venta, costo;
        if (P.ref === 'oficial' || (P.ref === 'accesible' && !k.cepo)) { venta = r.venta_usd_m2 * k.brecha; costo = costoOf; }
        else { venta = r.venta_usd_m2; costo = costoOf / k.brecha; }
        if (P.ref === 'constante') { const f = cpiBase / k.cpi_us; venta *= f; costo *= f; }
        return { anio: r.anio, venta: Math.round(venta), costo: Math.round(costo), ratio: Math.round((venta / costo) * 100) / 100,
          calidad_venta: r.calidad, calidad_costo: k[c.cal], cepo: k.cepo, hito: k.hito || '' };
      })
      .sort((a, b) => a.anio - b.anio);
  }
  function kpis(s) {
    if (!s.length) return null;
    const a = s[0], z = s[s.length - 1];
    const prom = s.reduce((t, r) => t + r.ratio, 0) / s.length;
    return { anio_ini: a.anio, anio_fin: z.anio, venta_ini: a.venta, venta_fin: z.venta,
      var_venta: Math.round((z.venta / a.venta - 1) * 1000) / 10, costo_fin: z.costo,
      ratio_fin: z.ratio, ratio_prom: Math.round(prom * 100) / 100 };
  }
  function ranking() {
    const anio = P.hasta, k = macroDe(anio), k26 = macroDe(2026);
    const pmin = P.pmin == null ? -Infinity : P.pmin, pmax = P.pmax == null ? Infinity : P.pmax;
    let f = 1;
    if (P.ref === 'oficial' || (P.ref === 'accesible' && !k.cepo)) f = k.brecha;
    if (P.ref === 'constante') f = k26.cpi_us / k.cpi_us;
    return MERCADO
      .filter((r) => r.tipo === P.tipo && r.anio === anio)
      .map((r) => ({ zona: r.zona, venta: Math.round(r.venta_usd_m2 * f) }))
      .filter((r) => r.venta >= pmin && r.venta <= pmax)
      .sort((a, b) => b.venta - a.venta);
  }

  // ---------- Ayudas de dibujo ----------
  function tip(el) {
    let t = el.querySelector('.cba-tip');
    if (!t) { t = document.createElement('div'); t.className = 'cba-tip'; el.appendChild(t); }
    t.style.display = 'none';
    return t;
  }
  // Como en los gráficos del clima: el cartel va arriba del gráfico, centrado en el año
  // marcado, así el dedo no lo tapa. Se acomoda para no salirse por los costados.
  function placeTip(el, t, x) {
    t.style.display = 'block';
    const w = t.offsetWidth, W = el.clientWidth;
    t.style.left = Math.max(0, Math.min(W - w, x - w / 2)) + 'px';
  }
  // Todo el alto del gráfico responde al dedo o al mouse (no solo la zona de las líneas):
  // se toma solo la posición horizontal. pan-y en el CSS deja seguir scrolleando la página.
  function seguir(svg, W, mover, salir) {
    const nodo = svg.node();
    const fn = (ev) => {
      const rc = nodo.getBoundingClientRect();
      mover((ev.clientX - rc.left) * (W / rc.width), rc.width / W);
    };
    nodo.addEventListener('pointerdown', fn);
    nodo.addEventListener('pointermove', fn);
    nodo.addEventListener('pointerleave', salir);
    nodo.addEventListener('pointercancel', salir);
  }
  function linea(t, label, val, est) {
    const row = document.createElement('div');
    const s = document.createElement('span'); s.className = 'cba-muted'; s.textContent = label + ': ';
    const b = document.createElement('b'); b.textContent = val;
    row.append(s, b);
    if (est) { const e = document.createElement('span'); e.className = 'cba-muted'; e.textContent = ' (est.)'; row.append(e); }
    t.appendChild(row);
  }
  function msg(el, text) {
    el.replaceChildren();
    const p = document.createElement('p'); p.className = 'cba-sub'; p.textContent = text; el.appendChild(p);
  }

  // ---------- Dibujo ----------
  function dibujarTextos(k) {
    const set = (id, v) => { $(id).textContent = v; };
    set('lede-zona', P.zona); set('lede-tipo', P.tipo.toLowerCase()); set('lede-ref', REF[P.ref]); set('k-ref', REF[P.ref]); set('k-costo-tipo', COSTO[P.costo].txt);
    set('rk-anio', String(P.hasta));
    if (!k) { ['lede-ini', 'lede-fin', 'lede-a0', 'lede-a1', 'lede-var', 'k-venta', 'k-var', 'k-costo', 'k-ratio', 'k-ratio-prom'].forEach((id) => set(id, '—')); return; }
    set('lede-ini', usd(k.venta_ini)); set('lede-fin', usd(k.venta_fin));
    set('lede-a0', String(k.anio_ini)); set('lede-a1', String(k.anio_fin)); set('lede-var', pct(k.var_venta));
    set('k-venta', usd(k.venta_fin)); set('k-var', pct(k.var_venta)); set('k-costo', usd(k.costo_fin));
    set('k-ratio', veces(k.ratio_fin)); set('k-ratio-prom', veces(k.ratio_prom));
    $('k-var').style.color = k.var_venta >= 0 ? 'var(--ok)' : 'var(--bad)';
  }

  function chartEvol(rows) {
    const el = $('chart-evol');
    if (!rows.length) return msg(el, 'No hay datos para estos filtros.');
    const series = [];
    if (P.metrica !== 'costo') series.push({ key: 'venta', cal: 'calidad_venta', label: 'Venta', color: css('--c-venta') });
    if (P.metrica !== 'venta') series.push({ key: 'costo', cal: 'calidad_costo', label: 'Construcción', color: css('--c-costo') });
    el.replaceChildren();
    const W = el.clientWidth || 600, H = 300, m = { t: 10, r: 12, b: 26, l: 52 };
    const x = d3.scaleLinear().domain(d3.extent(rows, (r) => r.anio)).range([m.l, W - m.r]);
    const ymax = d3.max(rows, (r) => d3.max(series, (s) => r[s.key])) || 1;
    const y = d3.scaleLinear().domain([0, ymax * 1.08]).nice().range([H - m.b, m.t]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H)
      .attr('role', 'img').attr('aria-label', 'Evolución anual del precio de venta y del costo de construcción en dólares por metro cuadrado');
    const bw = rows.length > 1 ? Math.max(1, x(rows[0].anio + 1) - x(rows[0].anio)) : 10;
    svg.append('g').selectAll('rect').data(rows.filter((r) => r.cepo)).join('rect')
      .attr('x', (r) => x(r.anio) - bw / 2).attr('width', bw).attr('y', m.t).attr('height', H - m.b - m.t)
      .style('fill', 'var(--muted-fill)').style('opacity', 0.25);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(''));
    const nT = Math.max(2, Math.min(10, Math.floor((W - m.l - m.r) / 55)));
    svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.min(nT, rows.length)).tickFormat(d3.format('d')));
    svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((v) => num(v)));
    series.forEach((s) => {
      svg.append('path').datum(rows).attr('fill', 'none').style('stroke', s.color).attr('stroke-width', 2)
        .attr('d', d3.line().x((r) => x(r.anio)).y((r) => y(r[s.key])));
      svg.append('g').selectAll('circle').data(rows).join('circle')
        .attr('cx', (r) => x(r.anio)).attr('cy', (r) => y(r[s.key])).attr('r', W < 500 ? 2.2 : 3)
        .style('fill', (r) => (r[s.cal] === 'dato' ? s.color : 'var(--panel)'))
        .style('stroke', s.color).attr('stroke-width', 1.4);
    });
    const guide = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--ref)').style('display', 'none');
    const t = tip(el);
    const [a0, a1] = x.domain();
    seguir(svg, W, (px, k) => {
        const yr = Math.max(a0, Math.min(a1, Math.round(x.invert(px))));
        const r = rows.find((q) => q.anio === yr); if (!r) return;
        guide.attr('x1', x(yr)).attr('x2', x(yr)).style('display', null);
        t.replaceChildren();
        const h = document.createElement('div'); h.style.fontWeight = '600'; h.textContent = String(yr) + (r.hito ? ' · ' + r.hito : ''); t.appendChild(h);
        series.forEach((s) => linea(t, s.label, 'US$ ' + num(r[s.key]) + '/m²', r[s.cal] !== 'dato'));
        if (series.length === 2) linea(t, 'Venta ÷ costo', r.ratio.toLocaleString('es-AR') + '×');
        if (r.cepo) linea(t, 'Cambio', 'con cepo');
        placeTip(el, t, x(yr) * k);
      }, () => { guide.style('display', 'none'); t.style.display = 'none'; });
  }

  function chartRatio(rows) {
    const el = $('chart-ratio');
    if (!rows.length) return msg(el, 'No hay datos para estos filtros.');
    el.replaceChildren();
    const color = css('--c-ratio');
    const W = el.clientWidth || 400, H = 220, m = { t: 10, r: 12, b: 26, l: 40 };
    const x = d3.scaleLinear().domain(d3.extent(rows, (r) => r.anio)).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.ratio) * 1.1]).nice().range([H - m.b, m.t]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H)
      .attr('role', 'img').attr('aria-label', 'Relación entre precio de venta y costo de construcción por año');
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(''));
    const nT = Math.max(2, Math.min(8, Math.floor((W - m.l - m.r) / 55)));
    svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.min(nT, rows.length)).tickFormat(d3.format('d')));
    svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat((v) => v + '×'));
    svg.append('path').datum(rows).attr('fill', 'none').style('stroke', color).attr('stroke-width', 2)
      .attr('d', d3.line().x((r) => x(r.anio)).y((r) => y(r.ratio)));
    const dot = svg.append('circle').attr('r', 4).style('fill', color).style('display', 'none');
    const t = tip(el);
    const [a0, a1] = x.domain();
    seguir(svg, W, (px, k) => {
        const yr = Math.max(a0, Math.min(a1, Math.round(x.invert(px))));
        const r = rows.find((q) => q.anio === yr); if (!r) return;
        dot.attr('cx', x(r.anio)).attr('cy', y(r.ratio)).style('display', null);
        t.replaceChildren();
        const h = document.createElement('div'); h.style.fontWeight = '600'; h.textContent = String(r.anio); t.appendChild(h);
        linea(t, 'Venta ÷ costo', r.ratio.toLocaleString('es-AR') + '×', r.calidad_venta !== 'dato' || r.calidad_costo !== 'dato');
        placeTip(el, t, x(r.anio) * k);
      }, () => { dot.style('display', 'none'); t.style.display = 'none'; });
  }

  function chartZonas(rows) {
    const el = $('chart-zonas');
    if (!rows.length) return msg(el, 'Ninguna zona cae en ese rango de precio.');
    el.replaceChildren();
    const W = el.clientWidth || 400, rowH = 30, labelH = 14;
    const H = rows.length * (rowH + labelH) + 4;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.venta)]).range([0, W - 80]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H)
      .attr('role', 'img').attr('aria-label', 'Precio de venta por zona, de mayor a menor');
    const g = svg.selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * (rowH + labelH)})`)
      .style('cursor', 'pointer').on('click', (ev, r) => setParams({ zona: r.zona }));
    g.append('title').text('Ver esta zona');
    g.append('text').attr('y', labelH - 2).style('fill', 'var(--muted)').style('font-size', '12px')
      .style('font-weight', (r) => (r.zona === P.zona ? '600' : null)).text((r) => r.zona);
    g.append('rect').attr('y', labelH + 2).attr('height', rowH - 12).attr('width', (r) => Math.max(1, x(r.venta))).attr('rx', 2)
      .style('fill', (r) => (r.zona === P.zona ? 'var(--c-venta)' : 'var(--muted-fill)'));
    g.append('text').attr('x', (r) => x(r.venta) + 6).attr('y', labelH + rowH / 2 + 2)
      .style('fill', 'var(--fg)').style('font-size', '12px').style('font-variant-numeric', 'tabular-nums')
      .text((r) => 'US$ ' + num(r.venta));
  }

  function tabla(rows) {
    $('tabla-body').replaceChildren(...rows.slice().reverse().map((r) => {
      const tr = document.createElement('tr');
      [
        [String(r.anio), false],
        [num(r.venta), r.calidad_venta !== 'dato'],
        [num(r.costo), r.calidad_costo !== 'dato'],
        [r.ratio.toLocaleString('es-AR', { minimumFractionDigits: 2 }), r.calidad_venta !== 'dato' || r.calidad_costo !== 'dato'],
        [r.hito + (r.cepo ? (r.hito ? ' · ' : '') + 'cepo' : ''), false],
      ].forEach(([v, est]) => { const td = document.createElement('td'); td.textContent = v; if (est) td.className = 'cba-est'; tr.appendChild(td); });
      return tr;
    }));
  }

  function sincronizarControles() {
    const sync = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v == null ? '' : String(v); };
    sync('f-zona', P.zona); sync('f-tipo', P.tipo); sync('f-ref', P.ref); sync('f-metrica', P.metrica); sync('f-costo', P.costo);
    sync('f-desde', P.desde); sync('f-hasta', P.hasta); sync('f-pmin', P.pmin); sync('f-pmax', P.pmax);
  }

  function render() {
    if (!MERCADO.length) return;
    sincronizarControles();
    const s = serie();
    dibujarTextos(kpis(s));
    chartEvol(s);
    chartRatio(s);
    chartZonas(ranking());
    tabla(s);
  }

  // ---------- Controles ----------
  function armarControles() {
    $('f-zona').replaceChildren(...ZONAS.map((z) => new Option(z, z)));
    ['f-desde', 'f-hasta'].forEach((id) => $(id).replaceChildren(...ANIOS.map((y) => new Option(String(y), String(y)))));
    $('f-zona').addEventListener('change', (e) => setParams({ zona: e.target.value }));
    $('f-tipo').addEventListener('change', (e) => setParams({ tipo: e.target.value }));
    $('f-ref').addEventListener('change', (e) => setParams({ ref: e.target.value }));
    $('f-metrica').addEventListener('change', (e) => setParams({ metrica: e.target.value }));
    $('f-costo').addEventListener('change', (e) => setParams({ costo: e.target.value }));
    $('f-desde').addEventListener('change', (e) => setParams({ desde: Number(e.target.value) }));
    $('f-hasta').addEventListener('change', (e) => setParams({ hasta: Number(e.target.value) }));
    $('f-pmin').addEventListener('change', (e) => setParams({ pmin: e.target.value === '' ? null : Number(e.target.value) }));
    $('f-pmax').addEventListener('change', (e) => setParams({ pmax: e.target.value === '' ? null : Number(e.target.value) }));
    $('f-reset').addEventListener('click', () => setParams({ ...DEF }));
    let ancho = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== ancho) { ancho = innerWidth; render(); } });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
  }

  // ---------- Datos ----------
  async function traer(tabla, orden) {
    // PostgREST devuelve como mucho 1000 filas por pedido: se pide de a páginas.
    const filas = [];
    for (let desde = 0; ; desde += 1000) {
      const r = await fetch(`${window.INMO_SUPABASE_URL}/rest/v1/${tabla}?select=*&order=${orden}`, {
        headers: { apikey: window.INMO_SUPABASE_KEY, Authorization: 'Bearer ' + window.INMO_SUPABASE_KEY, Range: `${desde}-${desde + 999}` },
      });
      if (!r.ok) throw new Error(`${tabla}: HTTP ${r.status}`);
      const pag = await r.json();
      filas.push(...pag);
      if (pag.length < 1000) return filas;
    }
  }

  async function iniciar() {
    try {
      const [m, k] = await Promise.all([traer('inmo_precios', 'zona,tipo,anio'), traer('inmo_macro', 'anio')]);
      MERCADO = m.map((r) => ({ ...r, anio: Number(r.anio), venta_usd_m2: Number(r.venta_usd_m2) }));
      MACRO = k.map((r) => ({ ...r, anio: Number(r.anio), brecha: Number(r.brecha), cpi_us: Number(r.cpi_us),
        costo_usd_oficial_m2: Number(r.costo_usd_oficial_m2),
        costo_privado_usd_oficial_m2: Number(r.costo_privado_usd_oficial_m2), cepo: r.cepo === true }));
      ANIOS = MACRO.map((r) => r.anio).sort((a, b) => a - b);
      // Zonas en el orden en que se cargaron (promedio primero, Gran Córdoba al final).
      const orden = ['Promedio Córdoba Capital', 'Nueva Córdoba', 'Centro'];
      ZONAS = [...new Set(MERCADO.map((r) => r.zona))].sort((a, b) => {
        const ia = orden.indexOf(a), ib = orden.indexOf(b);
        if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        const ga = a.startsWith('Gran'), gb = b.startsWith('Gran');
        return ga !== gb ? (ga ? 1 : -1) : a.localeCompare(b, 'es');
      });
      armarControles();
      P = leerParams();
      render();
    } catch (e) {
      const el = $('estado'); el.hidden = false;
      el.textContent = 'No se pudieron cargar los datos (' + e.message + '). Probá recargar la página.';
    }
  }
  iniciar();
})();
