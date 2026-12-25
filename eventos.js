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

  async function mostrar(ev) {
    const t = (await json('tipos'))[ev.tipo];
    if (!t) return;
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
    dlg.innerHTML =
      (f ? '<figure class="ev-foto"><img src="eventos/fotos/' + esc(f.archivo) + '" alt="' + esc(f.alt) + '">' +
        '<figcaption>' + esc(f.nota) + '. Foto: <a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.autor) + '</a></figcaption></figure>' : '') +
      '<button type="button" class="ev-x" data-cerrar aria-label="Cerrar">×</button>' +
      '<div class="ev-cuerpo"><p class="ev-fecha">' + esc(fechaLarga(ev.fecha)) + '</p>' +
      '<h2 id="ev-titulo">' + esc(titulo) + '</h2>' +
      (enFecha ? '<p class="ev-resumen">' + esc(ev.avisos[0].texto) + '</p>' : '') +
      (ev.datos.length ? '<dl class="ev-datos">' + ev.datos.map(d => '<div><dt>' + esc(d[0]) + '</dt><dd>' + esc(d[1]) + '</dd></div>').join('') + '</dl>' : '') +
      t.info.map(p => '<p>' + esc(p) + '</p>').join('') +
      '<button type="button" class="tbtn primary ev-ok" data-cerrar>Entendido</button></div>';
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
    await mostrar(ev);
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
    proximos = listas.flat().filter(e => Date.parse(e.hasta) > ahora).slice(0, 5);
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
