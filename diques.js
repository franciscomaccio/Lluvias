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

  // ---------- Render ----------
  function render() {
    if (!latest) return;
    $('c-date').textContent = 'Niveles del ' + longDate(latest).toLowerCase();
    const age = daysBetween(latest, todayStr());
    $('c-upd').classList.toggle('stale', age > 3);
    $('c-age').textContent = age <= 0 ? 'actualizado hoy' : age === 1 ? 'actualizado ayer' : 'actualizado ' + shortDate(latest);

    const pcts = rows.map(pctOf);
    const avg = pcts.reduce((a, b) => a + b, 0) / pcts.length;
    const iMax = pcts.indexOf(Math.max(...pcts));
    const iMin = pcts.indexOf(Math.min(...pcts));
    const nm = (r) => esc(SHORT[r.dam_name] || r.dam_name);
    $('v-avg').textContent = fmt(avg);
    $('v-max').innerHTML = 'Más lleno <b>' + nm(rows[iMax]) + ' ' + fmt(pcts[iMax]) + '%</b>';
    $('v-min').innerHTML = 'Más bajo <b>' + nm(rows[iMin]) + ' ' + fmt(pcts[iMin]) + '%</b>';

    $('grid').innerHTML = rows.map((r, i) => {
      const spill = r.diff >= 0;
      return '<div class="d-tile">' +
        '<div class="d-top"><div class="t-label">' + nm(r) + '</div>' + trend(r, prevByName[r.dam_name]) + '</div>' +
        '<div class="d-mid"><div class="d-pct">' + fmt(pcts[i]) + '<small>%</small></div>' + basinSvg(pcts[i], i) + '</div>' +
        '<div class="d-sub"><b>' + fmt(r.current_level, 2) + '</b> de ' + fmt(r.spillway_level, 2) + ' m</div>' +
        '<div class="d-sub ' + (spill ? 'spill' : '') + '">' + (spill
          ? 'Vertiendo <b>+' + fmt(r.diff, 2) + ' m</b>'
          : 'Faltan <b>' + fmt(Math.abs(r.diff), 2) + ' m</b>') + '</div>' +
        '</div>';
    }).join('');
    $('foot-note').textContent = prevDate ? 'Flechas: cambio desde el ' + shortDate(prevDate) : '';
  }

  function setStatus(t) { $('status').textContent = t; }

  // ---------- Modo historia y compartir ----------
  const modeBtn = $('mode-btn');
  function setStory(on) {
    document.body.classList.toggle('story', on);
    modeBtn.textContent = on ? 'Salir' : 'Modo historia';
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
