// Estadísticas del sitio dentro de Configuración, solo para la cuenta de Fran.
// Los números salen de la función estadisticas_sitio() de Supabase, que rechaza a cualquier otro usuario.
(() => {
  'use strict';
  const DUENO = '79e5ca14-79bd-4551-9b92-edddac9e434d';
  const APK_API = 'https://api.github.com/repos/franciscomaccio/Lluvias/releases/tags/widget';
  const NOMBRES = { station: 'Estación', indoor: 'Adentro', radar: 'Radar', dams: 'Diques', rivers: 'Ríos', fires: 'Incendios', pluviometro: 'Pluviómetro' };
  const n = (x) => Number(x || 0).toLocaleString('es-AR');
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function descargasApk() {
    try {
      const r = await fetch(APK_API);
      if (!r.ok) return null;
      const j = await r.json();
      return (j.assets || []).reduce((s, a) => s + (/\.apk$/.test(a.name) ? a.download_count : 0), 0);
    } catch (e) { return null; }
  }

  const fila = (titulo, o) =>
    '<div class="st-fila"><span class="st-tit">' + titulo + '</span>' +
    ['hoy', 'dias7', 'dias30', 'total'].map(k => '<span class="st-num">' + n(o[k]) + '</span>').join('') + '</div>';

  function pintar(box, d, apk) {
    const dias = d.por_dia || [];
    const max = Math.max(1, ...dias.map(x => x.visitas));
    const desde = d.visitantes_desde
      ? new Date(d.visitantes_desde).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : null;
    const tarjetas = Object.entries(d.por_tarjeta || {}).sort((a, b) => b[1] - a[1]);
    box.innerHTML =
      '<p class="cfg-hint">Solo las ves vos. No cuentan tus visitas, salvo donde se indica.</p>' +
      '<div class="st-tabla">' +
        '<div class="st-fila st-cab"><span></span><span>Hoy</span><span>7 días</span><span>30 días</span><span>Total</span></div>' +
        fila('Visitas', d.visitas || {}) +
        fila('Personas', d.visitantes || {}) +
      '</div>' +
      '<p class="st-nota">' + (desde ? 'Las personas distintas se cuentan desde el ' + desde + '.' : 'Las personas distintas se empiezan a contar desde ahora.') +
        ' Con tus visitas: ' + n(d.con_propias && d.con_propias.hoy) + ' hoy, ' + n(d.con_propias && d.con_propias.total) + ' en total.</p>' +
      '<div class="st-barras" role="img" aria-label="Visitas de los últimos 14 días">' +
        dias.map(x => {
          const f = new Date(x.dia + 'T12:00:00');
          return '<span class="st-barra" title="' + f.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }) +
            ': ' + n(x.visitas) + ' visitas, ' + n(x.visitantes) + ' personas">' +
            '<i style="height:' + Math.round(x.visitas / max * 100) + '%"></i><b>' + f.getDate() + '</b></span>';
        }).join('') +
      '</div>' +
      '<dl class="st-datos">' +
        '<dt>Usan la app instalada</dt><dd>' + n(d.app30) + ' <small>personas, 30 días</small></dd>' +
        '<dt>Tienen el widget</dt><dd>' + n(d.widget30) + ' <small>personas, 30 días</small></dd>' +
        '<dt>Descargas del widget</dt><dd>' + (apk == null ? '—' : n(apk)) + ' <small>versión actual</small></dd>' +
        '<dt>Cuentas creadas</dt><dd>' + n(d.cuentas) + '</dd>' +
        '<dt>Estaciones cargadas</dt><dd>' + n(d.estaciones) + '</dd>' +
        '<dt>Con avisos activados</dt><dd>' + n(d.avisos) + ' <small>cuentas</small></dd>' +
        (tarjetas.length ? '<dt>Entran por</dt><dd class="st-texto">' + tarjetas.map(([k, v]) => esc(NOMBRES[k] || k) + ' ' + n(v)).join(' · ') + ' <small>30 días</small></dd>' : '') +
      '</dl>';
  }

  // Plegada: solo se ve el botón; los números se cargan al abrirla.
  async function cargar(cuerpo, client) {
    cuerpo.innerHTML = '<p class="cfg-hint">Cargando…</p>';
    const [{ data, error }, apk] = await Promise.all([client.rpc('estadisticas_sitio'), descargasApk()]);
    if (error || !data) { cuerpo.innerHTML = '<p class="cfg-hint">No se pudieron cargar.</p>'; return; }
    pintar(cuerpo, data, apk);
  }

  function montar(box, { client, session }) {
    if (!box) return;
    const mio = !!(session && session.user.id === DUENO);
    box.hidden = !mio;
    if (!mio) { box.innerHTML = ''; return; }
    box.innerHTML =
      '<button type="button" class="st-toggle" aria-expanded="false">Estadísticas<span aria-hidden="true">›</span></button>' +
      '<div class="st-cuerpo" hidden></div>';
    const btn = box.querySelector('.st-toggle'), cuerpo = box.querySelector('.st-cuerpo');
    btn.addEventListener('click', () => {
      const abrir = cuerpo.hidden;
      cuerpo.hidden = !abrir;
      btn.setAttribute('aria-expanded', String(abrir));
      if (abrir) cargar(cuerpo, client);
    });
  }

  window.ClimaEstadisticas = { montar };
})();
