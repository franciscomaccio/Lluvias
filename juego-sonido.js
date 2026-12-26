// Sonidos de los juegos, generados en el navegador (Web Audio), sin archivos.
window.MichisSonido = (() => {
  'use strict';
  const KEY = 'michisSilencio';
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master, lluvia, silencio = false, nivelLluvia = 0;
  try { silencio = localStorage.getItem(KEY) === '1'; } catch (e) { /* sin guardar */ }

  // Tiene que llamarse desde un toque: si no, el navegador no deja sonar.
  function iniciar() {
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = silencio ? 0 : 0.8;
      master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
      const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const ruido = ctx.createBufferSource(), filtro = ctx.createBiquadFilter();
      ruido.buffer = buf; ruido.loop = true;
      filtro.type = 'bandpass'; filtro.frequency.value = 2600; filtro.Q.value = 0.4;
      lluvia = ctx.createGain(); lluvia.gain.value = 0;
      ruido.connect(filtro).connect(lluvia).connect(master);
      ruido.start();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  // Nota que va de f1 a f2 en "dur" segundos.
  function nota(tipo, f1, f2, dur, vol, espera = 0) {
    if (!ctx || silencio) return;
    const t = ctx.currentTime + espera, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = tipo;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  let ultimoTic = 0;
  return {
    iniciar,
    get silencio() { return silencio; },
    alternar() {
      silencio = !silencio;
      try { localStorage.setItem(KEY, silencio ? '1' : '0'); } catch (e) { /* sin guardar */ }
      if (ctx) master.gain.setTargetAtTime(silencio ? 0 : 0.8, ctx.currentTime, 0.03);
      return silencio;
    },
    lluvia(v) { // 0 a 1
      if (!ctx || Math.abs(v - nivelLluvia) < 0.01) return;
      nivelLluvia = v;
      lluvia.gain.setTargetAtTime(v * 0.16, ctx.currentTime, 0.25);
    },
    tic() { // gota contra el paraguas
      const t = performance.now();
      if (t - ultimoTic < 70) return;
      ultimoTic = t;
      nota('sine', 700 + Math.random() * 500, 300, 0.05, 0.05);
    },
    contento() { nota('sine', 660, 700, 0.12, 0.2); nota('sine', 880, 930, 0.18, 0.2, 0.1); },
    miau() { nota('sawtooth', 520, 820, 0.14, 0.09); nota('sawtooth', 820, 360, 0.34, 0.11, 0.12); },
    broche() { nota('square', 900, 500, 0.04, 0.06); },
    guau() { nota('sawtooth', 300, 130, 0.13, 0.14); nota('sawtooth', 320, 120, 0.15, 0.14, 0.2); },
    ayuda() { [523, 659, 784, 1047].forEach((f, i) => nota('triangle', f, f, 0.14, 0.2, i * 0.07)); },
    trueno() { nota('sawtooth', 90, 32, 0.9, 0.28); },
    fin() { [784, 659, 523].forEach((f, i) => nota('triangle', f, f * 0.98, 0.3, 0.2, i * 0.18)); },
  };
})();
