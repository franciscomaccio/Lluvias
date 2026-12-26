// ¡Salvá la ropa!: se cuelga con sol y se descuelga antes de que se largue a llover.
// Igual que en juego.js, el mundo mide 540 de ancho y los carteles son HTML (ropa.html).
(() => {
  'use strict';
  const A = window.MichisArte, R = window.RopaArte, S = window.MichisSonido, C = window.JuegoComun;
  const { imagen, azar, limitar, elegir, miles } = C;
  const $ = (id) => document.getElementById(id);
  const raiz = $('juego'), lienzo = $('lienzo'), g = lienzo.getContext('2d');
  const W = 540, BROCHES = 5, RECORD = 'ropaRecord', SECADO = 6.5, ESCALA = 0.88;
  const LUGARES_X = [100, 213, 327, 440], CANASTO_X = [92, 448]; // [para colgar, seca]
  const CIELOS = { sol: 'Sol a pleno', nublado: 'Se está nublando', lluvia: '¡Se largó!' };
  const CALMO = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let H = 960, piso = 830, sogas = [350, 560], k = 1;
  let img = {}, fondos = {}, estado = 'inicio', doble = false, j = null, ultimo = 0;

  // ---------- Imágenes ----------
  async function cargarImagenes() {
    const lista = {
      gota: imagen(-10, -16, 20, 32, A.gota()), corazon: imagen(-20, -20, 40, 34, A.corazon()),
      broche: imagen(-8, -16, 16, 32, R.broche()), canasto: imagen(-78, -68, 156, 84, R.canasto()), sol: imagen(-72, -72, 144, 144, R.sol(44)),
    };
    for (const t of [0, 1, 2]) lista['nube' + t] = imagen(-112, -72, 224, 104, A.nube(t));
    for (const [tipo, colores] of Object.entries(R.COLORES)) for (const c of colores) {
      lista[`${tipo}-${c}`] = imagen(-62, -18, 124, 132, R.prenda(tipo, c));
      lista[`${tipo}-${c}-suelta`] = imagen(-62, -18, 124, 132, R.suelta(tipo, c));
      lista['bulto-' + c] = lista['bulto-' + c] || imagen(-28, -24, 56, 48, R.bulto(c));
    }
    for (const pelo of A.PELOS) for (const animo of ['normal', 'feliz', 'asustado']) lista[`gato-${pelo}-${animo}`] = imagen(-75, -160, 165, 170, A.gato(pelo, animo, 0));
    for (const p of R.PERROS) for (const animo of ['feliz', 'sacude']) lista[`perro-${p}-${animo}`] = imagen(-98, -165, 196, 180, R.perro(p, animo));
    img = await C.imagenes(lista);
  }
  async function cargarFondos() {
    const alto = H, lista = {};
    for (const id of ['sol', 'garua', 'tormenta']) lista[id] = imagen(0, 0, W, alto, A.fondo(id, alto, piso), k);
    const r = await C.imagenes(lista);
    if (alto === H) fondos = r;
  }
  function ponerFondo(id, alfa = 1) {
    if (alfa <= 0) return;
    g.globalAlpha = alfa;
    if (fondos[id]) g.drawImage(fondos[id].c, 0, 0, W, H);
    else if (id === 'sol') { g.fillStyle = '#1877c9'; g.fillRect(0, 0, W, H); }
    g.globalAlpha = 1;
  }
  function poner(nombre, x, y, s = 1, giro = 0, alfa = 1, sx = s) {
    const i = img[nombre];
    if (!i || alfa <= 0) return;
    g.save();
    g.globalAlpha *= alfa;
    g.translate(x, y);
    if (giro) g.rotate(giro);
    g.scale(sx, s);
    g.drawImage(i.c, i.x, i.y, i.w, i.h);
    g.restore();
  }

  // ---------- Tamaño ----------
  function medir() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const ancho = Math.min(vw, vh * (vw > vh ? 0.5625 : 0.675));
    raiz.style.width = ancho + 'px';
    raiz.style.setProperty('--u', ancho / W + 'px');
    const alto = Math.round(vh * W / ancho), cambia = alto !== H || !fondos.sol;
    k = Math.min(2.2, ancho * (window.devicePixelRatio || 1) / W);
    H = alto; piso = H - 130;
    const abajo = piso - 270;
    sogas = [262 + Math.max(0, abajo - 400) * 0.55, abajo];
    lienzo.width = Math.round(W * k); lienzo.height = Math.round(H * k);
    if (cambia) cargarFondos().catch(() => {});
  }
  // La soga cae un poco en el medio.
  const alturaSoga = (y, x) => y - 14 + 60 * (x / W) * (1 - x / W);
  const lugarXY = (l) => ({ x: LUGARES_X[l % 4], y: alturaSoga(sogas[l < 4 ? 0 : 1], LUGARES_X[l % 4]) + 2 });

  // ---------- Partida ----------
  function prendaNueva() {
    const tipo = Math.random() < 0.28 ? 'media' : elegir(['remera', 'pantalon', 'vestido', 'toalla', 'buzo']);
    return { tipo, color: elegir(R.COLORES[tipo]), seco: 0, agua: 0, aguanta: azar(0.88, 1.15), t: 0, floja: 0, fase: azar(0, 6) };
  }
  function nueva() {
    return {
      t: 0, puntos: 0, broches: BROCHES, racha: 0, secas: 0, chaparrones: 0, multiplica: doble ? 2 : 1,
      soga: Array(8).fill(null), cola: [prendaNueva(), prendaNueva(), prendaNueva(), prendaNueva()], secasColor: [],
      cielo: 'sol', tCielo: 0, dura: 13, ciclo: 0, oscuro: 0, amague: false, rayo: 0,
      animales: [], proximoGato: 11, proximoPerro: 24, proximaRafaga: 45, viento: 0, soplo: 0, dir: 1,
      gotas: [], chispas: [], vuelos: [], textos: [], colgadas: 0, fin: 0,
    };
  }
  // Cada chaparrón avisa menos, moja más rápido y deja menos rato de sol.
  const ritmo = () => ({
    sol: Math.max(7, 13 - j.ciclo * 0.9), aviso: Math.max(0.7, 3.4 - j.ciclo * 0.3),
    lluvia: azar(4, 5.5), aguante: Math.max(0.8, 3 - j.ciclo * 0.22),
  });

  function texto(x, y, t, color = '#fff', tam = 26) { j.textos.push({ x: limitar(x, 80, W - 80), y, t, color, tam, vida: 1 }); }
  function volar(p, desde, hasta, alfaFin = 1) { j.vuelos.push({ p, desde, hasta, alfaFin, t: 0 }); }
  const canasto = (i) => ({ x: CANASTO_X[i], y: piso - 70 });

  function perderBroche(x, y, motivo) {
    j.broches--; j.racha = 0;
    texto(x, y, motivo, '#fff', 25);
    if (navigator.vibrate) navigator.vibrate(60);
    marcador();
    if (j.broches <= 0 && !j.fin) j.fin = 1.1;
  }
  function colgar(l) {
    const p = j.cola.shift();
    j.cola.push(prendaNueva());
    p.t = 0;
    j.soga[l] = p; j.colgadas++;
    S.broche();
  }
  function descolgar(l) {
    const p = j.soga[l], { x, y } = lugarXY(l);
    j.soga[l] = null;
    S.broche();
    if (p.seco >= 1) {
      j.secas++; j.racha++;
      const gana = (10 + Math.min(5, Math.floor(j.racha / 3)) * 2) * j.multiplica;
      j.puntos += gana;
      texto(x, y + 20, '+' + gana, '#ffe14d', 30);
      S.contento();
    } else if (p.seco >= 0.5) {
      const gana = Math.round(p.seco * 5) * j.multiplica;
      j.puntos += gana;
      texto(x, y + 20, '+' + gana, '#bfe6ff', 24);
    } else { volar(p, { x, y }, canasto(0)); return; } // seguía mojada: vuelve al canasto
    j.secasColor = [...j.secasColor, p.color].slice(-4);
    volar(p, { x, y }, canasto(1));
    marcador();
  }

  function espantar(a) {
    if (a.estado === 'huye' && !a.presa) return;
    if (a.presa) {
      texto(a.x, piso - 150, '¡La soltó!', '#ffe14d', 24);
      volar(a.presa, { x: a.x, y: piso - 80 }, canasto(0));
      a.presa = null;
    } else {
      j.puntos += 3 * j.multiplica;
      texto(a.x, piso - 150, '¡Fuera! +' + 3 * j.multiplica, '#ffe14d', 24);
      marcador();
    }
    a.asustado = true;
    huir(a);
    if (a.es === 'gato') S.miau(); else S.guau();
  }
  function huir(a) { a.estado = 'huye'; a.dir = a.x < W / 2 ? -1 : 1; }

  function tocar(x, y) {
    const a = j.animales.find(o => Math.abs(o.x - x) < 62 && y > piso - 150 + (o.alto || 0) && y < piso + 30);
    if (a) { espantar(a); return; }
    for (let l = 0; l < 8; l++) {
      const s = lugarXY(l);
      if (Math.abs(s.x - x) > 56 || y < s.y - 28 || y > s.y + 128) continue;
      const p = j.soga[l];
      if (!p) colgar(l);
      else if (p.floja > 0 && p.seco < 1) { p.floja = 0; S.broche(); texto(s.x, s.y + 20, '¡Agarrada!', '#fff', 22); }
      else descolgar(l);
      return;
    }
  }

  // ---------- Reglas ----------
  function cambiarCielo(c, dura) {
    j.cielo = c; j.tCielo = 0; j.dura = dura;
    marcador();
  }
  function avanzarCielo(dt) {
    j.tCielo += dt;
    const meta = j.cielo === 'sol' ? 0 : j.cielo === 'nublado' ? 0.5 : 1;
    j.oscuro += (meta - j.oscuro) * Math.min(1, dt * 2.6);
    if (j.tCielo < j.dura) return;
    const r = ritmo();
    if (j.cielo === 'sol') {
      // Desde el tercer chaparrón, a veces el cielo amaga y no llueve.
      j.amague = j.ciclo >= 2 && !j.amague && Math.random() < 0.25;
      cambiarCielo('nublado', r.aviso);
    } else if (j.cielo === 'nublado') {
      if (j.amague) { texto(W / 2, H * 0.3, '¡Era un amague!', '#7fe0ff', 32); cambiarCielo('sol', r.sol * 0.7); return; }
      cambiarCielo('lluvia', r.lluvia);
      j.rayo = CALMO ? 0 : 1;
      S.trueno();
    } else {
      j.chaparrones++; j.ciclo++;
      texto(W / 2, H * 0.3, '¡Salió el sol!', '#ffe14d', 38);
      for (const p of j.soga) if (p) p.agua = 0;
      cambiarCielo('sol', ritmo().sol);
    }
  }
  function avanzarRopa(dt) {
    const llueve = j.cielo === 'lluvia' && j.tCielo > 0.35, aguante = ritmo().aguante;
    const seca = (j.cielo === 'sol' ? 1 : 0.4) / SECADO;
    j.soga.forEach((p, l) => {
      if (!p) return;
      p.t += dt; p.fase += dt * (1 + j.viento * 3);
      const s = lugarXY(l);
      if (llueve) {
        p.agua += dt / (aguante * p.aguanta);
        p.seco = Math.max(0, p.seco - dt * 0.12);
        if (p.agua >= 1) { j.soga[l] = null; volar(p, s, { x: s.x, y: piso - 40 }, 0); perderBroche(s.x, s.y + 40, '¡Empapada!'); }
      } else p.seco = Math.min(1, p.seco + dt * seca);
      if (p.floja > 0 && (p.floja -= dt) <= 0 && j.soga[l]) {
        j.soga[l] = null;
        volar(p, s, { x: j.dir > 0 ? W + 120 : -120, y: s.y - 120 });
        perderBroche(s.x, s.y + 40, '¡Se voló!');
      }
    });
  }
  function avanzarViento(dt) {
    j.viento += ((j.soplo > 0 ? 1 : j.cielo === 'lluvia' ? 0.45 : 0.05) - j.viento) * Math.min(1, dt * 3);
    if (j.soplo > 0) { j.soplo -= dt; return; }
    if ((j.proximaRafaga -= dt) > 0) return;
    j.proximaRafaga = azar(9, 16);
    const colgada = j.soga.filter(p => p && !p.floja && p.t > 1);
    if (!colgada.length || j.cielo === 'lluvia') return;
    j.soplo = 2.4; j.dir = elegir([-1, 1]);
    elegir(colgada).floja = 2.6;
  }
  function entrar(es) {
    const izq = Math.random() < 0.5;
    const a = { es, x: izq ? -70 : W + 70, dir: izq ? 1 : -1, estado: 'viene', t: 0, fase: 0, alto: 0, presa: null };
    a.pelo = es === 'gato' ? elegir(A.PELOS) : elegir(R.PERROS);
    a.meta = es === 'gato' ? null : elegir([175, 270, 365]);
    j.animales.push(a);
    if (es === 'perro') S.guau();
  }
  const mediaPara = (a) => { // la media colgada que le queda más cerca al gato
    let mejor = -1;
    j.soga.forEach((p, l) => { if (p && p.tipo === 'media' && (mejor < 0 || Math.abs(lugarXY(l).x - a.x) < Math.abs(lugarXY(mejor).x - a.x))) mejor = l; });
    return mejor;
  };
  function avanzarAnimales(dt) {
    if ((j.proximoGato -= dt) <= 0) {
      const hay = j.soga.some(p => p && p.tipo === 'media');
      if (hay && !j.animales.some(a => a.es === 'gato')) { entrar('gato'); j.proximoGato = Math.max(5, 11 - j.ciclo * 0.7) * azar(0.8, 1.3); } else j.proximoGato = 1;
    }
    if ((j.proximoPerro -= dt) <= 0) { entrar('perro'); j.proximoPerro = Math.max(8, 17 - j.ciclo) * azar(0.8, 1.3); }
    for (const a of j.animales) {
      a.t += dt; a.fase += dt;
      if (a.estado === 'huye') { a.x += a.dir * (a.asustado ? 430 : 260) * dt; continue; }
      if (a.es === 'gato') {
        const l = mediaPara(a);
        if (a.estado === 'salta') {
          a.alto = -Math.sin(Math.min(1, a.t / 0.45) * Math.PI) * 60;
          if (a.t < 0.45) continue;
          a.alto = 0;
          if (l >= 0 && Math.abs(lugarXY(l).x - a.x) < 40) {
            a.presa = j.soga[l]; j.soga[l] = null;
            texto(a.x, piso - 150, '¡La media!', '#fff', 24); S.miau();
          }
          huir(a); continue;
        }
        if (l < 0) { huir(a); continue; } // ya no hay medias
        const d = lugarXY(l).x - a.x;
        if (Math.abs(d) > 4) { a.x += limitar(d, -165 * dt, 165 * dt); a.t = 0; a.estado = 'viene'; }
        else { a.estado = 'acecha'; if (a.t > 0.9) { a.estado = 'salta'; a.t = 0; } }
      } else if (a.estado === 'viene') {
        const d = a.meta - a.x;
        a.x += limitar(d, -190 * dt, 190 * dt);
        if (Math.abs(d) < 3) { a.estado = 'espera'; a.t = 0; }
      } else if (a.estado === 'espera') { if (a.t > 1.5) { a.estado = 'sacude'; a.t = 0; } }
      else if (a.estado === 'sacude') {
        for (let i = 0; i < 2; i++) if (Math.random() < dt * 30) { const an = azar(-2.9, -0.25); j.chispas.push({ tipo: 'gota', x: a.x, y: piso - 80, vx: Math.cos(an) * 330, vy: Math.sin(an) * 520, vida: 1 }); }
        for (let l = 4; l < 8; l++) { const p = j.soga[l]; if (p && Math.abs(lugarXY(l).x - a.x) < 125) p.seco = Math.max(0, p.seco - dt * 0.55); }
        if (a.t > 1.1) huir(a);
      }
    }
    j.animales = j.animales.filter(a => {
      if (a.estado !== 'huye' || (a.x > -100 && a.x < W + 100)) return true;
      if (a.presa) perderBroche(a.x, piso - 160, '¡Se la llevó!');
      return false;
    });
  }
  function avanzar(dt) {
    if (j.fin > 0) { j.fin -= dt; if (j.fin <= 0) { terminar(); return; } dt *= 0.35; }
    j.t += dt;
    avanzarCielo(dt); avanzarViento(dt);
    if (!j.fin) { avanzarRopa(dt); avanzarAnimales(dt); }
    j.rayo = Math.max(0, j.rayo - dt * 2.5);
    if (j.cielo === 'lluvia') for (let n = dt * 75; n > 0; n--) if (Math.random() < n) j.gotas.push({ x: azar(-40, W + 40), y: 215, s: azar(0.7, 1.05), fin: piso + azar(0, 90) });
    j.gotas = j.gotas.filter(d => { d.y += 720 * dt; d.x += j.dir * j.viento * 90 * dt; if (d.y < d.fin) return true; if (j.chispas.length < 60) j.chispas.push({ tipo: 'agua', x: d.x, y: d.fin, vida: 1 }); return false; });
    j.chispas = j.chispas.filter(s => { s.vida -= dt * (s.tipo === 'agua' ? 5 : 1.6); if (s.vy !== undefined) { s.vy += 700 * dt; s.x += s.vx * dt; s.y += s.vy * dt; } return s.vida > 0; });
    j.vuelos = j.vuelos.filter(v => (v.t += dt / 0.38) < 1);
    j.textos = j.textos.filter(t => { t.vida -= dt * 0.8; t.y -= 34 * dt; return t.vida > 0; });
    S.lluvia(j.cielo === 'lluvia' ? 0.8 : 0);
  }

  // ---------- Dibujo ----------
  const escribir = (t, x, y, tam, color, peso, borde, alfa) => C.escribir(g, t, x, y, tam, { color, peso, borde, alfa });
  function dibujarSogas(ys) {
    g.lineCap = 'round';
    for (const x of [30, 510]) for (const [c, w] of [[A.TINTA, 20], ['#a8693a', 11]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, ys[0] - 50); g.lineTo(x, piso + 12); g.stroke(); }
    for (const y of ys) for (const [c, w] of [[A.TINTA, 8], ['#f3e3c3', 3.5]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(30, alturaSoga(y, 30)); g.quadraticCurveTo(270, alturaSoga(y, 270) * 2 - alturaSoga(y, 30), 510, alturaSoga(y, 510)); g.stroke(); }
  }
  function brillo(x, y, alfa) {
    const r = g.createRadialGradient(x, y, 5, x, y, 68);
    r.addColorStop(0, `rgba(255,233,90,${0.85 * alfa})`); r.addColorStop(1, 'rgba(255,233,90,0)');
    g.fillStyle = r; g.fillRect(x - 70, y - 70, 140, 140);
  }
  function barra(x, y, valor, color) {
    g.fillStyle = A.TINTA; g.beginPath(); g.roundRect(x - 32, y, 64, 13, 6.5); g.fill();
    g.fillStyle = color; g.beginPath(); g.roundRect(x - 29, y + 3, Math.max(7, 58 * limitar(valor, 0, 1)), 7, 3.5); g.fill();
  }
  function dibujarPrenda(p, l) {
    const { x, y } = lugarXY(l);
    const giro = p.floja > 0 ? Math.sin(p.fase * 9) * 0.4 - j.dir * 0.35 : Math.sin(p.fase * 2) * 0.03 - j.dir * j.viento * 0.16;
    const s = ESCALA * (0.6 + 0.4 * Math.min(1, p.t / 0.18));
    if (p.seco >= 1) brillo(x, y + 44, 0.75 + Math.sin(j.t * 5) * 0.25);
    poner(`${p.tipo}-${p.color}`, x, y, s, giro);
    if (p.seco < 0.5) for (const [i, dx] of [[0, -16], [1, 13]]) poner('gota', x + dx, y + 96 + ((p.fase * 0.7 + i * 0.5) % 1) * 14, 0.6);
    if (p.agua > 0) barra(x, y + 114, p.agua, '#ff5a5f');
    else barra(x, y + 114, p.seco, p.seco >= 1 ? '#ffe14d' : p.seco > 0.45 ? '#4fd18b' : '#4fc3ff');
    if (p.floja > 0) escribir('¡!', x + 42, y + 8, 30, '#ffe14d');
  }
  function dibujarVacio(l) {
    const { x, y } = lugarXY(l);
    poner('broche', x - 14, y); poner('broche', x + 14, y);
    if (j.cielo === 'lluvia') return;
    g.save();
    g.globalAlpha = 0.45 + Math.sin(j.t * 4 + l) * 0.15; g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.arc(x, y + 48, 21, 0, 7); g.moveTo(x - 9, y + 48); g.lineTo(x + 9, y + 48); g.moveTo(x, y + 39); g.lineTo(x, y + 57); g.stroke();
    g.restore();
  }
  function dibujarCanasto(i, colores, etiqueta) {
    colores.forEach((c, n) => poner('bulto-' + c, CANASTO_X[i] + (n - 1.5) * 27, piso - 62 - (n % 2) * 10, 1));
    poner('canasto', CANASTO_X[i], piso + 6);
    if (etiqueta) escribir(etiqueta, CANASTO_X[i], piso + 38, 17, '#fff', 600, 5);
  }
  function sombra(x) { g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(x, piso + 10, 46, 8, 0, 0, 7); g.fill(); }
  function dibujarAnimal(a) {
    const anda = a.estado === 'viene' || a.estado === 'huye', y = piso + 8 + a.alto - (anda ? Math.abs(Math.sin(a.fase * 12)) * 12 : 0);
    let giro = anda ? Math.sin(a.fase * 12) * 0.07 : 0;
    if (a.estado === 'sacude') giro = Math.sin(a.fase * 45) * 0.09;
    sombra(a.x);
    if (a.es === 'perro') {
      poner(`perro-${a.pelo}-${a.estado === 'sacude' ? 'sacude' : 'feliz'}`, a.x, y, 0.82, giro);
      if (a.estado !== 'huye') for (const [dx, i] of [[-30, 0], [26, 0.5]]) poner('gota', a.x + dx, piso - 30 + ((a.fase + i) % 1) * 26, 0.6);
    } else {
      const agacha = a.estado === 'acecha' ? 0.9 + Math.sin(a.fase * 22) * 0.02 : 1;
      poner(`gato-${a.pelo}-${a.asustado ? 'asustado' : a.presa ? 'feliz' : 'normal'}`, a.x, y, 0.82 * agacha, giro, 1, 0.82);
      if (a.presa) poner(`media-${a.presa.color}-suelta`, a.x - 18, y - 67, 0.5, -0.5);
      if (a.estado === 'acecha') escribir('¡!', a.x, y - 136, 30, '#ffe14d');
    }
  }
  function dibujarCielo() {
    const o = j.oscuro;
    ponerFondo('sol'); ponerFondo('garua', Math.min(1, o * 2)); ponerFondo('tormenta', o * 2 - 1);
    poner('sol', 290, 178 + o * 40, 0.85, CALMO ? 0 : j.t * 0.15, 1 - o * 1.6);
    poner('nube0', 432 + Math.sin(j.t * 0.4) * 14, 200, 0.68, 0, 1 - o * 2.5);
    // Las nubes entran desde los costados: su avance es el aviso.
    const e = limitar(o * 1.9, 0, 1), m = Math.sin(j.t * 2) * 3;
    [[105, -130, 200, 0.92], [440, W + 130, 192, 0.88], [285, 285, 218, 0.9]].forEach(([x, desde, y, s], i) => {
      const xx = desde + (x - desde) * e, a = i === 2 ? limitar((o - 0.3) * 4, 0, 1) : 1;
      if (e > 0.01) { poner('nube1', xx, y + m, s, 0, a); poner('nube2', xx, y + m, s, 0, a * limitar((o - 0.45) * 5, 0, 1)); }
    });
    if (j.rayo > 0.02) { g.fillStyle = `rgba(220,235,255,${j.rayo * 0.3})`; g.fillRect(0, 0, W, H); }
  }
  function ayudaTexto() {
    if (j.colgadas < 3) return 'tocá un lugar libre para colgar';
    if (j.cielo !== 'sol' && !j.chaparrones) return '¡descolgá todo antes de que se moje!';
    if (!j.secas) return 'cuando brilla está seca: ¡tocala!';
    return '';
  }
  function dibujarPartida() {
    dibujarCielo();
    dibujarSogas(sogas);
    j.soga.forEach((p, l) => { if (p) dibujarPrenda(p, l); else dibujarVacio(l); });
    dibujarCanasto(0, j.cola.map(p => p.color), 'para colgar');
    dibujarCanasto(1, j.secasColor, 'seca');
    j.animales.forEach(dibujarAnimal);
    if (j.soplo > 0) {
      g.save(); g.strokeStyle = '#fff'; g.globalAlpha = j.viento * 0.45; g.lineWidth = 4; g.lineCap = 'round';
      for (let i = 0; i < 6; i++) { const pos = ((j.t * 460 + i * 173) % (W + 300)) - 150, x = j.dir > 0 ? pos : W - pos, y = sogas[0] - 20 + i * 62; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 55, y - 14, x + 110, y); g.stroke(); }
      g.restore();
    }
    for (const d of j.gotas) poner('gota', d.x, d.y, d.s, -j.dir * j.viento * 0.12);
    g.strokeStyle = '#8fe3ff'; g.lineWidth = 3; g.lineCap = 'round';
    for (const s of j.chispas) {
      if (s.tipo === 'gota') { poner('gota', s.x, s.y, 0.8, Math.atan2(s.vy, s.vx) - Math.PI / 2, Math.min(1, s.vida * 2)); continue; }
      const r = (1 - s.vida) * 6;
      g.globalAlpha = s.vida; g.beginPath(); g.moveTo(s.x - 4 - r, s.y - r); g.lineTo(s.x - 9 - r, s.y - 7 - r); g.moveTo(s.x + 4 + r, s.y - r); g.lineTo(s.x + 9 + r, s.y - 7 - r); g.stroke(); g.globalAlpha = 1;
    }
    for (const v of j.vuelos) {
      const a = v.t, x = v.desde.x + (v.hasta.x - v.desde.x) * a, y = v.desde.y + (v.hasta.y - v.desde.y) * a - Math.sin(a * Math.PI) * 50;
      poner(`${v.p.tipo}-${v.p.color}-suelta`, x, y, ESCALA * (1 - a * 0.5), a * 0.8 * Math.sign(v.hasta.x - v.desde.x), 1 + (v.alfaFin - 1) * a);
    }
    for (const t of j.textos) escribir(t.t, t.x, t.y, t.tam, t.color, 700, 7, Math.min(1, t.vida * 2.5));
    const ayuda = ayudaTexto();
    if (ayuda) escribir(ayuda, W / 2, piso + 84, 21, '#fff', 600, 5);
  }
  function dibujarPortada(t, final) {
    ponerFondo('sol');
    if (final) {
      poner('sol', W / 2, H * 0.14, 1.05, t * 0.15);
      poner('nube0', 150, H * 0.14 + 34, 0.7); poner('nube0', 405, H * 0.14 + 24, 0.6);
    } else {
      const y = H * 0.2 - 50;
      poner('sol', 415, y, 0.95, t * 0.15);
      poner('nube0', 130, y + 12, 0.85); poner('nube2', 478, y + 62, 0.55);
      const soga = piso - 350;
      dibujarSogas([soga]);
      [['remera', 0], ['vestido', 0], ['toalla', 0], ['pantalon', 0]].forEach(([tipo, c], i) => {
        const x = LUGARES_X[i], yy = alturaSoga(soga, x) + 2;
        if (i === 0) brillo(x, yy + 44, 0.8);
        poner(`${tipo}-${R.COLORES[tipo][c]}`, x, yy, ESCALA, Math.sin(t * 1.8 + i) * 0.04);
      });
    }
    const salto = (i) => (final ? Math.max(0, Math.sin(t * 4 + i)) * 9 : 0), respira = (i) => 1 + Math.sin(t * 3 + i) * 0.01;
    const cx = final ? 270 : 122;
    ['#ffc94d', '#4fc3ff', '#ff4f6d', '#55c98b'].forEach((c, n) => poner('bulto-' + c, cx + (n - 1.5) * 27, piso - 68 - (n % 2) * 10));
    poner('canasto', cx, piso);
    const [xg, xp] = final ? [425, 112] : [262, 395];
    sombra(xg); poner(`gato-${final ? 'negro' : 'naranja'}-feliz`, xg, piso + 2 - salto(0), 0.86 * respira(0), 0, 1, 0.86);
    if (final) poner('media-#ff4f6d-suelta', xg - 19, piso - 68 - salto(0), 0.5, -0.5);
    sombra(xp); poner('perro-caramelo-feliz', xp, piso + 2 - salto(2), 0.86 * respira(2), 0, 1, 0.86);
  }
  function cuadro(ahora) {
    const dt = Math.min(0.034, (ahora - ultimo) / 1000 || 0);
    ultimo = ahora;
    if (estado === 'jugando') avanzar(dt);
    g.setTransform(k, 0, 0, k, 0, 0);
    if (estado === 'inicio' || estado === 'final') dibujarPortada(ahora / 1000, estado === 'final');
    else dibujarPartida();
    requestAnimationFrame(cuadro);
  }

  // ---------- Carteles ----------
  function cambiar(a) { estado = a; raiz.dataset.estado = a; if (a !== 'jugando') S.lluvia(0); }
  function marcador() {
    $('puntos').textContent = miles(j.puntos);
    $('nivel').textContent = CIELOS[j.cielo];
    $('vidas').setAttribute('aria-label', j.broches + ' broches');
    [...$('vidas').children].forEach((v, i) => v.classList.toggle('perdida', i >= j.broches));
  }
  function jugar() {
    S.iniciar();
    j = nueva();
    raiz.querySelector('.doble').hidden = j.multiplica === 1;
    marcador();
    cambiar('jugando');
  }
  function pausar() { if (estado === 'jugando') cambiar('pausa'); }
  function terminar() {
    const antes = C.leerRecord(RECORD), es = j.puntos > antes;
    if (es) C.guardarRecord(RECORD, j.puntos);
    $('final-puntos').textContent = miles(j.puntos);
    $('final-record').textContent = es ? '¡Récord nuevo!' : 'puntos · tu récord: ' + miles(antes);
    $('final-secos').textContent = j.secas;
    $('final-chaparrones').textContent = j.chaparrones;
    $('final-tiempo').textContent = C.minutos(j.t);
    cambiar('final');
    S.fin();
    actualizarLluvia();
  }
  async function actualizarLluvia() {
    doble = await C.lloviendo();
    raiz.querySelector('.llueve').hidden = !doble;
    $('lema').hidden = doble;
  }

  // Imagen 1080×1920 con el puntaje.
  async function compartir() {
    const b = $('compartir');
    b.disabled = true;
    try {
      const c = document.createElement('canvas');
      c.width = 1080; c.height = 1920;
      const f = c.getContext('2d'), fondo = await imagen(0, 0, W, 960, A.fondo('sol', 960, 830), 2);
      f.scale(2, 2);
      const pon = (i, x, y, s = 1) => f.drawImage(i.c, x + i.x * s, y + i.y * s, i.w * s, i.h * s);
      const di = (t, y, tam, color, x = W / 2, peso = 700) => C.escribir(f, t, x, y, tam, { color, peso, borde: 0 });
      pon(fondo, 0, 0); pon(img.sol, 270, 125); pon(img.nube0, 150, 165, 0.7); pon(img.nube0, 405, 150, 0.6);
      f.fillStyle = 'rgba(6,42,85,.94)'; f.strokeStyle = '#7fe0ff'; f.lineWidth = 3;
      f.beginPath(); f.roundRect(45, 235, 450, 385, 34); f.fill(); f.stroke();
      di('¡Salvá la ropa!', 295, 38, '#fff');
      di(miles(j.puntos), 405, 88, '#ffe14d');
      di('puntos', 440, 22, '#bfe6ff', W / 2, 500);
      [[130, j.secas, 'prendas secas'], [270, j.chaparrones, 'chaparrones'], [410, C.minutos(j.t), 'minutos']].forEach(([x, a, t]) => { di(a, 515, 36, '#fff', x); di(t, 545, 17, '#bfe6ff', x, 500); });
      di('¿Me ganás?', 595, 24, '#7fe0ff', W / 2, 600);
      ['#ffc94d', '#4fc3ff', '#ff4f6d', '#55c98b'].forEach((col, n) => pon(img['bulto-' + col], 270 + (n - 1.5) * 27, 742 - (n % 2) * 10));
      pon(img.canasto, 270, 810); pon(img['gato-negro-feliz'], 425, 812, 0.86); pon(img['perro-caramelo-feliz'], 112, 812, 0.86);
      di('chaparron.pages.dev', 915, 22, '#fff', W / 2, 600);
      await C.compartir(c, 'salva-la-ropa.jpg', '¡Salvá la ropa!');
    } catch (e) {
      if (e.name !== 'AbortError') { b.textContent = 'No se pudo'; setTimeout(() => { b.textContent = 'Compartir'; }, 2000); }
    } finally { b.disabled = false; }
  }

  // ---------- Controles ----------
  lienzo.addEventListener('pointerdown', (e) => {
    if (estado !== 'jugando' || j.fin) return;
    const r = lienzo.getBoundingClientRect();
    tocar((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (estado === 'pausa') cambiar('jugando'); else pausar(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
  $('jugar').addEventListener('click', jugar);
  $('otra').addEventListener('click', jugar);
  $('pausa').addEventListener('click', pausar);
  $('seguir').addEventListener('click', () => { S.iniciar(); cambiar('jugando'); });
  $('compartir').addEventListener('click', compartir);
  $('sonido').addEventListener('click', () => raiz.classList.toggle('silencio', S.alternar()));
  window.addEventListener('resize', medir);

  raiz.classList.toggle('silencio', S.silencio);
  $('vidas').innerHTML = A.svg(-8, -16, 16, 32, R.broche()).repeat(BROCHES);
  if (C.leerRecord(RECORD)) $('lema').textContent = 'Tu récord: ' + miles(C.leerRecord(RECORD)) + ' puntos';
  medir();
  actualizarLluvia();
  cargarImagenes().then(() => requestAnimationFrame(cuadro));
})();
