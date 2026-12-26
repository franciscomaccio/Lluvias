// Córdoba 2050: doce turnos de dos años. En cada uno puede pasar algo (desmonte, ofertas, fuego)
// y después se invierte. Los números son del juego, no un pronóstico.
(() => {
  'use strict';
  const D = window.CordobaArte, A = window.MichisArte, S = window.MichisSonido, C = window.JuegoComun;
  const { limitar } = C;
  const $ = (id) => document.getElementById(id);
  const raiz = $('juego'), mesa = $('mesa');
  const W = 540, DESDE = 2026, HASTA = 2050, PASO = 2, RECORD = 'cordobaRecord';
  let H = 960, e = null, escenaActual = 'tranqui';

  // ---------- Inversiones ----------
  // hacer(e, x): x vale 2 cuando la campaña del turno anterior duplica el efecto.
  const CARTAS = {
    nativos: { nombre: 'Plantar nativos', ayuda: 'monte en 4 años', costo: 3, max: 9, hacer: (s, x) => { s.plantados.push({ faltan: s.compost ? 1 : 2, monte: 13 * x }); } },
    paneles: { nombre: 'Paneles solares', ayuda: 'menos humo para siempre', costo: 4, max: 2, hacer: (s, x) => { s.paneles++; s.humo -= 1.5 * x; } },
    molinos: { nombre: 'Parque eólico', ayuda: 'mucho menos humo', costo: 5, max: 2, hacer: (s, x) => { s.molinos++; s.humo -= 2 * x; } },
    colectivos: { nombre: 'Más colectivos', ayuda: 'menos autos y humo', costo: 2, max: 2, hacer: (s, x) => { s.colectivos++; s.humo -= 0.8 * x; } },
    bicis: { nombre: 'Ciclovías', ayuda: 'algo menos de humo', costo: 1, max: 2, hacer: (s, x) => { s.humo -= 0.45 * x; } },
    separar: { nombre: 'Separar residuos', ayuda: 'achica el basural', costo: 3, max: 2, hacer: (s, x) => { s.tachos++; s.basuraPorTurno -= 4 * x; } },
    compost: { nombre: 'Compost en barrios', ayuda: 'menos basura, más monte', costo: 2, max: 1, hacer: (s, x) => { s.compost++; s.basuraPorTurno -= 2.5 * x; } },
    campania: { nombre: 'Campaña en escuelas', ayuda: 'el próximo turno rinde doble', costo: 2, max: 3, hacer: (s) => { s.campania = 2; } },
    brigada: { nombre: 'Brigadas de incendios', ayuda: 'se quema la mitad', costo: 2, max: 1, hacer: (s) => { s.brigada = true; } },
    agua: { nombre: 'Cuidar el agua', ayuda: 'suben los diques', costo: 2, max: 3, hacer: (s, x) => { s.agua += 11 * x; s.aguaPorTurno += 1.5 * x; } },
  };

  // ---------- Lo que pasa ----------
  // Cada opción: [color, texto, explicación, monedas (+ gana, - cuesta), efecto, resultado]
  const SUCESOS = {
    desmonte: {
      titulo: '¡Quieren desmontar!', texto: 'Un loteo pide voltear monte nativo.', opciones: [
        ['verde', 'Proteger el monte', 'cuida el agua y frena el fuego', -2, (s) => { s.monte += 5; s.humo -= 0.2; s.frenados++; }, 'La topadora se fue. El monte sigue en pie.'],
        ['', 'Permitir la mitad', 'ganás plata, perdés sombra', 2, (s) => { s.monte -= 13; s.humo += 0.3; }, 'Quedó la mitad del monte.'],
        ['roja', 'Dejar desmontar', 'más calor y crecidas', 5, (s) => { s.monte -= 27; s.humo += 0.9; }, 'Donde había monte, ahora hay lotes y tierra pelada.'],
      ],
    },
    ofertas: {
      titulo: '¡Semana de ofertas!', texto: 'La ciudad quiere comprar de todo.', opciones: [
        ['verde', 'Reparar y reusar', 'menos basura y menos humo', -1, (s) => { s.basura -= 9; s.humo -= 0.3; }, 'Se llenaron los talleres de arreglos, no el basural.'],
        ['', 'Comprar lo necesario', 'la basura crece poco', 1, (s) => { s.basura += 8; s.humo += 0.15; }, 'Se compró lo justo.'],
        ['roja', 'Comprar por comprar', 'se llena el basural y sube el calor', 4, (s) => { s.basura += 25; s.humo += 1; }, 'Muchas cajas, poco uso. El basural creció.'],
      ],
    },
    sobras: {
      titulo: '¡Se tira comida!', texto: 'Los súper descartan lo que nadie compró.', opciones: [
        ['verde', 'Llevarla a comedores', 'nada se desperdicia', -1, (s) => { s.basura -= 8; }, 'La comida llegó a los comedores.'],
        ['', 'Vender más barato', 'se salva una parte', 1, (s) => { s.basura += 6; }, 'Algo se vendió y algo se tiró.'],
        ['roja', 'Tirarla', 'rápido, pero al basural', 3, (s) => { s.basura += 21; s.humo += 0.6; }, 'Toneladas de comida fueron al basural.'],
      ],
    },
    fuego: {
      titulo: '¡Fuego en las sierras!', texto: 'Mucho calor, viento y pasto seco.', opciones: [
        ['verde', 'Mandar aviones y brigadas', 'se quema poco', -3, (s) => { quemar(s, 4); }, 'Lo apagaron a tiempo.'],
        ['', 'Mandar solo brigadas', 'se quema una parte', -1, (s) => { quemar(s, 11); }, 'Costó, pero lo contuvieron.'],
        ['roja', 'Esperar que llueva', 'no gastás, pero se quema mucho', 0, (s) => { quemar(s, 22); }, 'La lluvia tardó demasiado.'],
      ],
    },
  };
  function quemar(s, n) { s.incendios++; s.monte -= n * (s.brigada ? 0.5 : 1) * (0.7 + s.temp * 0.2); s.humo += 0.15; }

  // ---------- Partida ----------
  function nueva() {
    const mezcla = Math.random() < 0.5 ? ['ofertas', 'sobras'] : ['sobras', 'ofertas'];
    return {
      anio: DESDE, plata: 6, monte: 55, agua: 60, basura: 45, temp: 1.2, humo: 7, basuraPorTurno: 6, aguaPorTurno: 0,
      plantados: [], paneles: 0, molinos: 0, colectivos: 0, tachos: 0, compost: 0, campania: 0, brigada: false,
      compradas: {}, ultimas: [], incendios: 0, frenados: 0,
      // Qué pasa en cada turno; "crecida" se resuelve sola según cuánto monte quede.
      agenda: [null, 'desmonte', mezcla[0], 'fuego', 'ofertas', 'crecida', 'desmonte', mezcla[1], 'fuego', 'desmonte', 'ofertas', 'crecida'],
      turno: 0,
    };
  }
  const calor = (s) => limitar((s.temp - 1.2) / 1.9, 0, 1);
  // Nota de 0 a 100 con la que se decide el final.
  const nota = (s) => Math.round(s.monte * 0.3 + s.agua * 0.2 + (100 - s.basura) * 0.2 + (1 - calor(s)) * 30);
  const grados = (s) => '+' + s.temp.toFixed(1).replace('.', ',') + '°';
  function acomodar(s) {
    for (const m of ['monte', 'agua', 'basura']) s[m] = limitar(s[m], 0, 100);
    s.humo = Math.max(0, s.humo); s.plata = Math.max(0, s.plata);
  }

  // Pasan dos años: crece lo plantado y el clima responde. Devuelve las novedades.
  function pasarTiempo(s) {
    const noticias = [];
    let crecio = 0;
    s.plantados = s.plantados.filter(p => { if (--p.faltan > 0) return true; crecio += p.monte; return false; });
    if (crecio) { s.monte += crecio; noticias.push('🌳 Creció el monte que plantaste.'); }
    const tempAntes = s.temp;
    s.temp += s.humo * 0.018 + (50 - s.monte) * 0.0011 + (s.basura - 40) * 0.0008;
    s.temp = Math.max(1.1, s.temp);
    s.agua += (s.monte - 50) * 0.13 + s.aguaPorTurno - Math.max(0, s.temp - 1.3) * 5;
    s.basura += s.basuraPorTurno;
    s.monte -= Math.max(0, s.temp - 1.6) * 2.5;
    if (s.temp - tempAntes > 0.13) noticias.push('🌡️ El calor subió rápido: hay mucho humo.');
    if (s.basura > 75) noticias.push('🗑️ El basural está desbordado.');
    if (s.agua < 30) noticias.push('💧 Los diques están muy bajos.');
    s.anio += PASO; s.turno++; s.plata += 3;
    if (s.campania) s.campania--;
    acomodar(s);
    return noticias;
  }
  function comprar(s, id) {
    const c = CARTAS[id];
    s.plata -= c.costo;
    s.compradas[id] = (s.compradas[id] || 0) + 1;
    c.hacer(s, s.campania === 1 ? 2 : 1);
    acomodar(s);
  }
  function repartir(s) {
    const quedan = Object.keys(CARTAS).filter(id => (s.compradas[id] || 0) < CARTAS[id].max);
    const nuevas = quedan.filter(id => !s.ultimas.includes(id)), mazo = nuevas.length >= 3 ? nuevas : quedan;
    const mano = [];
    while (mano.length < 3 && mazo.length) mano.push(mazo.splice(Math.floor(Math.random() * mazo.length), 1)[0]);
    s.ultimas = mano;
    return mano;
  }
  function crecida(s) {
    if (s.monte >= 50) { s.agua += 14; return ['Llovió muchísimo', 'El monte frenó el agua y la guardó: subieron los diques.', true]; }
    s.agua += 4; s.basura += 7; s.plata -= 2; acomodar(s);
    return ['¡Crecida!', 'Sin monte que la frene, el agua bajó con todo. Los arreglos costaron 2 monedas.', false];
  }

  // ---------- Pantalla ----------
  const paraDibujar = (s) => ({
    monte: s.monte, agua: s.agua, basura: s.basura, calor: calor(s), humo: s.humo / 9, brotes: s.plantados.length,
    paneles: s.paneles, molinos: s.molinos, colectivos: s.colectivos, tachos: s.tachos, compost: s.compost,
  });
  const PORTADA = { monte: 92, agua: 95, basura: 0, calor: 0, humo: 0, brotes: 0, paneles: 2, molinos: 1, colectivos: 1, tachos: 0, compost: 0 };
  function pintar(extra = escenaActual) {
    escenaActual = extra;
    const jugando = raiz.dataset.estado === 'jugando', b = jugando ? H - 460 : H - 235;
    const s = raiz.dataset.estado === 'inicio' ? PORTADA : paraDibujar(e);
    $('paisaje').innerHTML = A.svg(0, 0, W, H, D.escena(s, b, H, D.EXTRAS[extra](b), jugando ? Math.max(190, b - 315) : 125));
  }
  const MEDIDORES = { monte: ['Monte', 1], agua: ['Agua', 1], basura: ['Basura', -1] };
  let mostrado = null;
  function marcador() {
    $('anio').textContent = e.anio;
    $('plata').textContent = e.plata;
    for (const [id, [nombre, signo]] of Object.entries(MEDIDORES)) {
      const v = Math.round(e[id]), caja = $('m-' + id), barra = caja.querySelector('.riel b'), bueno = signo > 0 ? v : 100 - v;
      barra.style.width = v + '%';
      barra.style.background = bueno < 30 ? '#ff5a5f' : id === 'monte' ? '#7fd64a' : id === 'agua' ? '#4fc3ff' : '#ffc21a';
      caja.setAttribute('aria-label', `${nombre}: ${v} de 100`);
      const dif = mostrado ? v - mostrado[id] : 0;
      caja.querySelector('.cambio')?.remove();
      if (dif) {
        const c = document.createElement('span');
        c.className = 'cambio ' + (dif * signo > 0 ? 'bien' : 'mal');
        c.textContent = (dif > 0 ? '+' : '−') + Math.abs(dif);
        caja.append(c);
      }
    }
    mostrado = { monte: Math.round(e.monte), agua: Math.round(e.agua), basura: Math.round(e.basura) };
    const q = calor(e), t = $('termo').querySelector('b');
    t.style.height = 14 + q * 76 + '%';
    t.style.background = q > 0.6 ? '#ff4f4f' : q > 0.3 ? '#ff9d3c' : '#4fd18b';
    $('grados').textContent = grados(e);
    $('termo').setAttribute('aria-label', 'Temperatura: ' + grados(e));
  }
  function poner(html) {
    mesa.innerHTML = html;
    mesa.style.animation = 'none'; void mesa.offsetWidth; mesa.style.animation = ''; // repite la entrada
  }
  const precio = (n, signo = '') => `<span class="precio"><i>${D.plata()}</i>${signo}${n}</span>`;

  function empezarTurno() {
    const que = e.agenda[e.turno];
    if (!que) { invertir(); return; }
    if (que === 'crecida') {
      const [titulo, texto, bien] = crecida(e);
      pintar('crecida'); marcador(); S.trueno();
      aviso(titulo, [texto], invertir, !bien);
      return;
    }
    const s = SUCESOS[que];
    pintar(que); marcador();
    if (que === 'fuego') S.trueno(); else S.broche();
    poner(`<h2 class="alerta">${s.titulo}</h2><p>${s.texto}</p><div class="opciones">` + s.opciones.map(([color, t, ex, plata], i) =>
      `<button type="button" class="opcion ${color}" data-i="${i}" ${-plata > e.plata ? 'disabled' : ''}><span>${t}<small>${ex}</small></span>${plata ? precio(Math.abs(plata), plata > 0 ? '+' : '−') : ''}</button>`).join('') + '</div>');
    mesa.querySelectorAll('.opcion').forEach(b => b.addEventListener('click', () => {
      const [color, , , plata, efecto, resultado] = s.opciones[b.dataset.i];
      e.plata += plata; efecto(e); acomodar(e);
      if (color === 'verde') S.contento(); else if (color === 'roja') S.miau(); else S.broche();
      pintar(color === 'roja' ? 'triste' : 'tranqui'); marcador();
      aviso(color === 'roja' ? 'Lo rápido sale caro' : color === 'verde' ? '¡Bien ahí!' : 'A medias', [resultado], invertir, color === 'roja');
    }));
  }
  function aviso(titulo, lineas, seguir, alerta) {
    poner(`<h2 class="${alerta ? 'alerta' : ''}">${titulo}</h2><ul class="novedades">${lineas.map(l => `<li>${l}</li>`).join('')}</ul><button type="button" class="boton">Seguir</button>`);
    mesa.querySelector('.boton').addEventListener('click', seguir);
  }
  function invertir() {
    const mano = repartir(e), elegidas = new Set(), sig = e.anio + PASO;
    pintar(nota(e) < 42 ? 'triste' : 'tranqui'); marcador();
    poner(`<h2>${e.campania === 1 ? '¡Este turno todo rinde el doble!' : '¿En qué invertís?'}</h2><div class="cartas">` + mano.map(id => {
      const c = CARTAS[id];
      return `<button type="button" class="carta" data-id="${id}" aria-pressed="false"><span class="dibujo">${D.icono(id)}</span><span class="nombre">${c.nombre}</span><small>${c.ayuda}</small>${precio(c.costo)}</button>`;
    }).join('') + `</div><button type="button" class="boton">${sig >= HASTA ? 'Llegar a 2050' : 'Pasar a ' + sig}</button>`);
    const cartas = [...mesa.querySelectorAll('.carta')];
    const revisar = () => cartas.forEach(b => { b.disabled = elegidas.has(b.dataset.id) || CARTAS[b.dataset.id].costo > e.plata; });
    revisar();
    cartas.forEach(b => b.addEventListener('click', () => {
      elegidas.add(b.dataset.id);
      b.classList.add('elegida'); b.setAttribute('aria-pressed', 'true');
      comprar(e, b.dataset.id);
      S.broche(); pintar(); marcador(); revisar();
    }));
    mesa.querySelector('.boton').addEventListener('click', () => {
      const noticias = pasarTiempo(e);
      if (e.anio >= HASTA) { terminar(); return; }
      if (!noticias.length) { empezarTurno(); return; }
      pintar(nota(e) < 42 ? 'triste' : 'tranqui'); marcador();
      aviso('Llegó ' + e.anio, noticias.slice(0, 3), empezarTurno);
    });
  }

  // ---------- Inicio y final ----------
  function cambiar(a) { raiz.dataset.estado = a; }
  function jugar() {
    S.iniciar();
    e = nueva(); mostrado = null;
    cambiar('jugando');
    pintar('tranqui'); marcador();
    empezarTurno();
  }
  function cierre(s) {
    const n = nota(s);
    if (n >= 68) return ['bien', '¡Lo lograste!', 'Más monte, más agua y menos basura.'];
    const peor = [['Sin monte, el agua no se queda.', s.monte], ['Los diques no dieron abasto.', s.agua], ['Tanta basura también calienta.', 100 - s.basura], ['Faltó cortar el humo a tiempo.', (1 - calor(s)) * 100]].sort((a, b) => a[1] - b[1])[0][0];
    return n >= 45 ? ['medio', 'Zafamos, pero justo', peor] : ['mal', 'Se nos fue de las manos', peor];
  }
  const datos = (s) => [[Math.round(s.monte) + '%', 'monte'], [Math.round(s.agua) + '%', 'diques'], [Math.round(s.basura) + '%', 'basural']];
  function terminar() {
    const [clase, titulo, moraleja] = cierre(e), n = nota(e), antes = C.leerRecord(RECORD);
    if (n > antes) C.guardarRecord(RECORD, n);
    $('cuadro').className = 'cuadro ' + clase;
    $('final-titulo').textContent = titulo;
    $('final-grados').textContent = grados(e);
    $('final-datos').innerHTML = datos(e).map(([v, t]) => `<div><dd>${v}</dd><dt>${t}</dt></div>`).join('');
    $('final-moraleja').textContent = moraleja;
    $('final-record').textContent = `Tu Córdoba: ${n} de 100` + (n > antes ? ' · ¡récord!' : ` · récord: ${antes}`);
    cambiar('final');
    pintar(clase === 'mal' ? 'triste' : 'tranqui');
    if (clase === 'mal') S.fin(); else S.ayuda();
  }

  // Imagen 1080×1920 con el paisaje que quedó.
  async function compartir() {
    const b = $('compartir');
    b.disabled = true;
    try {
      const [clase, titulo, moraleja] = cierre(e), c = document.createElement('canvas'), f = c.getContext('2d');
      const color = { bien: '#7fe0a0', medio: '#ffc21a', mal: '#ff8a7a' }[clase];
      const fondo = await C.imagen(0, 0, W, 960, D.escena(paraDibujar(e), 725, 960, D.EXTRAS[clase === 'mal' ? 'triste' : 'tranqui'](725), 320), 2);
      c.width = 1080; c.height = 1920;
      f.drawImage(fondo.c, 0, 0);
      f.scale(2, 2);
      const di = (t, x, y, tam, col = '#fff', peso = 700) => C.escribir(f, t, x, y, tam, { color: col, peso, borde: 0 });
      C.escribir(f, 'Córdoba 2050', W / 2, 110, 54, { borde: 11 });
      f.fillStyle = 'rgba(6,42,85,.94)'; f.strokeStyle = color; f.lineWidth = 3;
      f.beginPath(); f.roundRect(45, 150, 450, 330, 34); f.fill(); f.stroke();
      di(titulo, W / 2, 202, 31);
      di(grados(e), W / 2, 292, 80, color);
      di('así llegó mi Córdoba a 2050', W / 2, 324, 18, '#bfe6ff', 500);
      datos(e).forEach(([v, t], i) => { di(v, 130 + i * 140, 382, 33); di(t, 130 + i * 140, 407, 16, '#bfe6ff', 500); });
      di(moraleja, W / 2, 452, 19, '#ffe14d', 600);
      C.escribir(f, 'chaparron.pages.dev', W / 2, 920, 22, { peso: 600, borde: 5 });
      await C.compartir(c, 'cordoba-2050.jpg', 'Córdoba 2050');
    } catch (err) {
      if (err.name !== 'AbortError') { b.textContent = 'No se pudo'; setTimeout(() => { b.textContent = 'Compartir'; }, 2000); }
    } finally { b.disabled = false; }
  }

  function medir() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const ancho = Math.min(vw, vh * (vw > vh ? 0.5625 : 0.675));
    raiz.style.width = ancho + 'px';
    raiz.style.setProperty('--u', ancho / W + 'px');
    H = Math.round(vh * W / ancho);
    pintar();
  }

  $('moneda').innerHTML = D.plata();
  $('medidores').innerHTML = Object.keys(MEDIDORES).map(id => `<span class="medidor" id="m-${id}" role="img">${D.medidor(id)}<span class="riel"><b></b></span></span>`).join('');
  $('jugar').addEventListener('click', jugar);
  $('otra').addEventListener('click', jugar);
  $('compartir').addEventListener('click', compartir);
  $('sonido').addEventListener('click', () => raiz.classList.toggle('silencio', S.alternar()));
  raiz.classList.toggle('silencio', S.silencio);
  if (C.leerRecord(RECORD)) $('lema').textContent = `Tu mejor Córdoba: ${C.leerRecord(RECORD)} de 100`;
  window.addEventListener('resize', medir);
  medir();
})();
