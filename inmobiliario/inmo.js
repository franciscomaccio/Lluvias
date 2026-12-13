// Mercado inmobiliario de Córdoba 1983–2026.
// Copia del tablero de Claude: mismos cálculos, leyendo de Supabase (inmo_precios, inmo_macro).
// Los filtros viven en la dirección (?zona=…&tipo=…), así una vista se puede compartir.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const DEF = { zona: 'Promedio Córdoba Capital', tipo: 'Departamento', ref: 'blue', metrica: 'ambas', desde: 1983, hasta: 2026, pmin: null, pmax: null };
  const REF = { blue: 'dólar blue / billete', oficial: 'dólar oficial', accesible: 'dólar accesible', constante: 'dólares de 2026' };
  const ZONAS = [
    'Promedio Córdoba Capital', 'Nueva Córdoba', 'Centro',
    'Norte residencial (Cerro, Urca, V. Belgrano, Argüello)', 'Este (General Paz, Juniors)',
    'Oeste (Alberdi, Alto Alberdi)', 'Norte tradicional (Alta Córdoba, Cofico)',
    'Sur (Jardín, V. Revol, Manantiales)', 'Periferia (Empalme, V. Libertador, Ruta 20)',
    'Gran Córdoba: Sierras Chicas (V. Allende, Mendiolaza)', 'Gran Córdoba: La Calera / Malagueño',
  ];
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const num = (v) => Math.round(v).toLocaleString('es-AR');
  const usd = (v) => 'US$ ' + num(v);
  const pct = (v) => (v > 0 ? '+' : '') + v.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
  const veces = (v) => v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '×';

  let mercado = [], macro = [], porAnio = new Map(), anios = [];

  // ---------- Filtros en la dirección ----------
  function params() {
    const q = new URLSearchParams(location.search), p = { ...DEF };
    for (const k of ['zona', 'tipo', 'ref', 'metrica']) if (q.get(k)) p[k] = q.get(k);
    for (const k of ['desde', 'hasta']) if (q.get(k) && !isNaN(+q.get(k))) p[k] = +q.get(k);
    for (const k of ['pmin', 'pmax']) if (q.get(k) !== null && q.get(k) !== '' && !isNaN(+q.get(k))) p[k] = +q.get(k);
    if (!ZONAS.includes(p.zona)) p.zona = DEF.zona;
    if (!['Departamento', 'Casa', 'Oficina'].includes(p.tipo)) p.tipo = DEF.tipo;
    if (!REF[p.ref]) p.ref = DEF.ref;
    if (!['ambas', 'venta', 'costo'].includes(p.metrica)) p.metrica = DEF.metrica;
    if (anios.length) {
      const lo = anios[0], hi = anios[anios.length - 1];
      p.desde = Math.min(hi, Math.max(lo, p.desde)); p.hasta = Math.min(hi, Math.max(lo, p.hasta));
    }
    if (p.desde > p.hasta) p.desde = p.hasta;
    return p;
  }
  function setParams(cambios) {
    const p = { ...params(), ...cambios }, q = new URLSearchParams(location.search);
    for (const k of Object.keys(DEF)) {
      if (p[k] === null || p[k] === '' || p[k] === DEF[k]) q.delete(k); else q.set(k, p[k]);
    }
    const s = q.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
    render();
  }

  // ---------- Cálculos (idénticos al tablero) ----------
  const esCepo = (k) => k.cepo === true || k.cepo === 'true';
  function serie(p) {
    const cpiBase = Number(porAnio.get(2026).cpi_us);
    return mercado
      .filter((r) => r.zona === p.zona && r.tipo === p.tipo && r.anio >= p.desde && r.anio <= p.hasta)
      .map((r) => {
        const k = porAnio.get(r.anio), brecha = Number(k.brecha), cepo = esCepo(k);
        const ventaBillete = Number(r.venta_usd_m2), costoOficial = Number(k.costo_usd_oficial_m2);
        let venta, costo;
        if (p.ref === 'oficial' || (p.ref === 'accesible' && !cepo)) { venta = ventaBillete * brecha; costo = costoOficial; }
        else { venta = ventaBillete; costo = costoOficial / brecha; }
        if (p.ref === 'constante') { const f = cpiBase / Number(k.cpi_us); venta *= f; costo *= f; }
        return { anio: r.anio, venta: Math.round(venta), costo: Math.round(costo), ratio: Math.round((venta / costo) * 100) / 100,
          calidad_venta: r.calidad, calidad_costo: k.calidad_costo, cepo, hito: k.hito || '' };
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
  function ranking(p) {
    const k = porAnio.get(p.hasta), k26 = porAnio.get(2026);
    const pmin = p.pmin == null ? -Infinity : p.pmin, pmax = p.pmax == null ? Infinity : p.pmax;
    let f = 1;
    if (p.ref === 'oficial' || (p.ref === 'accesible' && !esCepo(k))) f = Number(k.brecha);
    if (p.ref === 'constante') f = Number(k26.cpi_us) / Number(k.cpi_us);
    return mercado
      .filter((r) => r.tipo === p.tipo && r.anio === p.hasta)
      .map((r) => ({ zona: r.zona, venta: Math.round(Number(r.venta_usd_m2) * f) }))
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
  function placeTip(el, t, x, y) {
    t.style.display = 'block';
    const w = t.offsetWidth, W = el.clientWidth;
    t.style.left = Math.max(0, Math.min(W - w, x + 12)) + 'px';
    t.style.top = Math.max(0, y - 10) + 'px';
  }
  function line(t, label, val, est) {
    const row = document.createElement('div');
    const s = document.createElement('span'); s.className = 'cba-muted'; s.textContent = label + ': ';
    const b = document.createElement('b'); b.textContent = val;
    row.append(s, b);
    if (est) { const e = document.createElement('span'); e.className = 'cba-muted'; e.textContent = ' (est.)'; row.append(e); }
    t.appendChild(row);
  }
  function header(t, text) {
    t.replaceChildren();
    const h = document.createElement('div'); h.style.fontWeight = '600'; h.textContent = text; t.appendChild(h);
  }
  function msg(el, text, cls) {
    el.replaceChildren();
    const p = document.createElement('p'); p.className = cls || 'cba-sub'; p.textContent = text; el.appendChild(p);
  }

  // ---------- Gráficos ----------
  function chartEvol(el, rows, p) {
    if (!rows.length) return msg(el, 'No hay datos para estos filtros.');
    const series = [];
    if (p.metrica !== 'costo') series.push({ key: 'venta', cal: 'calidad_venta', label: 'Venta', color: css('--c-venta') });
    if (p.metrica !== 'venta') series.push({ key: 'costo', cal: 'calidad_costo', label: 'Construcción', color: css('--c-costo') });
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
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.b - m.t)
      .attr('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [px, py] = d3.pointer(ev);
        const yr = Math.round(x.invert(px));
        const r = rows.find((q) => q.anio === yr); if (!r) return;
        guide.attr('x1', x(yr)).attr('x2', x(yr)).style('display', null);
        header(t, String(yr) + (r.hito ? ' · ' + r.hito : ''));
        series.forEach((s) => line(t, s.label, 'US$ ' + num(r[s.key]) + '/m²', r[s.cal] !== 'dato'));
        if (series.length === 2) line(t, 'Venta ÷ costo', r.ratio.toLocaleString('es-AR') + '×');
        if (r.cepo) line(t, 'Cambio', 'con cepo');
        placeTip(el, t, px * (el.clientWidth / W), py);
      })
      .on('pointerleave', () => { guide.style('display', 'none'); t.style.display = 'none'; });
  }

  function chartRatio(el, rows) {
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
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.b - m.t).attr('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [px, py] = d3.pointer(ev);
        const r = rows.find((q) => q.anio === Math.round(x.invert(px))); if (!r) return;
        dot.attr('cx', x(r.anio)).attr('cy', y(r.ratio)).style('display', null);
        header(t, String(r.anio));
        line(t, 'Venta ÷ costo', r.ratio.toLocaleString('es-AR') + '×', r.calidad_venta !== 'dato' || r.calidad_costo !== 'dato');
        placeTip(el, t, px * (el.clientWidth / W), py);
      })
      .on('pointerleave', () => { dot.style('display', 'none'); t.style.display = 'none'; });
  }

  function chartZonas(el, rows, p) {
    if (!rows.length) return msg(el, 'Ninguna zona cae en ese rango de precio.');
    el.replaceChildren();
    const W = el.clientWidth || 400, rowH = 30, labelH = 14;
    const H = rows.length * (rowH + labelH) + 4;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.venta)]).range([0, W - 80]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H)
      .attr('role', 'img').attr('aria-label', 'Precio de venta por zona, de mayor a menor');
    const g = svg.selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * (rowH + labelH)})`)
      .style('cursor', 'pointer').on('click', (ev, r) => setParams({ zona: r.zona }));
    g.append('title').text((r) => 'Ver ' + r.zona);
    g.append('text').attr('y', labelH - 2).style('fill', 'var(--muted)').style('font-size', '12px')
      .style('font-weight', (r) => (r.zona === p.zona ? '600' : null)).text((r) => r.zona);
    g.append('rect').attr('y', labelH + 2).attr('height', rowH - 12).attr('width', (r) => Math.max(1, x(r.venta))).attr('rx', 2)
      .style('fill', (r) => (r.zona === p.zona ? 'var(--c-venta)' : 'var(--muted-fill)'));
    g.append('text').attr('x', (r) => x(r.venta) + 6).attr('y', labelH + rowH / 2 + 2)
      .style('fill', 'var(--fg)').style('font-size', '12px').style('font-variant-numeric', 'tabular-nums')
      .text((r) => usd(r.venta));
  }

  function tabla(tb, rows) {
    tb.replaceChildren(...rows.slice().reverse().map((r) => {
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

  // ---------- Pintar todo ----------
  function render() {
    if (!macro.length) return;
    const p = params();
    for (const [id, v] of [['f-zona', p.zona], ['f-tipo', p.tipo], ['f-ref', p.ref], ['f-metrica', p.metrica],
      ['f-desde', p.desde], ['f-hasta', p.hasta], ['f-pmin', p.pmin ?? ''], ['f-pmax', p.pmax ?? '']]) {
      if (document.activeElement !== $(id)) $(id).value = String(v);
    }
    const s = serie(p), k = kpis(s);
    const txt = (id, v) => { $(id).textContent = v; };
    txt('lede-zona', p.zona); txt('lede-tipo', p.tipo.toLowerCase()); txt('lede-ref', REF[p.ref]); txt('k-ref', REF[p.ref]);
    txt('lede-ini', k ? usd(k.venta_ini) : '—'); txt('lede-fin', k ? usd(k.venta_fin) : '—');
    txt('lede-a0', k ? k.anio_ini : '—'); txt('lede-a1', k ? k.anio_fin : '—'); txt('rk-anio', k ? k.anio_fin : p.hasta);
    txt('lede-var', k ? pct(k.var_venta) : '—');
    txt('k-venta', k ? usd(k.venta_fin) : '—');
    txt('k-var', k ? pct(k.var_venta) : '—');
    $('k-var').style.color = k ? (k.var_venta >= 0 ? 'var(--ok)' : 'var(--bad)') : '';
    txt('k-costo', k ? usd(k.costo_fin) : '—');
    txt('k-ratio', k ? veces(k.ratio_fin) : '—'); txt('k-ratio-prom', k ? veces(k.ratio_prom) : '—');
    chartEvol($('chart-evol'), s, p);
    chartRatio($('chart-ratio'), s);
    chartZonas($('chart-zonas'), ranking(p), p);
    tabla($('tabla-body'), s);
  }

  // ---------- Datos ----------
  async function leer(tabla, select, orden) {
    const url = `${window.INMO_SUPABASE_URL}/rest/v1/${tabla}?select=${select}&order=${orden}`;
    const res = await fetch(url, { headers: { apikey: window.INMO_SUPABASE_KEY, Authorization: 'Bearer ' + window.INMO_SUPABASE_KEY, Range: '0-9999' } });
    if (!res.ok) throw new Error(tabla + ': ' + res.status);
    return res.json();
  }
  async function cargar() {
    try {
      const [m, k] = await Promise.all([
        leer('inmo_precios', 'anio,zona,tipo,venta_usd_m2,calidad', 'anio'),
        leer('inmo_macro', '*', 'anio'),
      ]);
      mercado = m.map((r) => ({ ...r, anio: Number(r.anio) }));
      macro = k.map((r) => ({ ...r, anio: Number(r.anio) }));
      porAnio = new Map(macro.map((r) => [r.anio, r]));
      anios = macro.map((r) => r.anio);
      for (const id of ['f-desde', 'f-hasta']) $(id).replaceChildren(...anios.map((y) => new Option(String(y), String(y))));
      $('estado').hidden = true;
      render();
    } catch (e) {
      console.error(e);
      $('estado').textContent = 'No se pudieron cargar los datos. Probá recargar la página.';
      $('estado').hidden = false;
    }
  }

  // ---------- Controles ----------
  $('f-zona').replaceChildren(...ZONAS.map((z) => new Option(z, z)));
  for (const k of ['zona', 'tipo', 'ref', 'metrica']) $('f-' + k).addEventListener('change', (e) => setParams({ [k]: e.target.value }));
  $('f-desde').addEventListener('change', (e) => {
    const v = +e.target.value, p = params();
    setParams(v > p.hasta ? { desde: v, hasta: v } : { desde: v });
  });
  $('f-hasta').addEventListener('change', (e) => {
    const v = +e.target.value, p = params();
    setParams(v < p.desde ? { desde: v, hasta: v } : { hasta: v });
  });
  for (const k of ['pmin', 'pmax']) $('f-' + k).addEventListener('change', (e) => setParams({ [k]: e.target.value === '' ? null : +e.target.value }));
  $('f-reset').addEventListener('click', () => {
    history.replaceState(null, '', location.pathname + location.hash);
    render();
  });
  let ancho = window.innerWidth;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - ancho) < 20) return;
    ancho = window.innerWidth; clearTimeout(window.__inmoR); window.__inmoR = setTimeout(render, 150);
  });
  window.addEventListener('popstate', render);

  cargar();
})();
