// Compartir la tarjeta con una foto o un video de la galería de fondo.
// Agrega un botón junto a "Compartir": se elige una foto o un video, los datos de la tarjeta
// quedan por encima (con un velo oscuro para que se lean) y se comparte para historia:
// - foto: imagen 1080×1920 (jpg);
// - video: se graba la vista previa en tiempo real (canvas + MediaRecorder), mp4 si el
//   navegador lo permite (Instagram no acepta webm), de 15 s por defecto y hasta 60 s.
// El botón "Compartir" de siempre no cambia.
(() => {
  'use strict';

  const card = document.getElementById('card');
  const shareBtn = document.getElementById('share-btn');
  if (!card || !shareBtn || !window.htmlToImage) return;

  const W = 1080, H = 1920;
  // El arreglo del mp4 (más abajo) lo usa también el video del Recap, que no lleva foto de fondo.
  window.ClimaMp4 = { arreglar: (buf) => fixMp4(buf) };
  if (card.classList.contains('recap')) return;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/>' +
    '<circle cx="9" cy="10" r="1.7"/><path d="M4 17l4.5-4.5 3.5 3.5 2.5-2.5 5.5 5"/></svg>';

  // ---------- Botón ----------
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tbtn icon-btn foto-btn';
  btn.setAttribute('aria-label', 'Compartir con foto o video de fondo');
  btn.title = 'Compartir con foto o video de fondo';
  btn.innerHTML = ICON;
  shareBtn.before(btn);

  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,video/*';
  input.hidden = true;
  document.body.appendChild(input);

  // ---------- Cuadro de vista previa ----------
  const dlg = document.createElement('dialog');
  dlg.className = 'info foto-dlg';
  dlg.innerHTML =
    '<form method="dialog"><button class="info-close" aria-label="Cerrar">×</button></form>' +
    '<h2 class="foto-title">Con foto de fondo</h2>' +
    '<div class="foto-prev"><canvas width="' + W + '" height="' + H + '"></canvas><div class="foto-wait">Armando la imagen…</div></div>' +
    '<p class="foto-hint">Arrastrá la foto para acomodarla.</p>' +
    '<div class="foto-video" hidden>' +
    '<p class="foto-total"></p>' +
    '<label class="foto-row"><span>Desde</span><input type="range" min="0" max="0" step="0.5" value="0" class="foto-from"><b class="foto-val foto-from-v">0 s</b></label>' +
    '<label class="foto-row"><span>Duración</span><input type="range" min="3" max="60" step="1" value="15" class="foto-len"><b class="foto-val foto-len-v">15 s</b></label>' +
    '<label class="foto-row foto-check"><input type="checkbox" class="foto-sound" checked><span>Con el sonido del video</span></label>' +
    '</div>' +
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
  const title = dlg.querySelector('.foto-title');
  const hint = dlg.querySelector('.foto-hint');
  const vidBox = dlg.querySelector('.foto-video');
  const from = dlg.querySelector('.foto-from');
  const len = dlg.querySelector('.foto-len');
  const fromV = dlg.querySelector('.foto-from-v');
  const total = dlg.querySelector('.foto-total');
  const lenV = dlg.querySelector('.foto-len-v');
  const sound = dlg.querySelector('.foto-sound');
  const otraBtn = dlg.querySelector('.foto-otra');

  let photo = null;     // imagen o <video> elegido
  let isVideo = false;
  let raf = 0;          // bucle de dibujo mientras hay video
  let recording = null; // { rec, cancel } mientras se graba
  let audio = null;     // { ctx, dest } para sumar el sonido del video a la grabación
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
    const iw = isVideo ? photo.videoWidth : photo.naturalWidth;
    const ih = isVideo ? photo.videoHeight : photo.naturalHeight;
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

  // ---------- Video ----------
  function loadVideo(src) {
    return new Promise((ok, fail) => {
      const v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true;
      v.setAttribute('playsinline', ''); v.preload = 'auto';
      v.onloadeddata = () => ok(v);
      v.onerror = () => { v.remove(); fail(); };
      v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;';
      document.body.appendChild(v);
      v.src = src;
      v.load();
    });
  }

  const fmtS = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',') + ' s';
  function maxLen() { return Math.max(1, Math.min(60, (photo.duration || 60) - +from.value)); }
  function syncVideoControls() {
    const ml = maxLen();
    len.max = Math.max(3, Math.ceil(ml));
    if (+len.value > ml) len.value = Math.floor(ml) || 1;
    fromV.textContent = fmtS(+from.value);
    const d = photo.duration;
    total.textContent = isFinite(d) && d > 0 ? 'Tu video dura ' + fmtS(d) + (d > 60 ? ' (en la historia entra hasta 60 s).' : '.') : '';
    lenV.textContent = fmtS(Math.min(+len.value, ml));
  }

  // Mientras hay video, la vista previa se redibuja en cada cuadro y repite el tramo elegido.
  function loop() {
    cancelAnimationFrame(raf);
    const tick = () => {
      if (!isVideo || !dlg.open) return;
      if (!recording) {
        const end = +from.value + Math.min(+len.value, maxLen());
        if (photo.currentTime >= end - 0.05 || photo.currentTime < +from.value - 0.3) photo.currentTime = +from.value;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function stopVideo() {
    cancelAnimationFrame(raf);
    if (photo && isVideo) { photo.pause(); URL.revokeObjectURL(photo.src); photo.removeAttribute('src'); photo.load(); photo.remove(); }
  }

  function setMode(video) {
    isVideo = video;
    vidBox.hidden = !video;
    dlg.classList.toggle('es-video', video);
    title.textContent = video ? 'Con video de fondo' : 'Con foto de fondo';
    hint.textContent = video ? 'Arrastrá el video para acomodarlo.' : 'Arrastrá la foto para acomodarla.';
    otraBtn.textContent = video ? 'Otro archivo' : 'Otra foto';
  }

  from.addEventListener('input', () => { syncVideoControls(); if (photo && isVideo) photo.currentTime = +from.value; });
  len.addEventListener('input', syncVideoControls);

  // Formatos posibles, del mejor al peor. H.264 (avc1) en mp4 es lo que mejor acepta Instagram;
  // si no hay AAC para el audio, se usa opus. webm queda de último recurso.
  const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4;codecs=avc1.640028,opus', 'video/mp4;codecs=avc1,opus', 'video/mp4;codecs=avc1', 'video/mp4',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  let goodType = null; // el primero que grabó bien en este celular

  // Algunos celulares dicen que pueden grabar un formato y después fallan: se prueba medio segundo
  // de grabación con cada uno hasta encontrar uno que realmente entregue datos.
  function probeType(stream, type) {
    return new Promise((ok) => {
      let rec;
      try { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128e3 }); }
      catch (e) { ok(false); return; }
      let bytes = 0, failed = false;
      rec.ondataavailable = (e) => { if (e.data) bytes += e.data.size; };
      rec.onerror = () => { failed = true; };
      rec.onstop = () => ok(!failed && bytes > 0);
      try { rec.start(200); } catch (e) { ok(false); return; }
      setTimeout(() => { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { ok(false); } }, 700);
      setTimeout(() => ok(false), 3000);
    });
  }

  async function pickType(stream) {
    if (!window.MediaRecorder) return null;
    if (goodType) return goodType;
    for (const t of TYPES) {
      if (!MediaRecorder.isTypeSupported(t)) continue;
      if (await probeType(stream, t)) { goodType = t; return t; }
    }
    return null;
  }

  function audioTrack() {
    if (!sound.checked) return null;
    try {
      if (!audio) {
        const AC = window.AudioContext || window.webkitAudioContext;
        const ctxA = new AC();
        const dest = ctxA.createMediaStreamDestination();
        audio = { ctx: ctxA, dest, srcFor: null };
      }
      // Un mismo <video> solo puede conectarse una vez.
      if (audio.srcFor !== photo) {
        audio.ctx.createMediaElementSource(photo).connect(audio.dest);
        audio.srcFor = photo;
      }
      audio.ctx.resume();
      photo.muted = false; // el sonido va solo a la grabación, no a los parlantes
      return audio.dest.stream.getAudioTracks()[0] || null;
    } catch (e) { return null; }
  }

  async function recordVideo() {
    if (!canvas.captureStream || !window.MediaRecorder) throw new Error('sin-grabacion');
    const dur = Math.min(+len.value, maxLen());
    const stream = canvas.captureStream(30);
    const at = audioTrack();
    if (at) stream.addTrack(at);
    if (!goodType) { wait.textContent = 'Preparando la grabación…'; wait.hidden = false; }
    const type = await pickType(stream);
    if (!type) { stream.getVideoTracks().forEach((t) => t.stop()); photo.muted = true; throw new Error('sin-grabacion'); }
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128e3 });
    const chunks = [];
    let recError = null;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onerror = (e) => { recError = (e && e.error && (e.error.name + ': ' + e.error.message)) || 'error'; };
    const done = new Promise((ok) => { rec.onstop = ok; });
    let cancelled = false;
    recording = { rec, cancel: () => { cancelled = true; if (rec.state !== 'inactive') rec.stop(); } };

    photo.loop = false;
    photo.onpause = () => { if (recording && !photo.ended) photo.play().catch(() => {}); };
    photo.currentTime = +from.value;
    await new Promise((ok) => { photo.onseeked = () => { photo.onseeked = null; ok(); }; setTimeout(ok, 800); });
    await photo.play().catch(() => {});
    draw();
    rec.start(1000);
    const t0 = performance.now();
    const timer = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      wait.textContent = 'Grabando el video… ' + Math.max(0, Math.ceil(dur - t)) + ' s';
      if (t >= dur || photo.ended) { clearInterval(timer); if (rec.state !== 'inactive') rec.stop(); }
    }, 200);
    wait.textContent = 'Grabando el video… ' + Math.ceil(dur) + ' s';
    wait.hidden = false;
    await done;
    clearInterval(timer);
    stream.getVideoTracks().forEach((t) => t.stop());
    photo.muted = true;
    photo.loop = true;
    photo.onpause = null;
    recording = null;
    wait.hidden = true;
    if (cancelled) return null;
    photo.play().catch(() => {});
    if (!chunks.length) { goodType = null; throw new Error('grabacion: ' + (recError || 'sin datos') + ' (' + type + ')'); }
    const base = type.split(';')[0];
    let data = new Blob(chunks, { type: base });
    if (base === 'video/mp4') {
      try {
        const fixed = fixMp4(await data.arrayBuffer());
        if (fixed) data = new Blob([fixed], { type: base });
      } catch (e) { /* si no se puede rearmar, va el original */ }
    }
    return new File([data],
      'clima-video-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + (base === 'video/mp4' ? '.mp4' : '.webm'),
      { type: base });
  }

  // ---------- Arreglo del mp4 ----------
  // El navegador graba un mp4 "en pedazos" (fragmentado) donde la cabecera dice que dura solo
  // el primer pedazo (~4 s): Instagram se quedaba con eso. Acá se rearma como mp4 común, con
  // la tabla de todos los cuadros y la duración real al principio del archivo.
  function fixMp4(buf) {
    const d = new DataView(buf);
    const u8 = new Uint8Array(buf);
    const type = (o) => String.fromCharCode(u8[o + 4], u8[o + 5], u8[o + 6], u8[o + 7]);
    function list(start, end) {
      const out = [];
      let o = start;
      while (o + 8 <= end) {
        let size = d.getUint32(o), hdr = 8;
        if (size === 1) { size = Number(d.getBigUint64(o + 8)); hdr = 16; }
        if (size === 0) size = end - o;
        if (size < hdr || o + size > end) break;
        out.push({ t: type(o), o, size, b: o + hdr, e: o + size });
        o += size;
      }
      return out;
    }
    const find = (arr, t) => arr.find((x) => x.t === t);
    const kids = (box) => list(box.b, box.e);
    const fullKids = (box, skip) => list(box.b + skip, box.e);

    const top = list(0, u8.length);
    const ftyp = find(top, 'ftyp'), moov = find(top, 'moov');
    if (!moov || !top.some((x) => x.t === 'moof')) return null; // ya es un mp4 común
    const moovK = kids(moov);
    const mvhd = find(moovK, 'mvhd');
    const trex = {};
    const mvex = find(moovK, 'mvex');
    if (mvex) for (const x of kids(mvex)) if (x.t === 'trex') {
      trex[d.getUint32(x.b + 4)] = { sdi: d.getUint32(x.b + 8), dur: d.getUint32(x.b + 12), size: d.getUint32(x.b + 16), flags: d.getUint32(x.b + 20) };
    }
    const tracks = {};
    const order = [];
    for (const trak of moovK.filter((x) => x.t === 'trak')) {
      const tk = kids(trak);
      const tkhd = find(tk, 'tkhd');
      const id = d.getUint32(tkhd.b + (u8[tkhd.b] === 1 ? 20 : 12));
      const mdia = find(tk, 'mdia'), mk = kids(mdia);
      const mdhd = find(mk, 'mdhd');
      const ts = d.getUint32(mdhd.b + (u8[mdhd.b] === 1 ? 20 : 12));
      const minf = find(mk, 'minf'), nk = kids(minf);
      const stbl = find(nk, 'stbl');
      const stsd = find(kids(stbl), 'stsd');
      tracks[id] = { id, trak, tkhd, mdhd, hdlr: find(mk, 'hdlr'), minf, nk, stsd, ts, samples: [] };
      order.push(id);
    }

    // Recorre los pedazos y junta cada cuadro: dónde está, cuánto pesa, cuánto dura.
    for (const moof of top.filter((x) => x.t === 'moof')) {
      for (const traf of kids(moof).filter((x) => x.t === 'traf')) {
        const tk = kids(traf);
        const tfhd = find(tk, 'tfhd');
        const tf = d.getUint32(tfhd.b) & 0xffffff;
        const id = d.getUint32(tfhd.b + 4);
        const tr = tracks[id], dx = trex[id] || {};
        if (!tr) continue;
        let p = tfhd.b + 8;
        let base = moof.o;
        if (tf & 0x1) { base = Number(d.getBigUint64(p)); p += 8; }
        if (tf & 0x2) p += 4;
        let defDur = dx.dur || 0, defSize = dx.size || 0, defFlags = dx.flags || 0;
        if (tf & 0x8) { defDur = d.getUint32(p); p += 4; }
        if (tf & 0x10) { defSize = d.getUint32(p); p += 4; }
        if (tf & 0x20) { defFlags = d.getUint32(p); p += 4; }
        for (const trun of tk.filter((x) => x.t === 'trun')) {
          const ver = u8[trun.b];
          const rf = d.getUint32(trun.b) & 0xffffff;
          const n = d.getUint32(trun.b + 4);
          let q = trun.b + 8;
          let off = base;
          if (rf & 0x1) { off = base + d.getInt32(q); q += 4; }
          let first = null;
          if (rf & 0x4) { first = d.getUint32(q); q += 4; }
          for (let i = 0; i < n; i++) {
            let dur = defDur, size = defSize, flags = (i === 0 && first !== null) ? first : defFlags, cto = 0;
            if (rf & 0x100) { dur = d.getUint32(q); q += 4; }
            if (rf & 0x200) { size = d.getUint32(q); q += 4; }
            if (rf & 0x400) { flags = d.getUint32(q); q += 4; }
            if (rf & 0x800) { cto = ver ? d.getInt32(q) : d.getUint32(q); q += 4; }
            tr.samples.push({ off, size, dur, sync: !(flags & 0x10000), cto });
            off += size;
          }
        }
      }
    }

    // ---- Armado del mp4 nuevo ----
    const parts = [];
    const be32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    const be64 = (v) => [...be32(Math.floor(v / 4294967296)), ...be32(v >>> 0)];
    const str = (s) => [...s].map((c) => c.charCodeAt(0));
    const box = (t, ...body) => {
      const flat = [];
      for (const b of body) for (const x of b) flat.push(x);
      return [...be32(flat.length + 8), ...str(t), ...flat];
    };
    const full = (t, v, f, ...body) => box(t, [v, (f >> 16) & 255, (f >> 8) & 255, f & 255], ...body);
    const raw = (b) => Array.from(u8.subarray(b.o, b.e));
    // Copia una caja cambiando la duración (mvhd, tkhd y mdhd la tienen en lugares distintos).
    function withDur(b, durOff32, durOff64, dur) {
      const a = raw(b);
      const hdr = b.b - b.o;
      if (u8[b.b] === 1) a.splice(hdr + durOff64, 8, ...be64(dur));
      else a.splice(hdr + durOff32, 4, ...be32(Math.min(dur, 0xffffffff)));
      return a;
    }

    const movieTs = d.getUint32(mvhd.b + (u8[mvhd.b] === 1 ? 20 : 12));
    let movieDur = 0;
    for (const id of order) {
      const tr = tracks[id];
      tr.total = tr.samples.reduce((s, x) => s + x.dur, 0);
      movieDur = Math.max(movieDur, Math.round(tr.total * movieTs / tr.ts));
    }

    // Los datos van todos juntos en un mdat, pista por pista (un "chunk" por pista).
    function buildMoov(mdatStart) {
      const traks = [];
      let pos = mdatStart;
      for (const id of order) {
        const tr = tracks[id];
        const s = tr.samples;
        const stts = [];
        for (const x of s) {
          const last = stts[stts.length - 1];
          if (last && last[1] === x.dur) last[0]++; else stts.push([1, x.dur]);
        }
        const hasCtts = s.some((x) => x.cto);
        const ctts = [];
        if (hasCtts) for (const x of s) {
          const last = ctts[ctts.length - 1];
          if (last && last[1] === x.cto) last[0]++; else ctts.push([1, x.cto]);
        }
        const allSync = s.every((x) => x.sync);
        const syncs = [];
        s.forEach((x, i) => { if (x.sync) syncs.push(i + 1); });
        const stbl = box('stbl',
          raw(tr.stsd),
          full('stts', 0, 0, be32(stts.length), ...stts.map(([c, v]) => [...be32(c), ...be32(v)])),
          hasCtts ? full('ctts', 1, 0, be32(ctts.length), ...ctts.map(([c, v]) => [...be32(c), ...be32(v >>> 0)])) : [],
          allSync ? [] : full('stss', 0, 0, be32(syncs.length), ...syncs.map(be32)),
          full('stsc', 0, 0, be32(1), be32(1), be32(s.length), be32(1)),
          full('stsz', 0, 0, be32(0), be32(s.length), ...s.map((x) => be32(x.size))),
          full('co64', 0, 0, be32(1), be64(pos)));
        pos += s.reduce((a, x) => a + x.size, 0);
        const minfKids = tr.nk.filter((x) => x.t !== 'stbl').map(raw);
        const minf = box('minf', ...minfKids, stbl);
        const mdia = box('mdia', withDur(tr.mdhd, 16, 24, tr.total), raw(tr.hdlr), minf);
        const tkDur = Math.round(tr.total * movieTs / tr.ts);
        traks.push(box('trak', withDur(tr.tkhd, 20, 28, tkDur), mdia));
      }
      return box('moov', withDur(mvhd, 16, 24, movieDur), ...traks);
    }

    const ftypB = ftyp ? raw(ftyp) : box('ftyp', str('isom'), be32(512), str('isomiso2avc1mp41'));
    const totalData = order.reduce((a, id) => a + tracks[id].samples.reduce((b, x) => b + x.size, 0), 0);
    const big = totalData + 8 > 0xffffffff;
    const mdatHdr = big ? 16 : 8;
    const moovLen = buildMoov(0).length;
    const moovB = buildMoov(ftypB.length + moovLen + mdatHdr);
    const out = new Uint8Array(ftypB.length + moovB.length + mdatHdr + totalData);
    let w = 0;
    out.set(ftypB, w); w += ftypB.length;
    out.set(moovB, w); w += moovB.length;
    const dv = new DataView(out.buffer);
    if (big) { dv.setUint32(w, 1); out.set(str('mdat'), w + 4); dv.setBigUint64(w + 8, BigInt(totalData + 16)); }
    else { dv.setUint32(w, totalData + 8); out.set(str('mdat'), w + 4); }
    w += mdatHdr;
    for (const id of order) for (const x of tracks[id].samples) { out.set(u8.subarray(x.off, x.off + x.size), w); w += x.size; }
    return out;
  }

  // ---------- Elegir foto o video ----------
  let capturing = null;
  btn.addEventListener('click', () => {
    input.value = '';
    input.click();
    // Mientras se elige la foto se va capturando la tarjeta.
    capturing = captureCard().catch(() => null);
  });
  otraBtn.addEventListener('click', () => { input.value = ''; input.click(); });

  input.addEventListener('change', async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const video = /^video\//.test(f.type) || /\.(mp4|mov|webm|m4v|3gp)$/i.test(f.name);
    let pic;
    try {
      pic = video ? await loadVideo(url) : await loadImg(url);
    } catch (e) {
      setStatus(video ? 'No se pudo abrir ese video.' : 'No se pudo abrir esa foto.');
      if (dlg.open) { wait.hidden = false; wait.textContent = video ? 'No se pudo abrir ese video.' : 'No se pudo abrir esa foto.'; }
      return;
    }
    stopVideo();
    photo = pic;
    setMode(video);
    if (video) {
      from.max = Math.max(0, Math.floor((photo.duration || 0) * 2) / 2 - 1);
      from.value = 0;
      len.value = 15;
      syncVideoControls();
      photo.play().catch(() => {});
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
    if (isVideo) loop();
  });
  dlg.addEventListener('close', () => {
    overlay = null;
    if (recording) recording.cancel();
    stopVideo();
    photo = null;
    setMode(false);
  });

  dark.addEventListener('input', () => { if (photo) draw(); });
  zoom.addEventListener('input', () => { if (photo) draw(); });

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
    otraBtn.disabled = true;
    try {
      let file;
      if (isVideo) {
        file = await recordVideo();
        if (!file) return;
      } else {
        const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
        const name = 'clima-foto-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.jpg';
        file = new File([blob], name, { type: 'image/jpeg' });
      }
      // Compartir pide que el toque sea reciente; después de grabar se confirma con otro toque.
      if (isVideo && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await shareAfterTap(file);
        } catch (err) {
          if (err && err.name === 'AbortError') throw err;
          // Si el celular no deja compartirlo directo, se guarda en Descargas.
          download(file);
          dlg.close();
          setStatus('No se pudo compartir directo (' + errText(err) + '). El video quedó en Descargas: subilo como historia desde Instagram.');
          return;
        }
        dlg.close();
      } else if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: document.title });
        dlg.close();
      } else {
        download(file);
        dlg.close();
        setStatus(isVideo ? 'Video descargado. Subilo como historia desde Instagram.'
          : 'Imagen descargada. Subila como historia desde Instagram.');
      }
    } catch (e) {
      if (!(e && e.name === 'AbortError')) {
        const msg = e && e.message === 'sin-grabacion' ? 'Este celular no puede grabar video desde la página.'
          : isVideo ? 'No se pudo armar el video (' + errText(e) + ').' : 'No se pudo compartir la imagen.';
        setStatus(msg);
        // Con el detalle del error a la vista, para poder mandar una captura si vuelve a pasar.
        if (isVideo) { wait.hidden = false; wait.textContent = msg; setTimeout(() => { wait.hidden = true; }, 8000); }
      }
    } finally {
      sendBtn.disabled = false;
      otraBtn.disabled = false;
      sendBtn.textContent = 'Compartir';
    }
  });

  function errText(e) { return ((e && e.name && e.name !== 'Error' ? e.name + ': ' : '') + ((e && e.message) || 'sin detalle')).slice(0, 140); }

  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // El video ya está listo: el botón pasa a "Compartir video" y el siguiente toque lo comparte.
  function shareAfterTap(file) {
    return new Promise((ok, fail) => {
      wait.hidden = false;
      wait.textContent = 'Video listo';
      sendBtn.textContent = 'Compartir video';
      sendBtn.disabled = false;
      const once = async (e) => {
        e.stopImmediatePropagation();
        sendBtn.removeEventListener('click', once, true);
        dlg.removeEventListener('close', onClose);
        try { await navigator.share({ files: [file] }); ok(); } catch (err) { fail(err); }
      };
      const onClose = () => { sendBtn.removeEventListener('click', once, true); fail(Object.assign(new Error(), { name: 'AbortError' })); };
      sendBtn.addEventListener('click', once, true);
      dlg.addEventListener('close', onClose, { once: true });
    });
  }
})();
