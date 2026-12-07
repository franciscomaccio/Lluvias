(() => {
  'use strict';

  const TZ = 'America/Argentina/Cordoba';
  const DAM_ORDER = ['San Roque', 'La Viña', 'Cruz del Eje', 'Los Molinos', 'Emb. Río III', 'La Quebrada', 'Pichanas', 'Dique El Cajón'];
  // Nombres más cortos para que entren en la tarjeta.
  const SHORT = { 'Emb. Río III': 'Río Tercero', 'Dique El Cajón': 'El Cajón' };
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
  const fmt = (v, d = 0) => Number(v).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const minus = (s) => s.replace('-', '−');
  // 'YYYY-MM-DD' -> Date al mediodía (evita corrimientos por zona horaria).
  const asDate = (s) => new Date(s + 'T12:00:00-03:00');
  const longDate = (s) => {
    const t = asDate(s).toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  const shortDate = (s) => asDate(s).toLocaleDateString('es-AR', { timeZone: TZ, day: 'numeric', month: 'short' }).replace('.', '');
  const todayStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const daysBetween = (a, b) => Math.round((asDate(b) - asDate(a)) / 86400000);
  const pctOf = (r) => r.spillway_level > 0 ? Math.max(0, Math.min(100, r.current_level / r.spillway_level * 100)) : 0;

  // Corte de una cuenca con agua, igual que en la sección de diques del pluviómetro.
  function basinSvg(pct, uid) {
    const W = 64, H = 128, top = 4, innerBottom = 118, innerH = innerBottom - top;
    const fillY = innerBottom - (pct / 100) * innerH;
    const basin = 'M5,' + top + ' L59,' + top + ' L46,112 Q32,124 18,112 L5,' + top + ' Z';
    const amp = 2.6;
    const wave = 'M0,' + fillY.toFixed(1) +
      ' C16,' + (fillY - amp).toFixed(1) + ' 16,' + (fillY + amp).toFixed(1) + ' 32,' + fillY.toFixed(1) +
      ' C48,' + (fillY - amp).toFixed(1) + ' 48,' + (fillY + amp).toFixed(1) + ' 64,' + fillY.toFixed(1) +
      ' L64,' + H + ' L0,' + H + ' Z';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="basin" aria-hidden="true">' +
      '<defs><linearGradient id="bg' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#9fd8f5"/><stop offset="55%" stop-color="#4f9fd0"/><stop offset="100%" stop-color="#1f5a85"/>' +
      '</linearGradient><clipPath id="bc' + uid + '"><path d="' + basin + '"/></clipPath></defs>' +
      '<path d="' + basin + '" fill="rgba(255,255,255,.06)"/>' +
      '<g clip-path="url(#bc' + uid + ')"><path d="' + wave + '" fill="url(#bg' + uid + ')"/></g>' +
      '<path d="' + basin + '" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/>' +
      '</svg>';
  }

  // Cambio de cota desde la medición anterior.
  function trend(cur, prev) {
    if (!prev) return '';
    const d = cur.current_level - prev.current_level;
    const cm = Math.round(d * 100);
    if (cm === 0) return '<span class="d-trend flat">= igual</span>';
    const txt = Math.abs(cm) < 100 ? fmt(Math.abs(cm)) + ' cm' : fmt(Math.abs(d), 2) + ' m';
    return '<span class="d-trend ' + (cm > 0 ? 'up' : 'down') + '">' + (cm > 0 ? '▲ ' : '▼ ') + txt + '</span>';
  }

  // ---------- Datos ----------
  let latest = null, prevDate = null, rows = [], prevByName = {};

  async function load() {
    const { data, error } = await client
      .from('dam_levels')
      .select('date, dam_name, spillway_level, current_level, diff')
      .order('date', { ascending: false })
      .limit(64);
    if (error || !data || !data.length) {
      setStatus('No se pudieron cargar los niveles de los diques.');
      maybeSync(null);
      return;
    }
    const num = (r) => ({ ...r, spillway_level: Number(r.spillway_level), current_level: Number(r.current_level), diff: Number(r.diff) });
    latest = data[0].date;
    rows = data.filter(r => r.date === latest).map(num);
    rows.sort((a, b) => {
      const ia = DAM_ORDER.indexOf(a.dam_name), ib = DAM_ORDER.indexOf(b.dam_name);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
    const prev = data.find(r => r.date !== latest);
    prevDate = prev ? prev.date : null;
    prevByName = {};
    data.filter(r => r.date === prevDate).forEach(r => { prevByName[r.dam_name] = num(r); });
    setStatus('');
    render();
    maybeSync(latest);
  }

  // Si no hay dato de hoy, le pide a la función que traiga el último publicado.
  let syncTried = false;
  async function maybeSync(last) {
    if (syncTried || last === todayStr()) return;
    syncTried = true;
    try {
      const { data, error } = await client.functions.invoke('dam-levels-sync');
      if (!error && data && data.ok) load();
    } catch (e) { /* sin conexión a la función: queda el último dato */ }
  }

  // ---------- Selección de dique (con su gráfico del año) ----------
  const slug = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let selected = decodeURIComponent(location.hash.slice(1)) || null; // slug del dique elegido
  const history_ = {}; // dam_name -> filas del año
  const yearOf = () => (latest || todayStr()).slice(0, 4);

  async function loadHistory(name) {
    const year = yearOf();
    const key = name + '|' + year;
    if (history_[key]) return history_[key];
    const { data, error } = await client
      .from('dam_levels')
      .select('date, current_level, spillway_level')
      .eq('dam_name', name)
      .gte('date', year + '-01-01')
      .lte('date', year + '-12-31')
      .order('date', { ascending: true });
    if (error) return null;
    history_[key] = (data || []).map(r => ({ date: r.date, level: Number(r.current_level), spill: Number(r.spillway_level) }));
    return history_[key];
  }

  function select(s) {
    selected = s === selected ? null : s;
    history.replaceState(null, '', selected ? '#' + selected : location.pathname + location.search);
    render();
  }
  $('grid').addEventListener('click', (e) => {
    const t = e.target.closest('.d-tile');
    if (t) select(t.dataset.key);
  });

  // ---------- Render ----------
  const nm = (r) => esc(SHORT[r.dam_name] || r.dam_name);

  function render() {
    if (!latest) return;
    $('c-date').textContent = 'Niveles del ' + longDate(latest).toLowerCase();
    const age = daysBetween(latest, todayStr());
    $('c-upd').classList.toggle('stale', age > 3);
    $('c-age').textContent = age <= 0 ? 'actualizado hoy' : age === 1 ? 'actualizado ayer' : 'actualizado ' + shortDate(latest);

    const pcts = rows.map(pctOf);
    const sel = rows.find(r => slug(r.dam_name) === selected) || null;
    card.classList.toggle('picked', !!sel);
    $('chart-sec').hidden = !sel;

    if (sel) {
      const p = pctOf(sel);
      const spill = sel.diff >= 0;
      $('h-label').textContent = sel.dam_name;
      $('v-avg').textContent = fmt(p);
      $('v-max').innerHTML = 'Cota <b>' + fmt(sel.current_level, 2) + '</b> de ' + fmt(sel.spillway_level, 2) + ' m';
      $('v-min').innerHTML = spill ? 'Vertiendo <b>+' + fmt(sel.diff, 2) + ' m</b>' : 'Faltan <b>' + fmt(Math.abs(sel.diff), 2) + ' m</b>';
      $('chart-title').textContent = 'Cota en ' + yearOf() + ' · metros';
      const name = sel.dam_name;
      const cached = history_[name + '|' + yearOf()];
      if (cached) renderChart(cached);
      else {
        $('chart').innerHTML = '';
        loadHistory(name).then(h => { if (selected === slug(name)) { if (h) renderChart(h); else $('chart').innerHTML = ''; } });
      }
    } else {
      const avg = pcts.reduce((a, b) => a + b, 0) / pcts.length;
      const iMax = pcts.indexOf(Math.max(...pcts));
      const iMin = pcts.indexOf(Math.min(...pcts));
      $('h-label').textContent = 'Llenado promedio';
      $('v-avg').textContent = fmt(avg);
      $('v-max').innerHTML = 'Más lleno <b>' + nm(rows[iMax]) + ' ' + fmt(pcts[iMax]) + '%</b>';
      $('v-min').innerHTML = 'Más bajo <b>' + nm(rows[iMin]) + ' ' + fmt(pcts[iMin]) + '%</b>';
    }

    // Con un dique elegido, las tarjetas pasan a una versión compacta (nombre y %).
    $('grid').innerHTML = rows.map((r, i) => {
      const key = slug(r.dam_name);
      const head = '<button type="button" class="d-tile' + (key === selected ? ' on' : '') + '" data-key="' + key + '" aria-label="Ver la evolución de ' + esc(r.dam_name) + '">';
      if (sel) {
        return head + '<div class="t-label">' + nm(r) + '</div>' +
          '<div class="d-pct sm">' + fmt(pcts[i]) + '<small>%</small></div></button>';
      }
      const spill = r.diff >= 0;
      return head +
        '<div class="d-top"><div class="t-label">' + nm(r) + '</div>' + trend(r, prevByName[r.dam_name]) + '</div>' +
        '<div class="d-mid"><div class="d-pct">' + fmt(pcts[i]) + '<small>%</small></div>' + basinSvg(pcts[i], i) + '</div>' +
        '<div class="d-sub"><b>' + fmt(r.current_level, 2) + '</b> de ' + fmt(r.spillway_level, 2) + ' m</div>' +
        '<div class="d-sub ' + (spill ? 'spill' : '') + '">' + (spill
          ? 'Vertiendo <b>+' + fmt(r.diff, 2) + ' m</b>'
          : 'Faltan <b>' + fmt(Math.abs(r.diff), 2) + ' m</b>') + '</div>' +
        '</button>';
    }).join('');
    $('foot-note').textContent = sel ? 'Punteado: cota vertedero y períodos sin datos'
      : (prevDate ? 'Flechas: cambio desde el ' + shortDate(prevDate) : '');
  }

  // Cota del año (eje de tiempo enero–diciembre) con la cota vertedero punteada.
  const MONTHS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  function renderChart(h) {
    const wrap = $('chart');
    if (!h.length) { wrap.innerHTML = '<div class="d-empty">Sin datos en ' + yearOf() + '.</div>'; return; }
    const W = 912, H = 600, PAD_T = 60, PAD_B = 56;
    const year = Number(yearOf());
    const t0 = Date.UTC(year, 0, 1), t1 = Date.UTC(year + 1, 0, 1);
    const tx = (d) => ((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - t0) / (t1 - t0)) * W;
    const spillV = h[h.length - 1].spill;
    const vals = h.map(r => r.level);
    let lo = Math.min(...vals, spillV), hi = Math.max(...vals, spillV);
    const pad = Math.max(0.3, (hi - lo) * 0.12);
    lo -= pad; hi += pad;
    const y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
    const xy = h.map(r => [tx(r.date), y(r.level)]);
    // Donde faltan datos más de 30 días, la línea se corta y el hueco va punteado.
    const GAP = 30 * 86400000;
    const gapAt = (i) => i > 0 && (asDate(h[i].date) - asDate(h[i - 1].date)) > GAP;
    const line = xy.map((q, i) => (i && !gapAt(i) ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const gaps = xy.map((q, i) => gapAt(i) ? '<line x1="' + xy[i - 1][0].toFixed(1) + '" y1="' + xy[i - 1][1].toFixed(1) + '" x2="' + q[0].toFixed(1) + '" y2="' + q[1].toFixed(1) +
      '" stroke="#7cc4ec" stroke-opacity=".45" stroke-width="3" stroke-dasharray="4 12" stroke-linecap="round"/>' : '').join('');
    const solid = xy.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const base = H - PAD_B;
    const area = solid + ' L' + xy[xy.length - 1][0].toFixed(1) + ' ' + base + ' L' + xy[0][0].toFixed(1) + ' ' + base + ' Z';
    const ys = y(spillV);
    const iMax = vals.indexOf(Math.max(...vals));
    const iMin = vals.indexOf(Math.min(...vals));
    const label = (i, above) => {
      const [px, py] = xy[i];
      const anchor = px < 80 ? 'start' : (px > W - 80 ? 'end' : 'middle');
      return '<circle cx="' + px + '" cy="' + py + '" r="8" fill="#7cc4ec" stroke="#0c1820" stroke-width="4"/>' +
        '<text x="' + px + '" y="' + (above ? py - 20 : py + 40) + '" text-anchor="' + anchor + '" fill="#f2f6f8" font-size="28" font-family="IBM Plex Mono, monospace">' + fmt(vals[i], 2) + '</text>';
    };
    const months = MONTHS.map((m, i) => '<text class="bar-label" x="' + (((i + 0.5) / 12) * W).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + m + '</text>').join('');
    const last = xy[xy.length - 1];
    wrap.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Cota del dique en ' + year + ', entre ' + fmt(vals[iMin], 2) + ' y ' + fmt(vals[iMax], 2) + ' m">' +
      '<defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4ec" stop-opacity=".30"/><stop offset="1" stop-color="#7cc4ec" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" y1="' + base + '" x2="' + W + '" y2="' + base + '" stroke="rgba(255,255,255,.12)" stroke-width="2"/>' +
      '<line x1="0" y1="' + ys.toFixed(1) + '" x2="' + W + '" y2="' + ys.toFixed(1) + '" stroke="#9fd8f5" stroke-opacity=".6" stroke-width="3" stroke-dasharray="12 10"/>' +
      '<text x="' + W + '" y="' + (ys - 12).toFixed(1) + '" text-anchor="end" fill="#9fd8f5" font-size="24" font-family="IBM Plex Mono, monospace">vertedero ' + fmt(spillV, 2) + '</text>' +
      '<path d="' + area + '" fill="url(#dg)"/>' +
      gaps + '<path d="' + line + '" fill="none" stroke="#7cc4ec" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>' +
      label(iMax, true) + (iMin !== iMax ? label(iMin, false) : '') +
      (iMax !== h.length - 1 && iMin !== h.length - 1 ? '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="8" fill="#f2f6f8" stroke="#0c1820" stroke-width="4"/>' : '') +
      months +
      '<line class="xh" x1="0" x2="0" y1="0" y2="' + base + '" stroke="rgba(255,255,255,.4)" stroke-width="2" visibility="hidden"/>' +
      '<circle class="xp" r="9" fill="#7cc4ec" stroke="#0c1820" stroke-width="4" visibility="hidden"/>' +
      '</svg><div class="tip" hidden></div>';

    // Al tocar o pasar el mouse: línea vertical con la fecha y la cota de ese día.
    hoverCursor(wrap, W, xy, (i) => shortDate(h[i].date) + ' · ' + fmt(vals[i], 2) + ' m' +
      (vals[i] >= h[i].spill ? ' · vierte +' + fmt(vals[i] - h[i].spill, 2) : ' · faltan ' + fmt(h[i].spill - vals[i], 2)) + ' m');
  }

  // Marcador al tocar el gráfico (igual que Estación y Adentro): busca el punto más cercano en x.
  function hoverCursor(wrap, W, xy, text) {
    const svg = wrap.querySelector('svg');
    const xh = wrap.querySelector('.xh');
    const xp = wrap.querySelector('.xp');
    const tip = wrap.querySelector('.tip');
    function show(e) {
      const rc = svg.getBoundingClientRect();
      const px = Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width)) * W;
      let i = 0;
      xy.forEach((q, k) => { if (Math.abs(q[0] - px) < Math.abs(xy[i][0] - px)) i = k; });
      const [qx, qy] = xy[i];
      xh.setAttribute('x1', qx); xh.setAttribute('x2', qx); xh.setAttribute('visibility', 'visible');
      xp.setAttribute('cx', qx); xp.setAttribute('cy', qy); xp.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.style.left = Math.min(85, Math.max(15, qx / W * 100)) + '%';
      tip.textContent = text(i);
    }
    function hide() { xh.setAttribute('visibility', 'hidden'); xp.setAttribute('visibility', 'hidden'); tip.hidden = true; }
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerleave', hide);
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
      const file = new File([blob], 'diques-' + (latest || todayStr()) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Diques de Córdoba' });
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
  setInterval(load, 30 * 60 * 1000);
})();
