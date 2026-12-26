// Dibujos de "¡Salvá la ropa!". Usa la base de juego-arte.js (nubes, gotas, gatos).
window.RopaArte = (() => {
  'use strict';
  const O = window.MichisArte.TINTA;
  const st = `stroke="${O}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;

  // ---------- Prendas: cuelgan de (0,0) y miden unos 105 de alto ----------
  const P = {
    remera:c=>`<path d="M-30-4L-54 22L-38 40L-29 32V96H29V32L38 40L54 22L30-4Q0 18-30-4Z" fill="${c}" ${st}/><path d="M-29 58H29M-29 72H29" stroke="#fff" stroke-width="7" opacity=".75"/>`,
    pantalon:c=>`<path d="M-31-4H31L38 104H9L0 36L-9 104H-38Z" fill="${c}" ${st}/><path d="M-32 12H32M0 12V34" stroke="${O}" stroke-width="3" opacity=".6"/><path d="M-37 92h27M37 92h-27" stroke="#fff" stroke-width="5" opacity=".6"/>`,
    vestido:c=>`<path d="M-24-4Q-14 14 0 14T24-4L22 38L46 104Q0 116-46 104L-22 38Z" fill="${c}" ${st}/><path d="M-22 38H22" stroke="${O}" stroke-width="4"/>${[[-14,62],[12,58],[-26,88],[0,84],[26,90]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5" fill="#fff" opacity=".85"/>`).join('')}`,
    toalla:c=>`<path d="M-38-4H38V98H-38Z" fill="${c}" ${st}/><path d="M-36 14H36M-36 80H36" stroke="#fff" stroke-width="7" opacity=".8"/><path d="M-30 98v9M-15 98v9M0 98v9M15 98v9M30 98v9" ${st}/>`,
    media:c=>`<path d="M-15-4H15V50Q16 58 34 64Q46 78 30 86H4Q-15 84-15 62Z" fill="${c}" ${st}/><path d="M-14 12H14M-14 25H14" stroke="#fff" stroke-width="6" opacity=".85"/>`,
    buzo:c=>`<path d="M-26-4L-46 10L-56 78L-38 82L-30 44V98H30V44L38 82L56 78L46 10L26-4Q0 20-26-4Z" fill="${c}" ${st}/><path d="M-14 62H14L19 82H-19Z" fill="#fff" opacity=".35" stroke="${O}" stroke-width="3"/>`
  };
  const COLORES = {
    remera: ['#ff4f6d', '#4fc3ff', '#ffc94d'], pantalon: ['#5b7fd6', '#a58bff'], vestido: ['#a58bff', '#ff7fb0'],
    toalla: ['#55c98b', '#ff4f6d'], media: ['#ffc94d', '#ff4f6d'], buzo: ['#ff9d3c', '#55c98b'],
  };
  const PINZAS = { remera: 22, pantalon: 22, vestido: 17, toalla: 28, media: 8, buzo: 18 }; // distancia al centro
  const broche = (x = 0, y = 0) => `<rect x="${x - 5}" y="${y - 13}" width="10" height="26" rx="4" fill="#ffc21a" stroke="${O}" stroke-width="3"/>`;
  const prenda = (tipo, color) => P[tipo](color) + broche(-PINZAS[tipo]) + broche(PINZAS[tipo]);
  const suelta = (tipo, color) => P[tipo](color);

  // ---------- Perros: parados en (0,0); animo 'feliz' o 'sacude' ----------
  function perro(k,animo){const [a,b,l]={caramelo:['#d9924e','#8a4f22','#ffe9c9'],manchado:['#fbf6ee','#7a4a2a','#ffffff']}[k];
   const cola='M34-14C62-14 74-40 66-66';
   let g=`<path d="${cola}" fill="none" stroke="${O}" stroke-width="23" stroke-linecap="round"/><path d="${cola}" fill="none" stroke="${a}" stroke-width="13" stroke-linecap="round"/><path d="M-32-75C-50-40-50-14-43-3Q0 5 43-3C50-14 50-40 32-75Z" fill="${a}" ${st}/><path d="M-17-66Q0-50 17-66Q25-34 15-14H-15Q-25-34-17-66Z" fill="${l}"/>`;
   if(k==='manchado')g+=`<path d="M24-62Q44-50 43-26Q26-28 24-62Z" fill="${b}"/>`;
   g+=[-16,16].map(x=>`<ellipse cx="${x}" cy="-4" rx="16" ry="10" fill="${l}" stroke="${O}" stroke-width="4"/>`).join('');
   g+=`<path d="M-24-66Q0-54 24-66" fill="none" stroke="${O}" stroke-width="15" stroke-linecap="round"/><path d="M-24-66Q0-54 24-66" fill="none" stroke="#ff4f6d" stroke-width="7" stroke-linecap="round"/><circle cx="0" cy="-53" r="7" fill="#ffc21a" stroke="${O}" stroke-width="3"/>`;
   g+=`<path d="M-42-105Q-46-144 0-146Q46-144 42-105Q42-68 0-67Q-42-68-42-105Z" fill="${a}" ${st}/>`;
   if(k==='manchado')g+=`<path d="M6-143Q42-140 39-104Q24-88 10-104Q2-122 6-143Z" fill="${b}"/>`;
   const oreja=animo==='sacude'?['M-30-136C-58-162-92-146-90-126C-86-108-54-112-38-116Z','M30-136C58-162 92-146 90-126C86-108 54-112 38-116Z']:['M-28-140C-58-142-68-108-60-82C-52-70-38-84-36-112Z','M28-140C58-142 68-108 60-82C52-70 38-84 36-112Z'];
   g+=oreja.map(d=>`<path d="${d}" fill="${b}" ${st}/>`).join('');
   g+=`<path d="M-9-77Q-10-56 0-55Q10-56 9-77Z" fill="#ff7f9d" stroke="${O}" stroke-width="3.5"/><path d="M0-76v12" stroke="${O}" stroke-width="2" opacity=".5"/><ellipse cy="-88" rx="24" ry="16" fill="${l}" stroke="${O}" stroke-width="3.5"/><path d="M0-92V-83M-13-82Q-6-75 0-83Q6-75 13-82" fill="none" stroke="${O}" stroke-width="3.5" stroke-linecap="round"/><path d="M-10-100Q0-105 10-100Q8-90 0-89Q-8-90-10-100Z" fill="${O}"/><circle cx="-3" cy="-98" r="2" fill="#fff"/>`;
   g+=animo==='sacude'?`<path d="M-26-118l12 6-12 6M26-118l-12 6 12 6" fill="none" stroke="${O}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`:[-19,19].map(x=>`<ellipse cx="${x}" cy="-114" rx="7" ry="9" fill="${O}" stroke="${x>0&&k==='manchado'?'#fff':'none'}" stroke-width="2"/><circle cx="${x+2}" cy="-118" r="2.6" fill="#fff"/>`).join('');
   return `<ellipse cy="2" rx="58" ry="9" opacity=".3"/>`+g;}

  const canasto = () => `<ellipse cy="4" rx="72" ry="10" opacity=".3"/><path d="M-66-52H66L54 0Q0 8-54 0Z" fill="#d99a55" ${st}/>
    <path d="M-60-34H60M-57-17H57M-36-50l5 50M0-50V4M36-50l-5 50" stroke="${O}" stroke-width="3" opacity=".45"/><rect x="-73" y="-62" width="146" height="17" rx="8.5" fill="#f0b771" ${st}/>`;
  const bulto = (color) => `<ellipse rx="24" ry="20" fill="${color}" ${st}/>`;
  const sol = (r) => Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30})" d="M0 ${-r - 11}v-13" stroke="#ffc21a" stroke-width="7" stroke-linecap="round"/>`).join('')
    + `<circle r="${r}" fill="url(#sol)" stroke="${O}" stroke-width="5"/>`;

  return { COLORES, PERROS: ['caramelo', 'manchado'], broche, prenda, suelta, perro, canasto, bulto, sol };
})();
