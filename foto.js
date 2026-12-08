// Compartir la tarjeta con una foto de la galería de fondo.
// Agrega un botón junto a "Compartir": se elige una foto, los datos de la tarjeta quedan por
// encima (con un velo oscuro para que se lean) y se comparte como imagen 1080×1920 para historia.
// El botón "Compartir" de siempre no cambia.
(() => {
  'use strict';

  const card = document.getElementById('card');
  const shareBtn = document.getElementById('share-btn');
  if (!card || !shareBtn || !window.htmlToImage) return;

  const W = 1080, H = 1920;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/>' +
    '<circle cx="9" cy="10" r="1.7"/><path d="M4 17l4.5-4.5 3.5 3.5 2.5-2.5 5.5 5"/></svg>';

  // ---------- Botón ----------
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tbtn icon-btn foto-btn';
  btn.setAttribute('aria-label', 'Compartir con foto de fondo');
  btn.title = 'Compartir con foto de fondo';
  btn.innerHTML = ICON;
  shareBtn.before(btn);

  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.hidden = true;
  document.body.appendChild(input);

  // ---------- Cuadro de vista previa ----------
  const dlg = document.createElement('dialog');
  dlg.className = 'info foto-dlg';
  dlg.innerHTML =
    '<form method="dialog"><button class="info-close" aria-label="Cerrar">×</button></form>' +
    '<h2>Con foto de fondo</h2>' +
    '<div class="foto-prev"><canvas width="' + W + '" height="' + H + '"></canvas><div class="foto-wait">Armando la imagen…</div></div>' +
    '<p class="foto-hint">Arrastrá la foto para acomodarla.</p>' +
    '<label class="foto-row"><span>Oscurecer</span><input type="range" min="0" max="80" value="40" class="foto-dark"></label>' +
    '<label class="foto-row"><span>Zoom</span><input type="range" min="100" max="250" value="100" class="foto-zoom"></label>' +
    '<div class="foto-actions">' +
    '<button type="button" class="tbtn foto-otra">Otra foto</button>' +
    '<button type="button" class="tbtn primary foto-share">Compartir</button>' +
    '</div>';
  document.body.appendChild(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const canvas = dlg.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const wait = dlg.querySelector('.foto-wait');
  const dark = dlg.querySelector('.foto-dark');
  const zoom = dlg.querySelector('.foto-zoom');
  const sendBtn = dlg.querySelector('.foto-share');

  let photo = null;     // imagen elegida
  let overlay = null;   // tarjeta capturada con fondo transparente
  let pan = { x: 0.5, y: 0.5 }; // centro de la foto que se ve (0 a 1)

  function setStatus(t) { const s = document.getElementById('status'); if (s) s.textContent = t; }

  // Captura la tarjeta sin su fondo, con los recuadros más oscuros para que se lean sobre la foto.
  async function captureCard() {
    const after = window.ClimaCaptura && window.ClimaCaptura.antes ? window.ClimaCaptura.antes() : null;
    card.classList.add('con-foto');
    try {
      const url = await window.htmlToImage.toPng(card, {
        width: W, height: H, pixelRatio: 1,
        style: { transform: 'none', borderRadius: '0' },
        filter: (n) => !(n.classList && (n.classList.contains('wx-layer') || n.classList.contains('no-captura'))),
      });
      return await loadImg(url);
    } finally {
      card.classList.remove('con-foto');
      if (typeof after === 'function') after();
    }
  }

  function loadImg(src) {
    return new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = fail;
      img.src = src;
    });
  }

  // Medidas de la foto recortada para cubrir 1080×1920 según el zoom y el arrastre.
  function photoRect() {
    const iw = photo.naturalWidth, ih = photo.naturalHeight;
    const s = Math.max(W / iw, H / ih) * (+zoom.value / 100);
    const dw = iw * s, dh = ih * s;
    const x = Math.min(0, Math.max(W - dw, W / 2 - pan.x * dw));
    const y = Math.min(0, Math.max(H - dh, H / 2 - pan.y * dh));
    return { x, y, dw, dh };
  }

  function draw() {
    ctx.fillStyle = '#0a131a';
    ctx.fillRect(0, 0, W, H);
    if (photo) {
      const r = photoRect();
      ctx.drawImage(photo, r.x, r.y, r.dw, r.dh);
    }
    // Velo parejo + un poco más oscuro arriba y abajo, donde suele haber texto.
    const a = +dark.value / 100;
    ctx.fillStyle = 'rgba(6, 12, 18, ' + a + ')';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(6, 12, 18, ' + Math.min(0.5, a * 0.8) + ')');
    g.addColorStop(0.3, 'rgba(6, 12, 18, 0)');
    g.addColorStop(0.7, 'rgba(6, 12, 18, 0)');
    g.addColorStop(1, 'rgba(6, 12, 18, ' + Math.min(0.55, a) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (overlay) ctx.drawImage(overlay, 0, 0, W, H);
  }

  // ---------- Elegir foto ----------
  let capturing = null;
  btn.addEventListener('click', () => {
    input.value = '';
    input.click();
    // Mientras se elige la foto se va capturando la tarjeta.
    capturing = captureCard().catch(() => null);
  });
  dlg.querySelector('.foto-otra').addEventListener('click', () => { input.value = ''; input.click(); });

  input.addEventListener('change', async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      photo = await loadImg(url);
    } catch (e) {
      setStatus('No se pudo abrir esa foto.');
      return;
    }
    pan = { x: 0.5, y: 0.5 };
    zoom.value = 100;
    if (!dlg.open) dlg.showModal();
    sendBtn.disabled = true;
    wait.hidden = false;
    draw();
    if (!overlay || capturing) {
      overlay = (capturing ? await capturing : null) || await captureCard().catch(() => null);
      capturing = null;
    }
    wait.hidden = true;
    if (!overlay) { wait.hidden = false; wait.textContent = 'No se pudo generar la imagen.'; return; }
    sendBtn.disabled = false;
    draw();
  });
  dlg.addEventListener('close', () => { overlay = null; });

  dark.addEventListener('input', draw);
  zoom.addEventListener('input', draw);

  // ---------- Arrastrar la foto ----------
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!photo) return;
    drag = { x: e.clientX, y: e.clientY, pan: { ...pan } };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = photoRect();
    const k = W / canvas.getBoundingClientRect().width; // px de pantalla → px de la imagen
    pan.x = drag.pan.x - (e.clientX - drag.x) * k / r.dw;
    pan.y = drag.pan.y - (e.clientY - drag.y) * k / r.dh;
    // Que no se pueda correr más allá del borde de la foto.
    pan.x = Math.min(1 - W / 2 / r.dw, Math.max(W / 2 / r.dw, pan.x));
    pan.y = Math.min(1 - H / 2 / r.dh, Math.max(H / 2 / r.dh, pan.y));
    draw();
  });
  const stop = () => { drag = null; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.style.touchAction = 'none';

  // ---------- Compartir ----------
  sendBtn.addEventListener('click', async () => {
    sendBtn.disabled = true;
    try {
      const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
      const name = 'clima-foto-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.jpg';
      const file = new File([blob], name, { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: document.title });
        dlg.close();
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        dlg.close();
        setStatus('Imagen descargada. Subila como historia desde Instagram.');
      }
    } catch (e) {
      if (!(e && e.name === 'AbortError')) setStatus('No se pudo compartir la imagen.');
    } finally {
      sendBtn.disabled = false;
    }
  });
})();
