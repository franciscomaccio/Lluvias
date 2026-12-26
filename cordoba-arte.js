// Dibujos de "Córdoba 2050". El paisaje entero sale de escena(): cambia con el estado de la partida.
window.CordobaArte = (() => {
  'use strict';
  const A = window.MichisArte, R = window.RopaArte, O = A.TINTA;
  const at = (x, y, s, dentro, giro = 0) => `<g transform="translate(${x} ${y}) rotate(${giro}) scale(${s})">${dentro}</g>`;
  const st = (w = 5) => `stroke="${O}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const T = (x, y, tam, t, color = O, peso = 700) => `<text x="${x}" y="${y}" font-size="${tam}" font-weight="${peso}" fill="${color}" text-anchor="middle" font-family="Poppins, system-ui, sans-serif">${t}</text>`;
  const VERDES = ['#3f9b3a', '#57b534', '#2f8547'];

  // ---------- Piezas: apoyadas en (0,0) ----------
  const arbol=(c='#3f9b3a')=>`<ellipse cy="2" rx="34" ry="6" opacity=".25"/><path d="M-6 0Q-3-24-16-42M6 0Q3-24 17-44M0-24V-52" fill="none" stroke="${O}" stroke-width="15" stroke-linecap="round"/><path d="M-3 0Q0-24-16-42M3 0Q1-24 17-44M0-4V-52" fill="none" stroke="#8a5a34" stroke-width="7" stroke-linecap="round"/><path d="M-44-44C-60-70-34-92-18-84C-10-106 22-104 26-84C50-88 60-60 42-44C24-34-24-34-44-44Z" fill="${c}" ${st()}/><path d="M-34-62Q-30-76-16-76" fill="none" stroke="#fff" stroke-width="5" opacity=".4" stroke-linecap="round"/>`;
  const brote=()=>`<path d="M0 0V-24" ${st(5)} fill="none"/><path d="M0-22Q-20-24-20-40Q-2-40 0-22ZM0-24Q18-28 18-46Q0-44 0-24Z" fill="#7fd64a" ${st(3.5)}/>`;
  const tocon=()=>`<path d="M-13 0L-11-18H11L13 0Z" fill="#8a5a34" ${st(4)}/><ellipse cy="-18" rx="11" ry="5" fill="#e0b27c" ${st(3)}/>`;
  const seco=()=>`<path d="M0 0V-46M0-26L-20-52M0-34L20-62M-12-42L-26-44M12-51L10-70" fill="none" stroke="${O}" stroke-width="11" stroke-linecap="round"/><path d="M0 0V-46M0-26L-20-52M0-34L20-62M-12-42L-26-44M12-51L10-70" fill="none" stroke="#7b5a45" stroke-width="5" stroke-linecap="round"/>`;
  const fuego=()=>`<g class="llama"><path d="M0-62C8-42 30-34 26-8C24 8-24 8-26-8C-28-24-14-28-14-44C-6-40-2-50 0-62Z" fill="#ff7a1a" ${st(4)}/><path d="M2-32C6-22 14-18 12-6C10 3-10 3-12-6C-13-16 0-20 2-32Z" fill="#ffe14d"/></g>`;
  const panel=()=>`<path d="M0 0V-14" ${st(6)}/><path d="M-34-14L-24-46H34L24-14Z" fill="#2f6fd0" ${st(4)}/><path d="M-29-30H29M-14-14L-4-46M6-14L16-46" stroke="#bfe6ff" stroke-width="3"/>`;
  const molino=()=>`<path d="M0 0L-3-92H3Z" fill="#fff" ${st(4)}/>${[10,130,250].map(r=>`<path transform="translate(0 -92) rotate(${r})" d="M0 0Q-8-20 0-48Q6-20 0 0Z" fill="#fff" ${st(3.5)}/>`).join('')}<circle cy="-92" r="5" fill="#ffc21a" ${st(3)}/>`;
  const colectivo=()=>`<rect x="-46" y="-44" width="92" height="38" rx="9" fill="#ff4f6d" ${st(4)}/><path d="M-38-36h20v14h-20zM-12-36h20v14h-20zM14-36h24v14h-24z" fill="#d9f3ff" ${st(2.5)}/><circle cx="-24" cy="-5" r="9" fill="#33405e" ${st(4)}/><circle cx="25" cy="-5" r="9" fill="#33405e" ${st(4)}/>`;
  const topadora=()=>`<path d="M-48-10H40" stroke="${O}" stroke-width="32" stroke-linecap="round"/><path d="M-48-10H40" stroke="#4a4f63" stroke-width="22" stroke-linecap="round"/>${[-46,-18,10,38].map(x=>`<circle cx="${x}" cy="-10" r="7" fill="#aab4c8" ${st(3)}/>`).join('')}<path d="M-58-26V-60H-4V-92H44V-26Z" fill="#ffb21a" ${st()}/><rect x="6" y="-82" width="28" height="30" rx="4" fill="#d9f3ff" ${st(4)}/><path d="M-44-60V-84" ${st(8)}/><path d="M-58-30H-84" stroke="${O}" stroke-width="13" stroke-linecap="round"/><path d="M-84-66Q-104-34-88 4L-74 4Q-84-32-72-64Z" fill="#e88f0c" ${st()}/>`;
  const edificio=(x,y,w,h,c,verde)=>`<rect x="${x}" y="${y-h}" width="${w}" height="${h}" fill="${c}" ${st(4)}/>${[...Array(Math.floor(h/22))].map((_,i)=>[...Array(Math.floor(w/16))].map((_,k)=>`<rect x="${x+7+k*15}" y="${y-h+10+i*21}" width="8" height="10" rx="1.5" fill="#ffe9a8" opacity=".85"/>`).join('')).join('')}`+(verde?`<path d="M${x+3} ${y-h-2}l5-12h${w-14}l-5 12z" fill="#2f6fd0" ${st(3)}/>`:'');
  const humo=(x,y,s=1)=>at(x,y,s,`<path class="humo" d="M0 0C-16-14 10-26-4-42C-18-58 16-66 6-86" fill="none" stroke="#4a4f63" stroke-width="22" stroke-linecap="round" opacity=".55"/>`);
  const condor=(x,y,s)=>at(x,y,s,`<path d="M-54-10Q-30-26-6-4L0-10L6-4Q30-26 54-10Q30-8 10 8L0 18L-10 8Q-30-8-54-10Z" fill="#1c2748" ${st(3)}/><path d="M-40-12Q-26-16-14-6M40-12Q26-16 14-6" stroke="#fff" stroke-width="4" fill="none"/>`);
  const bolsa=(c='#3b4260')=>`<path d="M-24 0C-40-14-30-40-9-46L-14-58Q0-52 14-58L9-46C30-40 40-14 24 0Q0 6-24 0Z" fill="${c}" ${st(4)}/><path d="M-9-46H9M-18-30Q-22-20-18-12" fill="none" stroke="#fff" stroke-width="3" opacity=".45" stroke-linecap="round"/>`;
  const caja=()=>`<path d="M-34 0V-40H34V0Z" fill="#d99a55" ${st(4)}/><path d="M-34-40L-46-56H-10L0-40ZM34-40L46-56H10L0-40Z" fill="#f0b771" ${st(4)}/><path d="M-7-40H7V-24H-7Z" fill="#fff" opacity=".5"/>`;
  const tele=()=>`<path d="M-10-50L-22-68M8-50L18-70" ${st(4)}/><rect x="-32" y="-50" width="64" height="46" rx="8" fill="#a58bff" ${st(4)}/><rect x="-24" y="-43" width="36" height="31" rx="5" fill="#33405e" ${st(3)}/><path d="M-14-37l10 9-6 4 9 8" stroke="#fff" stroke-width="2.5" fill="none"/><circle cx="22" cy="-34" r="3.5" fill="${O}"/><circle cx="22" cy="-21" r="3.5" fill="${O}"/>`;
  const compra=(c)=>`<path d="M-11-46C-11-66 11-66 11-46" fill="none" ${st(5)}/><path d="M-24-46H24L28 0H-28Z" fill="${c}" ${st(4)}/><path d="M-9-25L0-34L9-25L0-14Z" fill="#fff" opacity=".85"/>`;
  const basural=(x,y,k)=>at(x,y,k,`<ellipse cy="4" rx="120" ry="12" opacity=".25"/>`+at(-72,0,1,bolsa())+at(74,0,1,bolsa('#5b6b8c'))+at(-24,0,1.05,tele(),-8)+at(30,0,1,bolsa('#55c98b'))+at(-48,-40,.95,bolsa('#5b6b8c'))+at(46,-42,.9,caja(),9)+at(0,-48,1,bolsa())+at(14,-92,.75,bolsa('#ff9d3c'))+`<path d="M-40-118q6-8 12 0t12 0M50-122q6-8 12 0t12 0" fill="none" stroke="${O}" stroke-width="3" stroke-linecap="round"/>`);
  const tacho=(c)=>`<path d="M-15-34H15L12 0H-12Z" fill="${c}" ${st(4)}/><rect x="-19" y="-42" width="38" height="10" rx="4" fill="${c}" ${st(4)}/><path d="M-5-25V-9M5-25V-9" stroke="#fff" stroke-width="3" opacity=".7" stroke-linecap="round"/>`;
  const tachos=()=>at(-38,0,1,tacho('#55c98b'))+at(0,0,1,tacho('#4fa3ff'))+at(38,0,1,tacho('#ffc94d'));
  const compost=()=>`<path d="M-40 0V-34H40V0Z" fill="#a8693a" ${st(4)}/><path d="M-36-34Q-20-58 0-50Q22-60 36-34Z" fill="#5b3d28" ${st(4)}/><path d="M-39-17H39" ${st(3)}/>`+at(0,-46,.8,brote())+`<path d="M-26-41q5-6 10 0t9-1" fill="none" stroke="#ff9fb5" stroke-width="5" stroke-linecap="round"/><path d="M16-46l12 6" stroke="#ff9d3c" stroke-width="6" stroke-linecap="round"/>`;
  const mega=()=>`<path d="M-30-34L18-58V-2L-30-22Z" fill="#ff4f6d" ${st(4)}/><rect x="-42" y="-38" width="14" height="20" rx="4" fill="#fff" ${st(4)}/><path d="M-20-19L-14 0H-4L-9-15" fill="#ffc21a" ${st(4)}/><path d="M28-44L40-52M31-30H45M28-16L40-8" stroke="#ff9d3c" stroke-width="5" stroke-linecap="round"/>`;
  const moneda=(x,y,s=1)=>at(x,y,s,`<circle r="13" fill="#ffc21a" ${st(3.5)}/><path d="M0-6V6M-4-3h6a2 2 0 0 1 0 4h-4a2 2 0 0 0 0 4h6" fill="none" stroke="${O}" stroke-width="2"/>`);
  const nube = (tono, x, y, s) => at(x, y, s, A.nube(tono, 'nube' + tono + Math.round(x)));
  const dique = (x, y, nivel) => `<ellipse cx="${x}" cy="${y}" rx="86" ry="24" fill="#c9a06a" ${st(4)}/><ellipse cx="${x}" cy="${y + 4}" rx="${78 * nivel}" ry="${18 * nivel}" fill="#35a7e8"/><path d="M${x - 30 * nivel} ${y + 2}q8-5 16 0t16 0" stroke="#fff" stroke-width="3" fill="none" opacity=".7"/>`;
  const cartel = (x, y, lineas, giro) => at(x, y, 1, `<path d="M0 40V-10" ${st(12)}/><path d="M0 40V-10" stroke="#c98d55" stroke-width="5"/><rect x="-46" y="-52" width="92" height="46" rx="6" fill="#fff" ${st(4)}/>` + lineas.map((t, i) => T(0, -33 + i * 19 + (lineas.length === 1 ? 8 : 0), 15, t)).join(''), giro);

  // ---------- Paisaje ----------
  const mezclar = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
  const BIEN = ['#1f86d6', '#b4e6ff', '#4c8f5a', '#3f8a3f', '#62bd3a', '#1d7a30'];
  const MAL = ['#8a3b1e', '#f2b263', '#8a6a4f', '#94713f', '#c39a4e', '#7d5a2b'];
  // Lugares donde puede haber un árbol (dx, dy desde la línea del suelo): se llenan en este orden.
  const LUGARES = [[40, 0, 0.7], [262, 14, 0.7], [505, 36, 0.8], [222, 2, 0.62], [84, 8, 0.66], [306, 20, 0.7], [18, 44, 0.85], [470, 8, 0.6], [184, 6, 0.6], [345, 12, 0.62], [132, 2, 0.6], [528, 6, 0.62]];

  /* e: { monte, agua, basura, calor (0 a 1), humo (0 a 1), brotes, paneles, molinos, colectivos, tachos, compost }
     b: altura de la línea del suelo. extra: SVG de la escena del momento (topadora, ofertas, fuego). alto: altura del sol. */
  function escena(e, b, H, extra, alto) {
    const c = BIEN.map((v, i) => mezclar(v, MAL[i], i < 2 ? e.calor ** 1.7 : Math.min(1, e.calor * 0.5 + (1 - e.monte / 100) * 0.55)));
    let r = `<linearGradient id="cielo50" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient><linearGradient id="suelo50" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c[4]}"/><stop offset="1" stop-color="${c[5]}"/></linearGradient>
      <rect width="540" height="${H}" fill="url(#cielo50)"/>${at(alto < 150 ? 420 : 330, alto, 0.75 + e.calor * 0.25, R.sol(44))}`;
    if (e.calor < 0.6) r += nube(0, 95, alto + 15, 0.6) + condor(230, alto + 45, 0.6);
    r += `<path d="M-5 ${b - 70}L60 ${b - 170}L105 ${b - 135}L175 ${b - 225}L250 ${b - 140}L300 ${b - 175}L380 ${b - 110}L545 ${b - 150}V${H}H-5Z" fill="${c[2]}" ${st(4)}/>
      <path d="M160 ${b - 206}l15-19 18 20-10 6-8-6-7 5z" fill="#fff" opacity="${Math.max(0, 0.75 - e.calor)}"/>
      <path d="M-5 ${b - 40}Q90 ${b - 110} 220 ${b - 55}T545 ${b - 60}V${H}H-5Z" fill="${c[3]}" ${st(4)}/>`;
    for (let i = 0; i < Math.min(2, e.molinos); i++) r += at(300 - i * 46, b - 30 - i * 14, 0.6, molino());
    const y = b - 28;
    r += [[352, 32, 64, '#8fb0d8'], [388, 38, 96, '#6f93c9'], [430, 30, 54, '#d3a27f'], [464, 40, 78, '#7fb0b8']]
      .map(([x, w, h, col], i) => edificio(x, y, w, h, mezclar(col, '#a07a68', e.calor * 0.8), i !== 2 && e.paneles * 2 > i)).join('');
    [[406, 104, 0.7], [484, 84, 0.8], [368, 70, 0.6]].forEach(([x, h, s], i) => { if (e.humo > 0.15 + i * 0.3) r += humo(x, y - h, s); });
    r += `<path d="M-5 ${b}Q270 ${b - 45} 545 ${b - 8}V${H + 5}H-5Z" fill="url(#suelo50)" ${st(4)}/>`;
    const arboles = Math.round(e.monte / 100 * LUGARES.length), piezas = [];
    LUGARES.forEach(([x, dy, s], i) => {
      const dibujo = i < arboles ? arbol(e.calor > 0.75 && i % 3 === 0 ? '#a08a3a' : VERDES[i % 3]) : i < arboles + e.brotes ? brote() : e.calor > 0.6 && i % 2 ? seco() : i % 3 ? tocon() : '';
      if (dibujo) piezas.push([b + dy, at(x, b + dy, i < arboles ? s : 0.75, dibujo)]);
    });
    piezas.push([b + 46, dique(120, b + 48, 0.2 + e.agua / 100 * 0.8)]);
    if (e.basura > 12) piezas.push([b + 72, basural(262, b + 74, 0.18 + e.basura / 100 * 0.45)]);
    if (e.colectivos) piezas.push([b + 40, at(425, b + 46, 0.8, colectivo())]);
    if (e.tachos) piezas.push([b + 78, at(340, b + 80, 0.7, tachos())]);
    if (e.compost) piezas.push([b + 77, at(405, b + 82, 0.62, compost())]);
    return r + piezas.sort((p, q) => p[0] - q[0]).map(p => p[1]).join('') + extra;
  }

  // Lo que se suma al paisaje en cada situación.
  const EXTRAS = {
    desmonte: (b) => `<g class="tiembla">${at(400, b + 80, 0.95, topadora())}</g>` + cartel(160, b + 12, ['¡El monte', 'no se toca!'], -6) + at(205, b + 90, 0.55, A.gato('gris', 'enojado')) + at(260, b + 90, 0.55, R.perro('manchado', 'feliz')),
    ofertas: (b) => `<path d="M336 ${b - 40}V${b + 52}M488 ${b - 30}V${b + 52}" ${st(8)}/><g transform="translate(0 ${b - 552}) rotate(4 410 480)"><rect x="318" y="446" width="186" height="66" rx="10" fill="#ff4f6d" ${st()}/>${T(411, 475, 23, '¡OFERTAS!', '#fff')}${T(411, 499, 17, 'llevá 3, usá 0', '#ffe14d')}</g>`
      + at(376, b + 66, 0.55, A.gato('naranja', 'normal')) + at(376, b + 92, 0.95, caja()) + at(495, b + 90, 0.9, compra('#4fc3ff')) + at(450, b + 92, 0.75, compra('#ffc94d')) + at(185, b + 92, 0.55, R.perro('caramelo', 'feliz')),
    sobras: (b) => at(70, b + 90, 0.55, R.perro('caramelo', 'feliz')) + at(425, b + 88, 0.9, bolsa()) + at(470, b + 90, 1, bolsa('#ff9d3c')) + at(380, b + 92, 0.8, caja()) + at(185, b + 92, 0.55, A.gato('blanco', 'asustado')),
    fuego: (b) => at(60, b - 40, 0.8, fuego()) + at(140, b - 62, 1, fuego()) + at(215, b - 34, 0.75, fuego()) + at(285, b - 26, 0.6, fuego()) + humo(140, b - 118, 1.1) + humo(66, b - 88, 0.8) + at(430, b + 92, 0.6, A.gato('siames', 'asustado')) + at(478, b + 92, 0.6, R.perro('manchado', 'feliz')),
    crecida: (b) => nube(2, 110, b - 285, 0.95) + nube(2, 285, b - 265, 0.9) + nube(2, 445, b - 290, 0.8) + Array.from({ length: 34 }, (_, i) => A.gota(20 + (i * 197) % 500, b - 215 + (i * 83) % 290, 0.85)).join('') + at(330, b + 92, 0.6, A.gato('negro', 'asustado')),
    tranqui: (b) => at(200, b + 92, 0.55, A.gato('naranja', 'feliz')) + at(476, b + 94, 0.55, R.perro('caramelo', 'feliz')),
    triste: (b) => at(200, b + 92, 0.55, A.gato('gris', 'asustado')) + at(476, b + 94, 0.55, R.perro('manchado', 'sacude')),
  };

  // Ícono de cada inversión, en un recuadro de 132×92.
  const ICONOS = {
    nativos: at(66, 84, 0.75, arbol()) + at(22, 84, 0.6, brote()) + at(112, 84, 0.6, brote()),
    paneles: at(66, 78, 1.15, panel()), molinos: at(66, 88, 0.62, molino()), colectivos: at(66, 74, 1.1, colectivo()),
    bicis: `<g fill="none" ${st(5)}><circle cx="38" cy="58" r="19"/><circle cx="94" cy="58" r="19"/></g><path d="M38 58L54 32H82L94 58M54 32L68 58H38M68 58L82 32L78 22H88M48 26H60" fill="none" stroke="#ff4f6d" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`,
    separar: at(66, 68, 1.05, tachos()), compost: at(66, 78, 0.95, compost()), campania: at(66, 76, 1.1, mega()),
    brigada: at(44, 80, 0.95, fuego()) + at(92, 34, 1.3, A.gota()) + at(76, 54, 1, A.gota()) + at(108, 58, 1, A.gota()),
    agua: at(66, 52, 2.7, A.gota()),
  };
  const icono = (id) => A.svg(0, 0, 132, 92, ICONOS[id]);
  const MEDIDORES = { monte: at(20, 37, 0.38, arbol()), agua: at(20, 21, 1, A.gota()), basura: at(20, 36, 0.5, bolsa('#8fa3c8')) };
  const medidor = (id) => A.svg(0, 0, 40, 40, MEDIDORES[id]);
  const plata = () => A.svg(-16, -16, 32, 32, moneda(0, 0));

  return { escena, EXTRAS, icono, medidor, plata };
})();
