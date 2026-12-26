// Michis al reparo: un paraguas, varias nubes y gatos que no se quieren mojar.
// El mundo mide 540 de ancho y un alto que depende de la pantalla; se dibuja en un canvas
// y los carteles y botones son HTML (juego.html).
(() => {
  'use strict';
  const A = window.MichisArte, S = window.MichisSonido;
  const $ = (id) => document.getElementById(id);
  const raiz = $('juego'), lienzo = $('lienzo'), g = lienzo.getContext('2d');
  const W = 540, VIDAS = 7, ESCALA_GATO = 0.8, ANCHO = 200, ANCHO_GRANDE = 300;
  const CALMO = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RECORD = 'michisRecord';

  // desde: segundo en que empieza. gatos: cuántos a la vez. gotas: por segundo en cada nube.
  // aguante: segundos bajo la lluvia hasta empaparse. dura: segundos que llueve cada nube.
  const NIVELES = [
    { id: 'garua', nombre: 'Garúa', desde: 0, gatos: 2, gotas: 9, aguante: 5, dura: 4.5, caida: 430, viento: 0, ruido: 0.3 },
    { id: 'chaparron', nombre: 'Chaparrón', desde: 30, gatos: 3, gotas: 14, aguante: 4.2, dura: 5, caida: 540, viento: 0, ruido: 0.55 },
    { id: 'tormenta', nombre: 'Tormenta', desde: 70, gatos: 3, gotas: 18, aguante: 3.5, dura: 5.5, caida: 640, viento: 1, ruido: 0.85 },
    { id: 'granizo', nombre: 'Granizo', desde: 120, gatos: 4, gotas: 20, aguante: 2.9, dura: 5.5, caida: 700, viento: 1, ruido: 1 },
  ];

  let H = 960, piso = 830, bordeY = 650, k = 1; // k: píxeles reales por unidad
  let img = {}, fondos = {};
  let estado = 'inicio', llueveDeVerdad = false, j = null, ultimo = 0;
  let mouseX = null, teclas = 0;

  const azar = (a, b) => a + Math.random() * (b - a);
  const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
  const elegir = (l) => l[Math.floor(Math.random() * l.length)];
  const miles = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
  const minutos = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const leerRecord = () => { try { return Number(localStorage.getItem(RECORD)) || 0; } catch (e) { return 0; } };

  // ---------- Imágenes ----------
  function imagen(x, y, w, h, dentro, escala = 2.2) {
    return new Promise((ok, mal) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas');
        c.width = Math.ceil(w * escala); c.height = Math.ceil(h * escala);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        ok({ c, x, y, w, h });
      };
      im.onerror = mal;
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(A.svg(x, y, w, h, dentro));
    });
  }
  async function cargarImagenes() {
    const lista = {
      gota: imagen(-10, -16, 20, 32, A.gota()),
      granizo: imagen(-11, -11, 22, 22, A.granizo()),
      corazon: imagen(-20, -20, 40, 34, A.corazon()),
      palo: imagen(-10, -20, 50, 200, A.palo(150)),
      tela: imagen(-110, -115, 220, 125, A.tela(ANCHO), 3),
      sol: imagen(-37, -37, 74, 74, A.ayuda('sol')),
      grande: imagen(-37, -37, 74, 74, A.ayuda('grande')),
    };
    for (const t of [0, 1, 2]) lista['nube' + t] = imagen(-112, -72, 224, 104, A.nube(t));
    for (const pelo of A.PELOS) for (const animo of ['normal', 'feliz', 'asustado', 'enojado']) for (const m of [0, 1]) {
      lista[`gato-${pelo}-${animo}-${m}`] = imagen(-75, -160, 165, 170, A.gato(pelo, animo, m));
    }
    const nombres = Object.keys(lista), listas = await Promise.all(Object.values(lista));
    nombres.forEach((n, i) => { img[n] = listas[i]; });
  }
  async function cargarFondos() {
    const alto = H;
    const ids = ['garua', 'chaparron', 'tormenta', 'granizo', 'sol'];
    const r = await Promise.all(ids.map(id => imagen(0, 0, W, alto, A.fondo(id, alto, piso), Math.min(k, 2.2))));
    if (alto === H) ids.forEach((id, i) => { fondos[id] = r[i]; });
  }
  // Fondo aparte de poner(): "granizo" y "sol" también son nombres de dibujos.
  function ponerFondo(id, alfa = 1) {
    const i = fondos[id];
    g.globalAlpha = alfa;
    if (i) g.drawImage(i.c, 0, 0, W, H);
    else { g.fillStyle = '#12294a'; g.fillRect(0, 0, W, H); }
    g.globalAlpha = 1;
  }
  function poner(nombre, x, y, s = 1, giro = 0, alfa = 1, sy = s) {
    const i = img[nombre];
    if (!i || alfa <= 0) return;
    g.save();
    g.globalAlpha *= alfa;
    g.translate(x, y);
    if (giro) g.rotate(giro);
    g.scale(s, sy);
    g.drawImage(i.c, i.x, i.y, i.w, i.h);
    g.restore();
  }

  // ---------- Tamaño ----------
  function medir() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const ancho = Math.min(vw, vh * (vw > vh ? 0.5625 : 0.675));
    raiz.style.width = ancho + 'px';
    raiz.style.setProperty('--u', ancho / W + 'px');
    const alto = Math.round(vh * W / ancho);
    k = Math.min(2.2, ancho * (window.devicePixelRatio || 1) / W);
    const cambia = alto !== H || !fondos.garua;
    H = alto; piso = H - 130; bordeY = piso - 172;
    lienzo.width = Math.round(W * k); lienzo.height = Math.round(H * k);
    if (cambia) cargarFondos().catch(() => {});
  }

  // ---------- Partida ----------
  function nueva() {
    return {
      t: 0, puntos: 0, vidas: VIDAS, racha: 0, mejorRacha: 0, secos: 0, multiplica: llueveDeVerdad ? 2 : 1,
      nivel: 0, fundido: 1, gatos: [], nubes: [], gotas: [], chispas: [], textos: [], ayudas: [],
      p: { x: W / 2, meta: W / 2, ancho: ANCHO, grande: 0, movido: false },
      viento: 0, rafaga: 0, proximaRafaga: 8, rayo: 0, proximoRayo: 4,
      proximoGato: 0.3, proximaAyuda: 24, fin: 0,
    };
  }
  const nivel = () => NIVELES[j.nivel];
  // Del último nivel en adelante se sigue complicando de a poco.
  const apuro = () => 1 + Math.max(0, j.t - 150) / 120;

  function entrarGato() {
    let x = 0, intentos = 0;
    do x = azar(62, W - 70); while (j.gatos.some(c => c.estado !== 'yendose' && Math.abs(c.lugar - x) < 100) && ++intentos < 40);
    if (intentos >= 40) return;
    const lado = x < W / 2 ? -60 : W + 60;
    const libres = A.PELOS.filter(p => !j.gatos.some(c => c.pelo === p));
    j.gatos.push({ x: lado, lugar: x, pelo: elegir(libres.length ? libres : A.PELOS), estado: 'llegando', mojado: 0, golpe: 9, fase: azar(0, 6), nube: null, espera: azar(0.2, 1.2) });
  }

  function formarNube(c) {
    const x = limitar(c.lugar + azar(-28, 28), 88, W - 88);
    const cerca = j.nubes.find(n => n.estado !== 'fuera' && Math.abs(n.x - x) < 120);
    if (cerca) { c.nube = cerca; return; }
    c.nube = { x, y: 215 + azar(-12, 38), estado: 'formando', t: 0, dura: nivel().dura * azar(0.85, 1.15), falta: 0 };
    j.nubes.push(c.nube);
  }

  function texto(x, y, t, color = '#fff', tam = 26) { j.textos.push({ x: limitar(x, 60, W - 60), y, t, color, tam, vida: 1 }); }

  function salvar(c) {
    c.estado = 'yendose'; c.contento = true; c.dir = c.x < W / 2 ? -1 : 1;
    j.secos++; j.racha++;
    j.mejorRacha = Math.max(j.mejorRacha, j.racha);
    const gana = (10 + Math.round(10 * (1 - c.mojado)) + Math.min(j.racha - 1, 5) * 2) * j.multiplica;
    j.puntos += gana;
    texto(c.x, piso - 150, '+' + gana, '#ffe14d', 30);
    for (let i = 0; i < 3; i++) j.chispas.push({ tipo: 'corazon', x: c.x + azar(-30, 30), y: piso - azar(90, 130), vx: azar(-20, 20), vy: -70, vida: 1 });
    S.contento();
    marcador();
  }
  function empapar(c) {
    c.estado = 'yendose'; c.contento = false; c.dir = c.x < W / 2 ? -1 : 1;
    j.vidas--; j.racha = 0;
    texto(c.x, piso - 150, '¡miau!', '#fff', 28);
    S.miau();
    if (navigator.vibrate) navigator.vibrate(60);
    marcador();
    if (j.vidas <= 0) { j.fin = 1.1; }
  }

  function atrapar(a) {
    S.ayuda();
    if (a.tipo === 'grande') { j.p.grande = 8; texto(j.p.x, bordeY - 120, '¡Paraguas gigante!', '#ffe14d', 26); return; }
    // El sol borra la nube a la que más lluvia le queda.
    const n = j.nubes.filter(m => m.estado !== 'fuera').sort((a1, b) => (b.dura - (b.estado === 'llueve' ? b.t : 0)) - (a1.dura - (a1.estado === 'llueve' ? a1.t : 0)))[0];
    if (n) { n.estado = 'fuera'; n.t = 0; }
    texto(j.p.x, bordeY - 120, '¡Salió el sol!', '#ffe14d', 26);
  }

  // Altura de la tela en x; null si x cae afuera del paraguas.
  function alturaTela(x) {
    const d = (x - j.p.x) / (j.p.ancho / 2);
    return Math.abs(d) >= 1 ? null : bordeY - j.p.ancho * 0.43 * Math.sqrt(1 - d * d);
  }

  function salpicar(x, y) { if (j.chispas.length < 90) j.chispas.push({ tipo: 'agua', x, y, vida: 1 }); }

  function avanzar(dt) {
    if (j.fin > 0) { j.fin -= dt; if (j.fin <= 0) { terminar(); return; } dt *= 0.35; }
    j.t += dt;
    if (j.nivel < NIVELES.length - 1 && j.t >= NIVELES[j.nivel + 1].desde) {
      j.nivel++; j.fundido = 0;
      texto(W / 2, H * 0.42, '¡' + nivel().nombre + '!', '#7fe0ff', 46);
      marcador();
    }
    j.fundido = Math.min(1, j.fundido + dt / 1.5);
    const N = nivel();

    // Viento: ráfagas que tuercen la lluvia y empujan el paraguas.
    if (N.viento) {
      if (j.rafaga > 0) { j.rafaga -= dt; if (j.rafaga <= 0) { j.dirViento = 0; j.proximaRafaga = azar(5, 9); } }
      else if ((j.proximaRafaga -= dt) <= 0) { j.rafaga = azar(2, 3.2); j.dirViento = elegir([-1, 1]); }
      if (!CALMO) { j.rayo = Math.max(0, j.rayo - dt * 2.5); if ((j.proximoRayo -= dt) <= 0) { j.rayo = 1; j.rayoX = azar(80, W - 80); j.proximoRayo = azar(6, 12); S.trueno(); } }
    }
    j.viento += ((j.dirViento || 0) - j.viento) * Math.min(1, dt * 3);

    // Paraguas
    const p = j.p;
    if (teclas) { p.meta += teclas * 620 * dt; p.movido = true; }
    p.meta = limitar(p.meta, 30, W - 30);
    p.grande = Math.max(0, p.grande - dt);
    p.ancho += ((p.grande > 0 ? ANCHO_GRANDE : ANCHO) - p.ancho) * Math.min(1, dt * 7);
    const paso = limitar((p.meta + j.viento * 46 - p.x) * Math.min(1, dt * 16), -1250 * dt, 1250 * dt);
    p.x += paso;
    p.giro = (p.giro || 0) + (limitar(paso / dt / 5000, -0.14, 0.14) + j.viento * 0.06 - (p.giro || 0)) * Math.min(1, dt * 10);

    // Gatos
    const activos = j.gatos.filter(c => c.estado !== 'yendose').length;
    const cupo = j.t < 9 ? 1 : N.gatos;
    if (activos < cupo && !j.fin && (j.proximoGato -= dt) <= 0) { entrarGato(); j.proximoGato = azar(0.7, 1.9) / apuro(); }
    for (const c of j.gatos) {
      c.fase += dt; c.golpe += dt;
      if (c.estado === 'llegando') {
        const d = c.lugar - c.x, v = 210 * dt;
        c.x += limitar(d, -v, v);
        if (Math.abs(d) <= v) c.estado = 'sentado';
      } else if (c.estado === 'sentado') {
        if (!c.nube) { if ((c.espera -= dt) <= 0) formarNube(c); }
        if (c.golpe > 1) c.mojado = Math.max(0, c.mojado - 0.05 * dt);
        if (c.mojado >= 1) empapar(c);
        else if (c.nube && c.nube.estado === 'fuera' && c.nube.t > 0.35) salvar(c);
      } else c.x += c.dir * (c.contento ? 190 : 400) * dt;
    }
    j.gatos = j.gatos.filter(c => c.estado !== 'yendose' || (c.x > -90 && c.x < W + 90));

    // Nubes y gotas
    let lloviendo = 0;
    for (const n of j.nubes) {
      n.t += dt;
      if (n.estado === 'formando' && n.t > 1.7 / Math.min(1.5, apuro())) { n.estado = 'llueve'; n.t = 0; }
      if (n.estado === 'llueve') {
        lloviendo++;
        if (n.t > n.dura) { n.estado = 'fuera'; n.t = 0; }
        n.falta += N.gotas * dt;
        while (n.falta >= 1) {
          n.falta--;
          j.gotas.push({ x: n.x + azar(-75, 75), y: n.y + 34, v: N.caida * azar(0.92, 1.08), hielo: N.id === 'granizo' && Math.random() < 0.35, s: azar(0.8, 1.1) });
        }
      }
    }
    j.nubes = j.nubes.filter(n => n.estado !== 'fuera' || n.t < 0.7);
    S.lluvia(lloviendo ? N.ruido * (0.6 + 0.2 * Math.min(2, lloviendo)) : 0);

    // Un gato mide unos 76 de los 150 de ancho de la lluvia: de ahí sale cuánto moja cada gota.
    const moja = apuro() / (N.aguante * N.gotas * 76 / 150);
    const techoGato = piso - 118;
    j.gotas = j.gotas.filter(d => {
      const antes = d.y;
      d.y += d.v * dt;
      d.x += j.viento * 75 * dt;
      const tela = alturaTela(d.x);
      if (tela !== null && d.y >= tela && antes <= bordeY) { salpicar(d.x, tela); S.tic(); return false; }
      if (d.y >= techoGato) {
        const c = j.gatos.find(o => o.estado === 'sentado' && Math.abs(o.x - d.x) < 38);
        if (c) { c.mojado = Math.min(1, c.mojado + moja * (d.hielo ? 1.5 : 1)); c.golpe = 0; salpicar(d.x, techoGato); return false; }
      }
      if (d.y >= piso) { salpicar(d.x, piso + 3); return false; }
      return true;
    });

    // Ayudas
    if ((j.proximaAyuda -= dt) <= 0) { j.ayudas.push({ tipo: elegir(['sol', 'grande']), x: azar(60, W - 60), y: 150, t: 0 }); j.proximaAyuda = azar(17, 26); }
    j.ayudas = j.ayudas.filter(a => {
      a.y += 135 * dt; a.t += dt;
      if (Math.abs(a.x - p.x) < p.ancho / 2 + 26 && a.y > bordeY - p.ancho * 0.43 - 30 && a.y < bordeY + 20) { atrapar(a); return false; }
      return a.y < piso + 20;
    });

    j.chispas = j.chispas.filter(s => { s.vida -= dt * (s.tipo === 'agua' ? 5 : 1.1); if (s.vy) { s.y += s.vy * dt; s.x += s.vx * dt; } return s.vida > 0; });
    j.textos = j.textos.filter(t => { t.vida -= dt * 0.8; t.y -= 34 * dt; return t.vida > 0; });
  }

  // ---------- Dibujo ----------
  function escribir(t, x, y, tam, color = '#fff', peso = 700, borde = 7, alfa = 1) {
    g.save();
    g.globalAlpha *= alfa;
    g.font = `${peso} ${tam}px Poppins, system-ui, sans-serif`;
    g.textAlign = 'center'; g.lineJoin = 'round';
    if (borde) { g.lineWidth = borde; g.strokeStyle = A.TINTA; g.strokeText(t, x, y); }
    g.fillStyle = color; g.fillText(t, x, y);
    g.restore();
  }
  function sombra(x, s = 1) {
    g.fillStyle = 'rgba(0,0,0,.3)';
    g.beginPath(); g.ellipse(x, piso + 2, 46 * s, 8 * s, 0, 0, 7); g.fill();
  }
  function dibujarGato(c) {
    const anda = c.estado !== 'sentado';
    const salto = anda ? Math.abs(Math.sin(c.fase * (c.contento === false ? 17 : 11))) * 13 : 0;
    const giro = anda ? Math.sin(c.fase * 11) * 0.07 : 0;
    const respira = anda ? 1 : 1 + Math.sin(c.fase * 3) * 0.012;
    const bajoLluvia = c.nube && c.nube.estado === 'llueve';
    const animo = c.contento === false ? 'enojado' : c.contento ? 'feliz'
      : c.golpe < 0.6 ? (c.mojado > 0.65 ? 'enojado' : 'asustado') : bajoLluvia ? 'feliz' : 'normal';
    sombra(c.x);
    poner(`gato-${c.pelo}-${animo}-${c.mojado > 0.35 ? 1 : 0}`, c.x, piso - salto, ESCALA_GATO, giro, 1, ESCALA_GATO * respira);
  }
  function dibujarBarra(c) {
    if (c.estado !== 'sentado') return;
    const x = c.x - 37, y = piso + 16;
    g.fillStyle = A.TINTA; g.beginPath(); g.roundRect(x, y, 74, 13, 6.5); g.fill();
    if (c.mojado > 0.03) {
      g.fillStyle = c.mojado > 0.65 ? '#ff5a5f' : c.mojado > 0.35 ? '#ffc21a' : '#4fd18b';
      g.beginPath(); g.roundRect(x + 3, y + 3, Math.max(7, 68 * c.mojado), 7, 3.5); g.fill();
    }
    poner('gota', x - 9, y + 7, 0.75);
  }
  function dibujarNube(n) {
    if (n.estado === 'fuera') { poner('nube0', n.x, n.y - n.t * 30, 0.9 + n.t * 0.2, 0, 1 - n.t / 0.7); return; }
    const mece = Math.sin(j.t * 2 + n.x) * 3;
    if (n.estado === 'llueve') { poner('nube2', n.x, n.y + mece, 0.92); return; }
    const a = limitar(n.t / 1.7, 0, 1), s = 0.35 + 0.57 * Math.sqrt(a);
    poner('nube0', n.x, n.y + mece, s, 0, limitar(a * 5, 0, 1));
    poner('nube1', n.x, n.y + mece, s, 0, limitar((a - 0.3) * 4, 0, 1));
    poner('nube2', n.x, n.y + mece, s, 0, limitar((a - 0.75) * 4, 0, 1));
  }
  function dibujarParaguas(x, y, ancho, giro, parte) {
    g.save();
    g.translate(x, y); g.rotate(giro);
    if (parte === 'palo') poner('palo', 0, 0);
    else poner('tela', 0, 0, ancho / ANCHO);
    g.restore();
  }
  function dibujarPartida() {
    const N = nivel();
    if (j.fundido < 1 && j.nivel) ponerFondo(NIVELES[j.nivel - 1].id);
    ponerFondo(N.id, j.nivel ? j.fundido : 1);
    if (j.rayo > 0.02) {
      g.fillStyle = `rgba(220,235,255,${j.rayo * 0.28})`; g.fillRect(0, 0, W, H);
      g.save(); g.globalAlpha = Math.min(1, j.rayo * 2); g.translate(j.rayoX, 150);
      g.beginPath(); [[34, 0], [0, 74], [26, 74], [4, 140], [66, 52], [38, 52], [62, 0]].forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath();
      g.fillStyle = '#ffe14d'; g.strokeStyle = A.TINTA; g.lineWidth = 4; g.lineJoin = 'round'; g.fill(); g.stroke(); g.restore();
    }
    if (Math.abs(j.viento) > 0.15) {
      g.save(); g.strokeStyle = '#fff'; g.globalAlpha = Math.abs(j.viento) * 0.3; g.lineWidth = 4; g.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const largo = 90 + i * 14, pos = ((j.t * 420 + i * 173) % (W + 300)) - 150, x = j.viento > 0 ? pos : W - pos, y = H * 0.36 + i * 58;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + largo / 2, y - 14, x + largo, y); g.stroke();
      }
      g.restore();
    }
    const p = j.p;
    dibujarParaguas(p.x, bordeY, p.ancho, p.giro || 0, 'palo');
    j.gatos.forEach(dibujarGato);
    for (const d of j.gotas) poner(d.hielo ? 'granizo' : 'gota', d.x, d.y, d.s, d.hielo ? 0 : -j.viento * 0.12);
    j.nubes.forEach(dibujarNube);
    dibujarParaguas(p.x, bordeY, p.ancho, p.giro || 0, 'tela');
    j.gatos.forEach(dibujarBarra);
    j.ayudas.forEach(a => poner(a.tipo, a.x + Math.sin(a.t * 2.5) * 12, a.y, 1 + Math.sin(a.t * 6) * 0.05));
    g.strokeStyle = '#8fe3ff'; g.lineWidth = 3; g.lineCap = 'round';
    for (const s of j.chispas) {
      if (s.tipo === 'corazon') { poner('corazon', s.x, s.y, 1, 0, Math.min(1, s.vida * 2)); continue; }
      const r = (1 - s.vida) * 6;
      g.globalAlpha = s.vida;
      g.beginPath();
      g.moveTo(s.x - 4 - r, s.y - 4 - r); g.lineTo(s.x - 10 - r, s.y - 11 - r);
      g.moveTo(s.x, s.y - 5 - r); g.lineTo(s.x, s.y - 14 - r);
      g.moveTo(s.x + 4 + r, s.y - 4 - r); g.lineTo(s.x + 10 + r, s.y - 11 - r);
      g.stroke(); g.globalAlpha = 1;
    }
    for (const t of j.textos) escribir(t.t, t.x, t.y, t.tam, t.color, 700, 7, Math.min(1, t.vida * 2.5));
    if (!p.movido) escribir('← arrastrá el paraguas →', W / 2, piso + 84, 22, '#fff', 600, 5);
  }
  function dibujarInicio(t) {
    ponerFondo('garua');
    poner('nube0', 130, H * 0.2 - 60, 0.85);
    poner('nube1', 410, H * 0.2 - 25, 0.95);
    for (let i = 0; i < 16; i++) {
      const x = i % 2 ? 400 + (i * 37 % 120) : 20 + (i * 41 % 120);
      const y0 = H * 0.24, alto = piso - y0;
      poner('gota', x, y0 + (t * 260 + i * 97) % alto, 0.9);
    }
    const y = piso - 205;
    dibujarParaguas(W / 2, y + 20, 280, Math.sin(t * 1.4) * 0.02, 'palo');
    for (const [x, pelo, animo] of [[205, 'naranja', 'feliz'], [335, 'negro', 'normal']]) {
      sombra(x, 1.1);
      poner(`gato-${pelo}-${animo}-0`, x, piso, 0.9, 0, 1, 0.9 + Math.sin(t * 3 + x) * 0.01);
    }
    dibujarParaguas(W / 2, y, 280, Math.sin(t * 1.4) * 0.02, 'tela');
  }
  function dibujarFinal(t) {
    ponerFondo('sol');
    const y = H * 0.15;
    const luz = g.createRadialGradient(W / 2, y, 4, W / 2, y, 58);
    luz.addColorStop(0, '#ffe600'); luz.addColorStop(1, '#ff9a00');
    g.fillStyle = luz; g.strokeStyle = A.TINTA; g.lineWidth = 5;
    g.beginPath(); g.arc(W / 2, y, 58, 0, 7); g.fill(); g.stroke();
    poner('nube0', 165, y + 36, 0.72); poner('nube0', 390, y + 24, 0.6);
    A.PELOS.forEach((pelo, i) => {
      const x = 76 + i * 97, salto = Math.max(0, Math.sin(t * 4 + i * 1.3)) * 10;
      sombra(x, 0.8);
      poner(`gato-${pelo}-feliz-0`, x, piso - salto, 0.66);
    });
  }

  function cuadro(ahora) {
    const dt = Math.min(0.034, (ahora - ultimo) / 1000 || 0);
    ultimo = ahora;
    if (estado === 'jugando') avanzar(dt);
    g.setTransform(k, 0, 0, k, 0, 0);
    if (estado === 'inicio') dibujarInicio(ahora / 1000);
    else if (estado === 'final') dibujarFinal(ahora / 1000);
    else dibujarPartida();
    requestAnimationFrame(cuadro);
  }

  // ---------- Carteles ----------
  function cambiar(a) { estado = a; raiz.dataset.estado = a; if (a !== 'jugando') S.lluvia(0); }
  function marcador() {
    $('puntos').textContent = miles(j.puntos);
    $('nivel').textContent = nivel().nombre;
    $('vidas').setAttribute('aria-label', j.vidas + ' vidas');
    [...$('vidas').children].forEach((v, i) => v.classList.toggle('perdida', i >= j.vidas));
  }
  function jugar() {
    S.iniciar();
    j = nueva();
    raiz.querySelector('.doble').hidden = j.multiplica === 1;
    marcador();
    cambiar('jugando');
  }
  function pausar() { if (estado === 'jugando') { teclas = 0; cambiar('pausa'); } }
  function terminar() {
    const antes = leerRecord(), es = j.puntos > antes;
    if (es) try { localStorage.setItem(RECORD, j.puntos); } catch (e) { /* sin guardar */ }
    $('final-puntos').textContent = miles(j.puntos);
    $('final-record').textContent = es ? '¡Récord nuevo!' : 'puntos · tu récord: ' + miles(antes);
    $('final-secos').textContent = j.secos;
    $('final-racha').textContent = j.mejorRacha;
    $('final-tiempo').textContent = minutos(j.t);
    cambiar('final');
    S.fin();
    actualizarLluvia();
  }

  // Imagen 1080×1920 para mandar por WhatsApp o subir a una historia.
  async function compartir() {
    const b = $('compartir');
    b.disabled = true;
    try {
      const c = document.createElement('canvas');
      c.width = 1080; c.height = 1920;
      const f = c.getContext('2d');
      const [fondo, sol] = await Promise.all([
        imagen(0, 0, W, 960, A.fondo('sol', 960, 830), 2),
        imagen(-60, -60, 120, 120, `<circle r="56" fill="url(#sol)" stroke="${A.TINTA}" stroke-width="5"/>`, 2),
      ]);
      f.scale(2, 2);
      const pon = (i, x, y, s = 1) => f.drawImage(i.c, x + i.x * s, y + i.y * s, i.w * s, i.h * s);
      const di = (t, y, tam, color, x = W / 2, peso = 700) => { f.font = `${peso} ${tam}px Poppins, system-ui, sans-serif`; f.textAlign = 'center'; f.fillStyle = color; f.fillText(t, x, y); };
      pon(fondo, 0, 0); pon(sol, 270, 130); pon(img.nube0, 165, 170, 0.72); pon(img.nube0, 390, 155, 0.6);
      f.fillStyle = 'rgba(6,42,85,.94)'; f.strokeStyle = '#7fe0ff'; f.lineWidth = 3;
      f.beginPath(); f.roundRect(45, 235, 450, 385, 34); f.fill(); f.stroke();
      di('Michis al reparo', 295, 38, '#fff');
      di(miles(j.puntos), 405, 88, '#ffe14d');
      di('puntos', 440, 22, '#bfe6ff', W / 2, 500);
      [[130, j.secos, 'michis secos'], [270, j.mejorRacha, 'mejor racha'], [410, minutos(j.t), 'minutos']].forEach(([x, a, t]) => { di(a, 515, 36, '#fff', x); di(t, 545, 17, '#bfe6ff', x, 500); });
      di('¿Me ganás?', 595, 24, '#7fe0ff', W / 2, 600);
      A.PELOS.forEach((pelo, i) => pon(img[`gato-${pelo}-feliz-0`], 76 + i * 97, i % 2 ? 795 : 815, 0.7));
      di('chaparron.pages.dev', 915, 22, '#fff', W / 2, 600);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92));
      const archivo = new File([blob], 'michis-al-reparo.jpg', { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [archivo] })) await navigator.share({ files: [archivo], title: 'Michis al reparo' });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = archivo.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (e) {
      if (e.name !== 'AbortError') { b.textContent = 'No se pudo'; setTimeout(() => { b.textContent = 'Compartir'; }, 2000); }
    } finally { b.disabled = false; }
  }

  // Si la estación está midiendo lluvia ahora, la próxima partida vale doble.
  async function actualizarLluvia() {
    if (typeof SUPABASE_URL === 'undefined') return;
    try {
      const r = await fetch(SUPABASE_URL + '/rest/v1/station_latest?id=eq.1&select=rain_rate_mmh,observed_at', {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
      });
      const [f] = r.ok ? await r.json() : [];
      llueveDeVerdad = !!f && Number(f.rain_rate_mmh) > 0 && Date.now() - new Date(f.observed_at) < 30 * 60000;
    } catch (e) { llueveDeVerdad = false; }
    raiz.querySelector('.llueve').hidden = !llueveDeVerdad;
  }

  // ---------- Controles ----------
  function mover(e) {
    if (estado !== 'jugando') return;
    const r = lienzo.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W;
    if (e.type === 'pointerdown') { mouseX = x; try { lienzo.setPointerCapture(e.pointerId); } catch (err) { /* sigue igual */ } }
    if (e.pointerType !== 'mouse' && mouseX === null) return;
    if (mouseX !== null && Math.abs(x - mouseX) > 8) j.p.movido = true;
    j.p.meta = x;
  }
  lienzo.addEventListener('pointerdown', mover);
  lienzo.addEventListener('pointermove', mover);
  for (const ev of ['pointerup', 'pointercancel']) lienzo.addEventListener(ev, () => { mouseX = null; });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') teclas = -1;
    else if (e.key === 'ArrowRight') teclas = 1;
    else if (e.key === 'Escape') { if (estado === 'pausa') cambiar('jugando'); else pausar(); }
  });
  document.addEventListener('keyup', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') teclas = 0; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
  $('jugar').addEventListener('click', jugar);
  $('otra').addEventListener('click', jugar);
  $('pausa').addEventListener('click', pausar);
  $('seguir').addEventListener('click', () => { S.iniciar(); cambiar('jugando'); });
  $('compartir').addEventListener('click', compartir);
  $('sonido').addEventListener('click', () => raiz.classList.toggle('silencio', S.alternar()));
  window.addEventListener('resize', medir);

  raiz.classList.toggle('silencio', S.silencio);
  $('vidas').innerHTML = A.svg(-52, -156, 104, 100, A.cabeza('naranja', 'feliz')).repeat(VIDAS);
  if (leerRecord()) $('lema').textContent = 'Tu récord: ' + miles(leerRecord()) + ' puntos';
  medir();
  actualizarLluvia();
  cargarImagenes().then(() => requestAnimationFrame(cuadro));
})();
