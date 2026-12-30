// Recap en video: toda la secuencia de pantallas en un mp4 vertical 1080×1920 con la música, para historia.
// Todo se arma en el celular (nada se sube a ningún servidor):
// 1. se saca una imagen de cada pantalla (igual que el botón Compartir);
// 2. se pasan en un canvas, con fundido entre pantallas, un zoom suave y las barritas de historia;
// 3. se graba ese canvas en tiempo real (MediaRecorder) junto con la música de recap-sonido.js;
// 4. el mp4 se rearma con el arreglo de foto.js (ClimaMp4) para que Instagram no lo corte a los 4 s.
// Compartir pide un toque reciente: cuando el video está listo aparece "Compartir video".
(() => {
  'use strict';
  const R = window.ClimaRecap;
  if (!R) return;
  const card = R.card;
  const W = 1080, H = 1920;
  const POR = 4000; // ms por pantalla
  const FUNDIDO = 450;
  const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4;codecs=avc1.640028,opus', 'video/mp4;codecs=avc1,opus', 'video/mp4;codecs=avc1', 'video/mp4',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  let goodType = null;

  // ---------- Capa con vista previa y estado ----------
  const capa = document.createElement('div');
  capa.className = 'rv-capa';
  capa.hidden = true;
  capa.innerHTML = '<canvas width="' + W + '" height="' + H + '"></canvas>' +
    '<div class="rv-texto"></div><div class="rv-barra"><i></i></div>' +
    '<div class="rv-botones"><button type="button" class="primario rv-compartir" hidden>Compartir video</button>' +
    '<button type="button" class="rv-guardar" hidden>Guardar</button>' +
    '<button type="button" class="rv-cerrar">Cancelar</button></div>' +
    '<div class="rv-nota">No cambies de app mientras se graba: el video se arma en vivo en el celular.</div>';
  document.body.appendChild(capa);
  const canvas = capa.querySelector('canvas'), g = canvas.getContext('2d');
  const texto = capa.querySelector('.rv-texto'), barra = capa.querySelector('.rv-barra i');
  const bCompartir = capa.querySelector('.rv-compartir'), bGuardar = capa.querySelector('.rv-guardar'), bCerrar = capa.querySelector('.rv-cerrar');
  const nota = capa.querySelector('.rv-nota');

  let trabajando = false, cancelado = false, rec = null, archivo = null;

  // Botón también en el menú "⋯" de arriba.
  const acciones = document.querySelector('.toolbar-actions');
  if (acciones) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tbtn icon-btn video-btn';
    b.setAttribute('aria-label', 'Compartir el recap en video');
    b.title = 'Compartir el recap en video';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="12.5" height="12" rx="2.5"/><path d="M16 10.5l4.5-2.5v8L16 13.5"/></svg>';
    b.addEventListener('click', () => hacer());
    acciones.insertBefore(b, document.getElementById('share-btn'));
  }

  const espera = (ms) => new Promise(ok => setTimeout(ok, ms));
  const cuadro = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));

  // Una imagen por pantalla, quieta y con los números en su valor final.
  async function capturar(n) {
    const imgs = [];
    card.classList.add('captura');
    try {
      for (let i = 0; i < n; i++) {
        if (cancelado) return null;
        texto.textContent = 'Preparando pantalla ' + (i + 1) + ' de ' + n + '…';
        barra.style.width = (i / n * 100).toFixed(0) + '%';
        R.pintar(i);
        card.querySelectorAll('.r-slide.on .r-num[data-n]').forEach(el => { if (el.dataset.final) el.textContent = el.dataset.final; });
        await cuadro();
        const c = await window.htmlToImage.toCanvas(card, {
          width: W, height: H, canvasWidth: W, canvasHeight: H, pixelRatio: 1,
          style: { transform: 'none', borderRadius: '0' },
          filter: (el) => !(el.classList && el.classList.contains('no-captura')),
        });
        imgs.push(c);
        // Primera pantalla lista: se ve en la vista previa.
        if (i === 0) g.drawImage(c, 0, 0, W, H);
      }
    } finally {
      card.classList.remove('captura');
    }
    return imgs;
  }

  function probar(stream, type) {
    return new Promise((ok) => {
      let r;
      try { r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128e3 }); }
      catch (e) { ok(false); return; }
      let bytes = 0, mal = false;
      r.ondataavailable = (e) => { if (e.data) bytes += e.data.size; };
      r.onerror = () => { mal = true; };
      r.onstop = () => ok(!mal && bytes > 0);
      try { r.start(200); } catch (e) { ok(false); return; }
      setTimeout(() => { try { if (r.state !== 'inactive') r.stop(); } catch (e) { ok(false); } }, 700);
      setTimeout(() => ok(false), 3000);
    });
  }
  async function formato(stream) {
    if (goodType) return goodType;
    for (const t of TYPES) {
      if (!MediaRecorder.isTypeSupported(t)) continue;
      if (await probar(stream, t)) { goodType = t; return t; }
    }
    return null;
  }

  // Barritas de historia arriba, como en la tarjeta.
  function barritas(n, k, p) {
    const x0 = 40, gap = 10, w = (W - 80 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (w + gap);
      g.fillStyle = 'rgba(255,255,255,.25)';
      redondo(x, 30, w, 8, 4); g.fill();
      const f = i < k ? 1 : i === k ? p : 0;
      if (f > 0) { g.fillStyle = '#fff'; redondo(x, 30, Math.max(8, w * f), 8, 4); g.fill(); }
    }
  }
  function redondo(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function pintarImg(img, t, alfa) {
    // Zoom suave hacia adentro durante la pantalla.
    const s = 1.035 - 0.035 * Math.min(1, t / POR);
    g.globalAlpha = alfa;
    g.drawImage(img, (W - W * s) / 2, (H - H * s) / 2, W * s, H * s);
    g.globalAlpha = 1;
  }
  function dibujar(imgs, t) {
    const n = imgs.length, k = Math.min(n - 1, Math.floor(t / POR)), loc = t - k * POR;
    g.fillStyle = '#05070c';
    g.fillRect(0, 0, W, H);
    if (k > 0 && loc < FUNDIDO) {
      pintarImg(imgs[k - 1], POR, 1);
      pintarImg(imgs[k], loc, loc / FUNDIDO);
    } else pintarImg(imgs[k], loc, 1);
    barritas(n, k, Math.min(1, loc / POR));
    return k;
  }

  async function grabar(imgs, pantallas) {
    if (!canvas.captureStream || !window.MediaRecorder) throw new Error('sin-grabacion');
    const stream = canvas.captureStream(30);
    const audio = window.RecapSonido ? RecapSonido.grabar(true) : null;
    if (audio) stream.addTrack(audio);
    dibujar(imgs, 0);
    texto.textContent = 'Preparando la grabación…';
    const type = await formato(stream);
    if (!type) { stream.getTracks().forEach(t => t.kind === 'video' && t.stop()); throw new Error('sin-grabacion'); }
    const total = imgs.length * POR + 800;
    const partes = [];
    let error = null;
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128e3 });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) partes.push(e.data); };
    rec.onerror = (e) => { error = (e && e.error && (e.error.name + ': ' + e.error.message)) || 'error'; };
    const listo = new Promise(ok => { rec.onstop = ok; });
    let ultima = -1;
    const t0 = performance.now();
    rec.start(1000);
    await new Promise((fin) => {
      const paso = () => {
        if (cancelado) { fin(); return; }
        const t = performance.now() - t0;
        const k = dibujar(imgs, Math.min(t, imgs.length * POR - 1));
        if (k !== ultima) { ultima = k; if (window.RecapSonido) RecapSonido.pantalla(pantallas[k].tema, pantallas[k].gotitas); }
        texto.textContent = 'Grabando el video… ' + Math.max(0, Math.ceil((total - t) / 1000)) + ' s';
        barra.style.width = Math.min(100, t / total * 100).toFixed(1) + '%';
        if (t >= total) { fin(); return; }
        requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    });
    if (rec.state !== 'inactive') rec.stop();
    await listo;
    stream.getVideoTracks().forEach(t => t.stop());
    rec = null;
    if (cancelado) return null;
    if (!partes.length) { goodType = null; throw new Error('grabacion: ' + (error || 'sin datos') + ' (' + type + ')'); }
    const base = type.split(';')[0];
    let datos = new Blob(partes, { type: base });
    if (base === 'video/mp4' && window.ClimaMp4) {
      try { const f = window.ClimaMp4.arreglar(await datos.arrayBuffer()); if (f) datos = new Blob([f], { type: base }); }
      catch (e) { /* si no se puede rearmar, va el original */ }
    }
    return new File([datos], 'recap-' + R.year() + (base === 'video/mp4' ? '.mp4' : '.webm'), { type: base });
  }

  function descargar(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  const errTexto = (e) => ((e && e.name && e.name !== 'Error' ? e.name + ': ' : '') + ((e && e.message) || 'sin detalle')).slice(0, 140);

  function cerrar() {
    if (trabajando) { cancelado = true; if (rec && rec.state !== 'inactive') rec.stop(); }
    capa.hidden = true;
    archivo = null;
  }
  bCerrar.addEventListener('click', cerrar);
  bGuardar.addEventListener('click', () => { if (archivo) { descargar(archivo); texto.textContent = 'Video guardado en Descargas.'; } });
  bCompartir.addEventListener('click', async () => {
    if (!archivo) return;
    try {
      await navigator.share({ files: [archivo], title: 'Recap ' + R.year() });
      cerrar();
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      descargar(archivo);
      texto.textContent = 'No se pudo compartir directo (' + errTexto(e) + '). El video quedó en Descargas: subilo como historia desde Instagram.';
    }
  });

  async function hacer() {
    if (trabajando || !window.htmlToImage) return;
    trabajando = true; cancelado = false; archivo = null;
    const volver = R.actual();
    R.pausar(true);
    capa.hidden = false;
    bCompartir.hidden = true; bGuardar.hidden = true;
    bCerrar.textContent = 'Cancelar';
    nota.hidden = false;
    barra.parentElement.hidden = false;
    barra.style.width = '0%';
    try {
      const pantallas = R.pantallas();
      const imgs = await capturar(pantallas.length);
      R.pintar(volver);
      if (!imgs) return;
      const file = await grabar(imgs, pantallas);
      if (!file) return;
      archivo = file;
      barra.parentElement.hidden = true;
      nota.hidden = true;
      dibujar(imgs, imgs.length * POR - 1);
      const mb = (file.size / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 });
      const puede = navigator.canShare && navigator.canShare({ files: [file] });
      texto.textContent = 'Video listo: ' + Math.round(imgs.length * POR / 1000) + ' s, ' + mb + ' MB.' + (puede ? '' : ' Guardalo y subilo como historia desde Instagram.');
      bCompartir.hidden = !puede;
      bGuardar.hidden = false;
      bCerrar.textContent = 'Cerrar';
    } catch (e) {
      barra.parentElement.hidden = true;
      texto.textContent = e && e.message === 'sin-grabacion' ? 'Este navegador no puede grabar video desde la página.' : 'No se pudo armar el video (' + errTexto(e) + ').';
      bCerrar.textContent = 'Cerrar';
    } finally {
      trabajando = false;
      if (window.RecapSonido) RecapSonido.grabar(false);
      R.pintar(volver);
      R.pausar(false);
      if (cancelado) capa.hidden = true;
    }
  }

  window.RecapVideo = { hacer };
})();
