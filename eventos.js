// Cartel de eventos del año (solsticios, eclipses, lluvias de estrellas, fechas del clima):
// aparece al entrar el día del evento, una sola vez por dispositivo, con explicación y foto.
// El calendario está en eventos/AAAA.json (lo genera herramientas/generar-eventos.mjs) y los
// textos y fotos de cada tipo, en eventos/tipos.json.
// ./?evento=<id> abre ese evento siempre (lo usan los avisos al celular).
(() => {
  'use strict';
  const VISTOS = 'climaEventosVistos', CARTEL = 'climaEventosCartel', SESION = 'climaEventoSesion';
  const TZ = 'America/Argentina/Cordoba';
  const leer = (k, s) => { try { return (s || localStorage).getItem(k); } catch (e) { return null; } };
  const poner = (k, v, s) => { try { (s || localStorage).setItem(k, v); } catch (e) { /* sin almacenamiento */ } };
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const activado = () => leer(CARTEL) !== 'no';

  // ---------- Datos ----------
  const pedidos = {};
  function json(archivo) {
    if (!pedidos[archivo]) {
      pedidos[archivo] = fetch('eventos/' + archivo + '.json').then(r => { if (!r.ok) throw new Error(archivo + ' ' + r.status); return r.json(); });
      pedidos[archivo].catch(() => { delete pedidos[archivo]; }); // para poder reintentar
    }
    return pedidos[archivo];
  }
  const delAnio = (a) => json(String(a));

  function vistos() { try { return JSON.parse(leer(VISTOS)) || []; } catch (e) { return []; } }
  function marcarVisto(id) {
    const v = vistos();
    if (!v.includes(id)) poner(VISTOS, JSON.stringify(v.concat(id).slice(-60)));
  }

  // ---------- Cartel ----------
  let dlg = null;
  function crear() {
    dlg = document.createElement('dialog');
    dlg.className = 'info evento-dlg';
    dlg.setAttribute('aria-labelledby', 'ev-titulo');
    document.body.appendChild(dlg);
    // Se anota al tocar y también en 'close' (tecla Escape, botón Atrás): 'close' llega un instante después.
    const visto = () => { if (dlg.dataset.id) marcarVisto(dlg.dataset.id); };
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-cerrar]')) { visto(); dlg.close(); } });
    dlg.addEventListener('close', visto);
  }
  const fechaLarga = (f) => {
    const t = new Date(f + 'T12:00:00-03:00').toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };

  // ---------- Año nuevo: dibujo y lluvia del año que terminó ----------
  const num = (v) => Math.round(v).toLocaleString('es-AR');
  const conCero = (p) => String(p).padStart(2, '0');
  async function tabla(ruta) {
    const r = await fetch(SUPABASE_URL + '/rest/v1/' + ruta, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(ruta.split('?')[0] + ' ' + r.status);
    return r.json();
  }
  // Mismas cuentas que el Recap: registro de la zona principal y, si falta un día, lo que midió la estación.
  async function lluviaDelAnio(y) {
    const [zona] = await tabla('profiles?select=id&is_default=eq.true&limit=1');
    const rango = (c) => c + '=gte.' + (y - 1) + '-01-01&' + c + '=lte.' + y + '-12-31';
    const [reg, est] = await Promise.all([
      tabla('rain_entries?select=date,mm&user_id=eq.' + zona.id + '&' + rango('date')),
      tabla('station_daily?select=day,rain_mm&' + rango('day')),
    ]);
    const mm = new Map(est.map(r => [r.day, Number(r.rain_mm) || 0]));
    reg.forEach(r => mm.set(r.date, Number(r.mm)));
    const s = { total: 0, previo: 0, dias: 0, top: null, topMm: 0, seca: 0, enCurso: hoy() <= y + '-12-31' };
    let racha = 0;
    for (let t = Date.UTC(y - 1, 0, 1); ; t += 864e5) {
      const f = new Date(t), d = f.getUTCFullYear() + '-' + conCero(f.getUTCMonth() + 1) + '-' + conCero(f.getUTCDate());
      if (d > y + '-12-31' || d > hoy()) break;
      const v = mm.get(d) || 0;
      if (+d.slice(0, 4) < y) { s.previo += v; continue; }
      s.total += v;
      if (v >= 0.5) { s.dias++; racha = 0; } else s.seca = Math.max(s.seca, ++racha);
      if (v > s.topMm) { s.topMm = v; s.top = d; }
    }
    if (!s.total) throw new Error('sin lluvia de ' + y);
    return s;
  }
  function resumenLluvia(y, s) {
    const dif = s.total - s.previo;
    const top = new Date(s.top + 'T12:00:00-03:00').toLocaleDateString('es-AR', { timeZone: TZ, day: 'numeric', month: 'long' });
    const datos = [
      ['Días con lluvia', num(s.dias)],
      ['El día que más llovió', top + ', ' + num(s.topMm) + ' mm'],
      ['Más días seguidos sin lluvia', num(s.seca)],
    ];
    if (s.previo) datos.push(['Contra ' + (y - 1), Math.abs(dif) < 1 ? 'casi igual' : num(Math.abs(dif)) + ' mm ' + (dif > 0 ? 'más' : 'menos')]);
    return '<div class="ev-total"><span>' + (s.enCurso ? 'En ' + y + ' llovieron, hasta hoy' : 'En ' + y + ' llovieron') + '</span>' +
      '<b>' + num(s.total) + ' <small>mm</small></b>' +
      '<span>Son ' + num(s.total) + ' litros de agua en cada metro cuadrado de patio.</span></div>' +
      '<dl class="ev-datos ev-dos">' + datos.map(d => '<div><dt>' + esc(d[0]) + '</dt><dd>' + esc(d[1]) + '</dd></div>').join('') + '</dl>';
  }
  // Las sierras de noche, con la Vía Láctea, la Cruz del Sur y una estrella fugaz.
  function dibujoAnioNuevo(anio) {
    let estrellas = '';
    for (let i = 0, a = 7; i < 90; i++) {
      const azar = () => (a = a * 16807 % 2147483647) / 2147483647; // siempre el mismo cielo
      const x = azar() * 400, y = azar() * 165, r = .4 + azar() ** 3 * 1.3;
      estrellas += '<circle' + (i % 4 ? '' : ' class="ev-titila" style="animation-delay:-' + (i % 13 * .3).toFixed(1) + 's"') +
        ' cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(2) + '" opacity="' + (.45 + r * .3).toFixed(2) + '"/>';
    }
    const cruz = [[62, 28, 2], [70, 84, 2.4], [44, 62, 2.2], [84, 50, 1.9], [77, 65, 1.1]]
      .map(p => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '"/>').join('');
    return '<div class="ev-dibujo"><svg viewBox="0 0 400 230" role="img" aria-label="Cielo estrellado sobre las sierras, con el número ' + anio + '">' +
      '<defs><linearGradient id="ev-cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#071525"/><stop offset=".65" stop-color="#123a5c"/><stop offset="1" stop-color="#2b6a8c"/></linearGradient>' +
      '<linearGradient id="ev-estela"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>' +
      '<filter id="ev-bruma" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="14"/></filter></defs>' +
      '<rect width="400" height="230" fill="url(#ev-cielo)"/>' +
      '<ellipse cx="200" cy="78" rx="250" ry="20" transform="rotate(-24 200 78)" fill="#a9cdf0" opacity=".28" filter="url(#ev-bruma)"/>' +
      '<g fill="#fff">' + estrellas + cruz + '</g>' +
      '<g transform="translate(238 26) rotate(16)"><g class="ev-fugaz"><path d="M0 0L60 -.9A.9 .9 0 0 1 60 .9Z" fill="url(#ev-estela)"/></g></g>' +
      '<path fill="#0d2a40" d="M0 186L52 158L96 178L150 146L206 176L262 150L318 180L362 160L400 176V230H0Z"/>' +
      '<path fill="#081a28" d="M0 208Q60 184 124 203T262 200T400 196V230H0Z"/>' +
      '<text x="200" y="146" text-anchor="middle">' + anio + '</text></svg></div>';
  }

  async function mostrar(ev, solo) {
    const t = (await json('tipos'))[ev.tipo];
    if (!t) return;
    const anioNuevo = ev.tipo === 'anio-nuevo', anio = +ev.fecha.slice(0, 4) - 1; // anio: el que terminó
    const lluvia = anioNuevo ? await lluviaDelAnio(anio).then(s => resumenLluvia(anio, s)).catch(e => { console.error(e); return ''; }) : '';
    // Al entrar no se pone encima de otro cuadro que se haya abierto mientras cargaba.
    if (solo && document.querySelector('dialog[open]')) return;
    if (!dlg) crear();
    const f = t.foto;
    // Fuera del día del evento (desde Configuración), "Hoy" y "Esta noche" no corresponden.
    const ahora = Date.now(), enFecha = ahora >= Date.parse(ev.desde) && ahora < Date.parse(ev.hasta);
    let titulo = ev.titulo;
    if (!enFecha) {
      titulo = titulo.replace(/^(Hoy es|Esta noche:|Hoy) /, '');
      titulo = titulo.charAt(0).toUpperCase() + titulo.slice(1);
    }
    dlg.dataset.id = enFecha ? ev.id : ''; // mirarlo antes desde Configuración no cuenta como visto
    dlg.innerHTML = (anioNuevo ? dibujoAnioNuevo(anio + 1) : '') +
      (f ? '<figure class="ev-foto"><img src="eventos/fotos/' + esc(f.archivo) + '" alt="' + esc(f.alt) + '">' +
        '<figcaption>' + esc(f.nota) + '. Foto: <a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.autor) + '</a></figcaption></figure>' : '') +
      '<button type="button" class="ev-x" data-cerrar aria-label="Cerrar">×</button>' +
      '<div class="ev-cuerpo">' + (anioNuevo ? '' : '<p class="ev-fecha">' + esc(fechaLarga(ev.fecha)) + '</p>') +
      '<h2 id="ev-titulo">' + esc(titulo) + '</h2>' +
      (anioNuevo ? '<p class="ev-resumen">Gracias por acompañarnos, con lluvia o con sol.</p>' + lluvia
        : enFecha ? '<p class="ev-resumen">' + esc(ev.avisos[0].texto) + '</p>' : '') +
      (ev.datos.length ? '<dl class="ev-datos">' + ev.datos.map(d => '<div><dt>' + esc(d[0]) + '</dt><dd>' + esc(d[1]) + '</dd></div>').join('') + '</dl>' : '') +
      t.info.map(p => '<p>' + esc(p) + '</p>').join('') +
      (lluvia ? '<a class="tbtn ev-recap" data-cerrar href="recap.html?anio=' + anio + '">Ver el recap de ' + anio + '</a>' : '') +
      '<button type="button" class="tbtn primary ev-ok" data-cerrar>' + (anioNuevo ? '¡Feliz año!' : 'Entendido') + '</button></div>';
    const img = dlg.querySelector('img');
    if (img) img.addEventListener('error', () => img.closest('figure').remove());
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    dlg.querySelector('.ev-ok').focus({ preventScroll: true });
  }

  // ---------- Al entrar ----------
  async function revisar() {
    // Uno por día y por visita; nunca encima de otro cuadro ni en modo historia.
    if (!activado() || leer(SESION, sessionStorage) === hoy()) return;
    if (/[?&](historia|login)\b/.test(location.search) || document.querySelector('dialog[open]')) return;
    const ahora = Date.now(), ya = vistos();
    const ev = (await delAnio(hoy().slice(0, 4))).find(e =>
      ahora >= Date.parse(e.desde) && ahora < Date.parse(e.hasta) && !ya.includes(e.id));
    if (!ev || document.querySelector('dialog[open]') || document.body.classList.contains('story')) return;
    await mostrar(ev, true);
    poner(SESION, hoy(), sessionStorage);
  }
  const pedido = new URLSearchParams(location.search).get('evento');
  if (/^\d{4}-\d{2}-\d{2}-[a-z-]+$/.test(pedido || '')) {
    history.replaceState(null, '', location.pathname + location.hash);
    delAnio(pedido.slice(0, 4)).then(l => { const ev = l.find(e => e.id === pedido); if (ev) return mostrar(ev); }).catch(console.error);
  } else revisar().catch(() => {});
  // La app instalada queda abierta de un día para el otro: se revisa también al volver.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar().catch(() => {}); });

  // ---------- Sección "Eventos del año" de Configuración (la llama configuracion.js) ----------
  let caja = null, proximos = [];
  async function montar(seccion) {
    if (caja !== seccion) {
      caja = seccion;
      caja.addEventListener('change', (e) => { if (e.target.id === 'ev-on') poner(CARTEL, e.target.checked ? 'si' : 'no'); });
      caja.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ev]');
        if (b) mostrar(proximos[+b.dataset.ev]).catch(console.error);
      });
    }
    const anio = +hoy().slice(0, 4);
    const listas = await Promise.all([anio, anio + 1].map(a => delAnio(a).catch(() => [])));
    const ahora = Date.now();
    proximos = listas.flat().filter(e => Date.parse(e.hasta) > ahora && (e.tipo !== 'anio-nuevo' || e.fecha >= hoy())).slice(0, 5);
    const corta = (f) => new Date(f + 'T12:00:00-03:00').toLocaleDateString('es-AR', { timeZone: TZ, day: 'numeric', month: 'short' }).replace('.', '');
    caja.innerHTML = '<h3>Eventos del año</h3>' +
      '<label class="av-row av-main"><span><b>Mostrar un cartel al entrar</b>' +
      '<small>El día de cada evento, una sola vez en este dispositivo.</small></span>' +
      '<input type="checkbox" class="av-sw" id="ev-on"' + (activado() ? ' checked' : '') + '></label>' +
      (proximos.length ? '<p class="ev-prox">Los próximos</p><ul class="ev-lista">' + proximos.map((e, i) =>
        '<li><button type="button" data-ev="' + i + '"><span>' + esc(corta(e.fecha)) + '</span>' +
        esc(e.titulo.replace(/^(Hoy es el Día|Hoy es el día)/, 'Día').replace(/^(Hoy es |Esta noche: |Hoy )/, '').replace(/^./, c => c.toUpperCase())) + '</button></li>').join('') + '</ul>' : '');
    caja.hidden = false;
  }

  window.ClimaEventos = { montar };
})();
