// Dibujos de "Michis al reparo": cada función devuelve un pedazo de SVG.
// juego.js los convierte en imágenes una sola vez, al abrir, y después solo las mueve.
window.MichisArte = (() => {
  'use strict';
  const TINTA = '#04122b'; // contorno grueso, como el del ícono de Chaparrón
  const GATOS = { // [pelo, sombra, panza]
    naranja: ['#ff9d3c', '#e07414', '#ffe3bf'],
    gris: ['#93a4bd', '#64758f', '#e4ebf5'],
    negro: ['#3b4260', '#232842', '#6f789c'],
    blanco: ['#f6f3ee', '#d9cfc3', '#ffffff'],
    siames: ['#ecd6b4', '#6b4a3a', '#fff3df'],
  };
  const DEFS = `<defs>
    <linearGradient id="gota" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#a5f3ff"/><stop offset="1" stop-color="#0a8dff"/></linearGradient>
    <radialGradient id="sol"><stop stop-color="#ffe600"/><stop offset="1" stop-color="#ff9a00"/></radialGradient>
  </defs>`;

  const svg = (x, y, w, h, dentro) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">${DEFS}${dentro}</svg>`;

  const gota = (x = 0, y = 0, s = 1) =>
    `<path transform="translate(${x} ${y}) scale(${s})" d="M0-13C5-4 8 0 8 5A8 8 0 0 1-8 5C-8 0-5-4 0-13Z" fill="url(#gota)" stroke="${TINTA}" stroke-width="2"/>`;
  const granizo = () => `<circle r="8" fill="#eaf7ff" stroke="${TINTA}" stroke-width="2.5"/>`;
  const corazon = () =>
    `<path d="M0 10C-22-6-12-20 0-9C12-20 22-6 0 10Z" fill="#ff4f6d" stroke="${TINTA}" stroke-width="3"/>`;

  // ---------- Gatos ----------
  function cara(animo, pelo) {
    const tinta = pelo === 'negro' ? '#fff' : TINTA;
    const iris = pelo === 'negro' ? '#ffe14d' : '#fff';
    let ojos, boca;
    if (animo === 'feliz') {
      ojos = `<path d="M-27-104q8-11 16 0M11-104q8-11 16 0" fill="none" stroke="${tinta}" stroke-width="4.5" stroke-linecap="round"/>
        <ellipse cx="-33" cy="-90" rx="7" ry="4.5" fill="#ff7f9d" opacity=".75"/><ellipse cx="33" cy="-90" rx="7" ry="4.5" fill="#ff7f9d" opacity=".75"/>`;
    } else if (animo === 'enojado') {
      ojos = `<path d="M-29-113l17 7M29-113l-17 7" stroke="${tinta}" stroke-width="5" stroke-linecap="round"/>
        <circle cx="-18" cy="-100" r="6" fill="${tinta}"/><circle cx="18" cy="-100" r="6" fill="${tinta}"/>`;
    } else {
      const susto = animo === 'asustado', dy = susto ? -3 : 0;
      ojos = [-19, 19].map(x => `<ellipse cx="${x}" cy="-105" rx="10" ry="12" fill="${iris}" stroke="${TINTA}" stroke-width="3"/>
        <ellipse cx="${x}" cy="${-105 + dy}" rx="${susto ? 4 : 6}" ry="${susto ? 5 : 8.5}" fill="${TINTA}"/>
        <circle cx="${x + 2}" cy="${-109 + dy}" r="2.3" fill="#fff"/>`).join('');
    }
    if (animo === 'asustado') boca = `<ellipse cy="-78" rx="6" ry="7" fill="#8c2340" stroke="${TINTA}" stroke-width="3"/>`;
    else if (animo === 'enojado') boca = `<path d="M-9-78q9-9 18 0" fill="none" stroke="${tinta}" stroke-width="4" stroke-linecap="round"/>`;
    else boca = `<path d="M-9-84q4.5 7 9 0q4.5 7 9 0" fill="none" stroke="${tinta}" stroke-width="3.5" stroke-linecap="round"/>`;
    return ojos + boca + `<path d="M-5-91h10l-5 6z" fill="#ff7f9d" stroke="${TINTA}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M-30-88l-24-4M-30-82l-23 4M30-88l24-4M30-82l23 4" stroke="${tinta}" stroke-width="2.2" stroke-linecap="round" opacity=".7"/>`;
  }

  function cabeza(pelo, animo) {
    const [a, b, panza] = GATOS[pelo], siames = pelo === 'siames', oreja = siames ? b : a;
    let r = `<g stroke="${TINTA}" stroke-width="5" stroke-linejoin="round">
        <path d="M-44-112L-42-152L-12-134Z" fill="${oreja}"/><path d="M44-112L42-152L12-134Z" fill="${oreja}"/>
        <ellipse cy="-101" rx="48" ry="38" fill="${a}"/></g>
      <path d="M-36-124l1-15 11 8zM36-124l-1-15-11 8z" fill="#ff9fb5"/>`;
    r += siames ? `<ellipse cy="-90" rx="27" ry="21" fill="${b}" opacity=".45"/>`
      : `<ellipse cy="-83" rx="19" ry="12" fill="${panza}" opacity="${pelo === 'negro' ? 0.35 : 1}"/>`;
    if (pelo === 'naranja' || pelo === 'gris') r += `<path d="M-11-137v13M0-138v17M11-137v13" stroke="${b}" stroke-width="5" stroke-linecap="round"/>`;
    if (pelo === 'blanco') r += '<path d="M8-138Q40-136 45-108Q28-106 18-120Z" fill="#ff9d3c"/>';
    return r + cara(animo, pelo);
  }

  // Parado en (0,0), mide unos 150 de alto.
  function gato(pelo, animo, mojado) {
    const [a, b, panza] = GATOS[pelo], siames = pelo === 'siames', pata = siames ? b : panza;
    const cola = animo === 'asustado' || animo === 'enojado' ? 'M34-18C70-20 60-60 74-92' : 'M34-14C78-8 80-48 60-62';
    let r = `<path d="${cola}" fill="none" stroke="${TINTA}" stroke-width="22" stroke-linecap="round"/>
      <path d="${cola}" fill="none" stroke="${siames ? b : a}" stroke-width="12.5" stroke-linecap="round"/>
      <path d="M-30-75C-46-40-46-14-40-3Q0 5 40-3C46-14 46-40 30-75Z" fill="${a}" stroke="${TINTA}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M-16-66Q0-50 16-66Q24-34 14-14H-14Q-24-34-16-66Z" fill="${panza}" opacity="${pelo === 'negro' ? 0.35 : 1}"/>`;
    if (pelo === 'naranja' || pelo === 'gris') r += `<path d="M-39-40l13 3M-41-26l13 2M39-40l-13 3M41-26l-13 2" stroke="${b}" stroke-width="5" stroke-linecap="round"/>`;
    r += [-15, 15].map(x => `<ellipse cx="${x}" cy="-4" rx="14" ry="9" fill="${pata}" stroke="${TINTA}" stroke-width="4"/>`).join('') + cabeza(pelo, animo);
    if (mojado) r += `<path d="M-30-134q-4 14 2 20M26-134q6 12 0 18M-34-60q-5 12 0 18M32-52q5 10 1 16" stroke="#5fd0ff" stroke-width="5" stroke-linecap="round" fill="none"/>` + gota(-52, -66, 0.7) + gota(52, -112, 0.6);
    return r;
  }

  // ---------- Nubes: tono 0 clara, 1 gris, 2 de lluvia ----------
  function nube(tono, id = 'n') {
    const [c1, c2] = [['#ffffff', '#c6def5'], ['#b9c9de', '#7d93b3'], ['#6f80a3', '#3c4a6b']][tono];
    const cara = [
      `<path d="M-26-4q7 7 14 0M10-4q7 7 14 0M-6 9q5 4 10 0" stroke="${TINTA}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
      `<circle cx="-19" cy="-4" r="5" fill="${TINTA}"/><circle cx="17" cy="-4" r="5" fill="${TINTA}"/><ellipse cx="-1" cy="9" rx="5" ry="4" fill="${TINTA}"/>`,
      '<path d="M-32-16l17 7M30-16l-17 7" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="-19" cy="-2" r="5" fill="#fff"/><circle cx="17" cy="-2" r="5" fill="#fff"/><path d="M-10 13q9-8 18 0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>',
    ][tono];
    return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
      <path d="M-78 26C-112 26-112-18-76-20C-74-58-26-70-6-42C14-66 62-52 60-18C98-22 104 26 70 26Z" fill="url(#${id})" stroke="${TINTA}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M-66-14C-62-42-34-48-18-36" stroke="#fff" stroke-width="5" opacity=".5" fill="none" stroke-linecap="round"/>${cara}`;
  }

  // ---------- Paraguas: el borde de abajo de la tela está en y = 0 ----------
  const palo = (largo) => [[TINTA, 13], ['#ffc21a', 6]].map(([c, w]) =>
    `<path d="M0-10V${largo}q0 15 14 15t14-15" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`).join('');
  function tela(ancho) {
    const r = ancho / 2, h = ancho * 0.44, q = ancho / 4;
    let borde = `M${-r} 0C${-r} ${-h * 1.3} ${r} ${-h * 1.3} ${r} 0`;
    for (let i = 0; i < 4; i++) borde += `q${-q / 2} ${-q * 0.36} ${-q} 0`;
    return `<path d="M0 ${-h * 0.95}v-16" stroke="${TINTA}" stroke-width="9" stroke-linecap="round"/>
      <path d="${borde}Z" fill="#ff4f6d" stroke="${TINTA}" stroke-width="5.5" stroke-linejoin="round"/>
      <path d="M0 ${-h * 0.96}C${-q * 0.9} ${-h * 0.8} ${-q} ${-h * 0.3} ${-q} 0q${q / 2} ${-q * 0.36} ${q} 0q${q / 2} ${-q * 0.36} ${q} 0C${q} ${-h * 0.3} ${q * 0.9} ${-h * 0.8} 0 ${-h * 0.96}Z" fill="#ffd0d8" stroke="${TINTA}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M0 ${-h * 0.96}V0" stroke="${TINTA}" stroke-width="3" opacity=".6"/>
      <path d="M${-r * 0.78} ${-h * 0.42}Q${-r * 0.62} ${-h * 0.72} ${-r * 0.42} ${-h * 0.82}" stroke="#fff" stroke-width="6" opacity=".6" fill="none" stroke-linecap="round"/>`;
  }

  // ---------- Ayudas que caen ----------
  const ayuda = (tipo) => `<circle r="33" fill="#0d5fae" stroke="#fff" stroke-width="4"/>` + (tipo === 'sol'
    ? '<circle r="13" fill="url(#sol)"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path transform="rotate(${a})" d="M0-18v-7" stroke="#ffc21a" stroke-width="5" stroke-linecap="round"/>`).join('')
    : `<g transform="translate(0 4) scale(.24)">${palo(70)}${tela(190)}</g>`);

  // ---------- Fondo ----------
  const CIELOS = {
    garua: ['#12294a', '#4a6f99'], chaparron: ['#0c2140', '#36597f'], tormenta: ['#0a1026', '#33406b'],
    granizo: ['#141030', '#4b4a78'], sol: ['#1877c9', '#9fdcff'],
  };
  function fondo(cielo, H, piso) {
    const [c1, c2] = CIELOS[cielo], oscuro = cielo === 'tormenta' || cielo === 'granizo', p = piso - 30;
    return `<linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
      <linearGradient id="pasto" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${oscuro ? '#2f7a3c' : '#57b534'}"/><stop offset="1" stop-color="${oscuro ? '#0d3a22' : '#17682a'}"/></linearGradient>
      <rect width="540" height="${H}" fill="url(#cielo)"/>
      <path d="M0 ${p - 90}Q80 ${p - 180} 170 ${p - 120}T340 ${p - 150}T540 ${p - 130}V${H}H0Z" fill="#0a2c56" opacity=".55"/>
      <path d="M0 ${p - 50}Q120 ${p - 120} 260 ${p - 70}T540 ${p - 90}V${H}H0Z" fill="#0c3d5e" opacity=".7"/>
      <path d="M-5 ${p}Q270 ${p - 45} 545 ${p}V${H + 5}H-5Z" fill="url(#pasto)" stroke="${TINTA}" stroke-width="4"/>`
      + [30, 75, 505, 395, 470].map((x, i) => { const y = piso + 95 + i % 3 * 12; return `<path d="M${x} ${y}l-6-13M${x} ${y}v-17M${x} ${y}l6-13" stroke="#0f5a26" stroke-width="4" stroke-linecap="round" opacity=".7"/>`; }).join('');
  }

  return { TINTA, PELOS: Object.keys(GATOS), svg, gota, granizo, corazon, cabeza, gato, nube, palo, tela, ayuda, fondo };
})();
