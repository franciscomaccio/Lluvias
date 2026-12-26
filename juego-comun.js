// Lo que comparten los juegos de Chaparrón: números, imágenes, récord, compartir y lluvia real.
window.JuegoComun = (() => {
  'use strict';
  const A = window.MichisArte;
  const FUENTE = 'Poppins, system-ui, sans-serif';

  // Dibuja un pedazo de SVG una sola vez en un canvas, para después moverlo sin costo.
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
  async function imagenes(lista) { // { nombre: promesa } → { nombre: imagen }
    const listas = await Promise.all(Object.values(lista));
    return Object.fromEntries(Object.keys(lista).map((n, i) => [n, listas[i]]));
  }

  function escribir(g, t, x, y, tam, { color = '#fff', peso = 700, borde = 7, alfa = 1 } = {}) {
    g.save();
    g.globalAlpha *= alfa;
    g.font = `${peso} ${tam}px ${FUENTE}`;
    g.textAlign = 'center'; g.lineJoin = 'round';
    if (borde) { g.lineWidth = borde; g.strokeStyle = A.TINTA; g.strokeText(t, x, y); }
    g.fillStyle = color; g.fillText(t, x, y);
    g.restore();
  }

  // Manda el canvas por el menú de compartir del teléfono; si no hay, lo descarga.
  async function compartir(lienzo, nombre, titulo) {
    const blob = await new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', 0.92));
    const archivo = new File([blob], nombre, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) return navigator.share({ files: [archivo], title: titulo });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ¿La estación está midiendo lluvia ahora?
  async function lloviendo() {
    if (typeof SUPABASE_URL === 'undefined') return false;
    try {
      const r = await fetch(SUPABASE_URL + '/rest/v1/station_latest?id=eq.1&select=rain_rate_mmh,observed_at', {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
      });
      const [f] = r.ok ? await r.json() : [];
      return !!f && Number(f.rain_rate_mmh) > 0 && Date.now() - new Date(f.observed_at) < 30 * 60000;
    } catch (e) { return false; }
  }

  return {
    imagen, imagenes, escribir, compartir, lloviendo,
    azar: (a, b) => a + Math.random() * (b - a),
    limitar: (v, a, b) => Math.max(a, Math.min(b, v)),
    elegir: (l) => l[Math.floor(Math.random() * l.length)],
    miles: (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.'),
    minutos: (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'),
    leerRecord: (clave) => { try { return Number(localStorage.getItem(clave)) || 0; } catch (e) { return 0; } },
    guardarRecord: (clave, v) => { try { localStorage.setItem(clave, v); } catch (e) { /* sin guardar */ } },
  };
})();
