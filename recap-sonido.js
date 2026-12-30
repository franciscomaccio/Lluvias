// Sonido del Recap: música generada en el navegador (Web Audio), sin archivos ni derechos de autor.
// - Colchón de acordes + bajo + arpegio con eco, en loop.
// - Cada pantalla cambia el clima del sonido: lluvia de fondo en las de lluvia, más apagado en la sequía,
//   "pops" en las gotitas de la racha, todo más abierto en el cierre.
// - Suena por defecto: intenta arrancar apenas abre la página. Si el navegador no lo deja sin un toque
//   (regla de autoplay), arranca con el primer toque en cualquier lado y el parlante late mientras espera.
// - Botón de parlante (no sale en la imagen). Silenciar vale solo para esa visita (pedido de Fran).
(() => {
  'use strict';
  const KEY = 'climaRecapSonido';
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master, comp, recDest = null, mutedAntes = null, musica, filtro, lluviaGain, eco, timer = 0, paso = 0, proxima = 0;
  let activo = false, pausado = false, tema = 0;
  let muted = false;
  try { localStorage.removeItem(KEY); } catch (e) {} // antes se guardaba el silencio

  const BPM = 84, CORCHEA = 60 / BPM / 2;
  // Fa maj7, La m7, Do maj7, Sol 6 (dos compases cada uno, en corcheas = 16 pasos por acorde).
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const ACORDES = [
    { bajo: 41, notas: [53, 57, 60, 64] },
    { bajo: 45, notas: [57, 60, 64, 67] },
    { bajo: 48, notas: [55, 60, 64, 71] },
    { bajo: 43, notas: [55, 59, 62, 64] },
  ];
  const ARPEGIO = [0, 1, 2, 3, 2, 1, 3, 2]; // orden de las notas del acorde, una octava arriba

  function crear() {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    // Música (pasa por un filtro que cada pantalla abre o cierra).
    filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = 2200;
    filtro.Q.value = 0.6;
    musica = ctx.createGain();
    musica.gain.value = 0.9;
    musica.connect(filtro).connect(master);
    // Eco para el arpegio.
    eco = ctx.createDelay(1);
    eco.delayTime.value = CORCHEA * 3;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const ecoOut = ctx.createGain(); ecoOut.gain.value = 0.35;
    eco.connect(fb).connect(eco);
    eco.connect(ecoOut).connect(filtro);
    // Lluvia: ruido filtrado en loop.
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.002 ? 3 : 1);
    const ruido = ctx.createBufferSource(); ruido.buffer = buf; ruido.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    lluviaGain = ctx.createGain(); lluviaGain.gain.value = 0;
    ruido.connect(hp).connect(lp).connect(lluviaGain).connect(master);
    ruido.start();
  }

  // ---------- Instrumentos ----------
  function pad(t, notas, dur) {
    notas.forEach((n, k) => {
      [-6, 6].forEach(det => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = k % 2 ? 'triangle' : 'sawtooth';
        o.frequency.value = midi(n);
        o.detune.value = det;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(o.type === 'sawtooth' ? 0.018 : 0.03, t + 1.2);
        g.gain.setValueAtTime(o.type === 'sawtooth' ? 0.018 : 0.03, t + dur - 0.8);
        g.gain.linearRampToValueAtTime(0, t + dur + 0.4);
        o.connect(g).connect(musica);
        o.start(t); o.stop(t + dur + 0.5);
      });
    });
  }
  function bajo(t, n, dur) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = midi(n);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.06, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(musica);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function pluck(t, n, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = midi(n);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.9);
    o.connect(g); g.connect(musica); g.connect(eco);
    o.start(t); o.stop(t + 1);
  }
  // Campanita al cambiar de pantalla.
  function campana(t, n) {
    [1, 2.76].forEach((r, k) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = midi(n) * r;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(k ? 0.025 : 0.07, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0005, t + (k ? 0.6 : 1.6));
      o.connect(g); g.connect(master); g.connect(eco);
      o.start(t); o.stop(t + 1.7);
    });
  }
  // Gotita: tono que sube rápido.
  function gota(t, n) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(midi(n), t);
    o.frequency.exponentialRampToValueAtTime(midi(n) * 2.2, t + 0.07);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.18);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + 0.2);
  }

  // ---------- Secuenciador ----------
  function programar() {
    while (proxima < ctx.currentTime + 0.25) {
      const a = ACORDES[Math.floor(paso / 16) % ACORDES.length], dentro = paso % 16;
      if (dentro === 0) { pad(proxima, a.notas, CORCHEA * 16); }
      if (dentro % 8 === 0) bajo(proxima, a.bajo, CORCHEA * 7.5);
      // Sequía (tema 4): arpegio de a ratos. Cierre (tema 8): más notas.
      const toca = tema === 4 ? dentro % 4 === 0 : tema === 0 ? dentro % 2 === 0 : true;
      if (toca) pluck(proxima, a.notas[ARPEGIO[dentro % 8]] + 12, tema === 8 ? 0.07 : 0.05);
      if (tema === 8 && dentro % 4 === 2) pluck(proxima, a.notas[3] + 24, 0.025);
      proxima += CORCHEA;
      paso++;
    }
  }

  function arrancar() {
    if (activo || muted || !AC) return;
    if (!ctx) crear();
    activo = true;
    const r = ctx.resume();
    if (r && r.then) r.then(boton, boton);
    proxima = ctx.currentTime + 0.1;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 1.5);
    clearInterval(timer);
    timer = setInterval(programar, 60);
    programar();
    ambiente(false);
    boton();
  }
  function parar() {
    if (!ctx || !activo) { boton(); return; }
    activo = false;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
    clearInterval(timer);
    setTimeout(() => { if (!activo) ctx.suspend(); }, 500);
    boton();
  }

  // Ajusta el sonido según la pantalla.
  function ambiente(cambio) {
    if (!ctx || !activo) return;
    const t = ctx.currentTime;
    const corte = { 0: 1600, 1: 1800, 2: 1800, 3: 2400, 4: 700, 5: 2600, 6: 2400, 7: 2800, 8: 4200 }[tema] || 2200;
    filtro.frequency.cancelScheduledValues(t);
    filtro.frequency.setTargetAtTime(corte, t, 0.6);
    const lluvia = tema === 1 ? 0.07 : tema === 2 ? 0.05 : tema === 5 ? 0.03 : 0;
    lluviaGain.gain.cancelScheduledValues(t);
    lluviaGain.gain.setTargetAtTime(lluvia, t, 0.5);
    if (cambio) campana(t + 0.02, tema === 8 ? 84 : 79);
  }

  // ---------- Botón de parlante ----------
  let btn = null;
  function boton() {
    if (!btn) return;
    const on = activo && !muted;
    btn.classList.toggle('on', on);
    btn.classList.toggle('espera', on && ctx && ctx.state !== 'running' && !pausado && !document.hidden);
    btn.setAttribute('aria-label', on ? 'Silenciar' : 'Activar sonido');
    btn.title = btn.getAttribute('aria-label');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>' +
      (on ? '<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5"/>') + '</svg>';
  }

  window.RecapSonido = {
    // Lo llama recap.js.
    montar(card) {
      if (!AC) return;
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'r-sonido no-captura';
      card.appendChild(btn);
      boton();
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        // Si estaba esperando el permiso del navegador, este toque lo da: no se silencia.
        if (activo && ctx.state !== 'running') { ctx.resume().then(boton, boton); return; }
        muted = activo; // si estaba sonando, se silencia; si no, se activa
        if (muted) parar(); else arrancar();
      });
      // Arranca ya. Si el navegador lo frena, el primer toque o tecla en cualquier lado de la página lo destraba.
      arrancar();
      const EVENTOS = ['pointerdown', 'touchend', 'keydown', 'click'];
      const destrabar = (e) => {
        if (e.target.closest && e.target.closest('.r-sonido')) return;
        if (!muted && ctx) { if (!activo) arrancar(); else ctx.resume().then(boton, boton); }
        if (ctx && ctx.state === 'running') EVENTOS.forEach(ev => document.removeEventListener(ev, destrabar, true));
      };
      EVENTOS.forEach(ev => document.addEventListener(ev, destrabar, true));
    },
    pantalla(nuevo, gotitas) {
      const cambio = nuevo !== tema || gotitas;
      tema = nuevo;
      ambiente(cambio);
      if (gotitas && ctx && activo) {
        const t = ctx.currentTime + 0.48 + 0.2; // misma demora que la animación de las gotitas
        for (let i = 0; i < gotitas; i++) gota(t + i * 0.12, 76 + [0, 2, 4, 7, 9, 12, 14, 16][i % 8]);
      }
    },
    // Para el video: la música suena aunque esté silenciada y sale también por una pista de grabación.
    grabar(on) {
      if (!AC) return null;
      if (on) {
        if (mutedAntes === null) mutedAntes = muted;
        muted = false;
        pausado = false;
        if (!ctx) crear();
        arrancar();
        ctx.resume();
        if (!recDest) { recDest = ctx.createMediaStreamDestination(); comp.connect(recDest); }
        return recDest.stream.getAudioTracks()[0] || null;
      }
      if (mutedAntes !== null) { muted = mutedAntes; mutedAntes = null; if (muted) parar(); }
      boton();
      return null;
    },
    pausar(on) {
      if (!ctx || !activo || on === pausado) return;
      pausado = on;
      if (on) ctx.suspend(); else ctx.resume();
    },
  };
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !activo) return;
    if (document.hidden) ctx.suspend(); else if (!pausado) ctx.resume().then(boton, boton);
  });
})();
