// Finanzas de la madre del dueño: las cuentas y las imágenes para compartir, sin red.
// No se cruza con el resto de la página.
window.Madre = (() => {
  'use strict';
  const suma = (xs, campo) => Math.round(xs.reduce((t, x) => t + (x[campo] || 0), 0) * 100) / 100;
  const porOrden = (a, b) => a.orden - b.orden || a.id - b.id;

  function totales(filas) {
    const de = (tipo) => filas.filter((x) => x.tipo === tipo).sort(porOrden);
    const cuentas = de('cuenta'), ingresos = de('ingreso'), gastos = de('gasto');
    const cobra = ingresos.filter((x) => x.activo);
    const faltaCobrar = cobra.filter((x) => !x.hecho && x.monto), faltaPagar = gastos.filter((x) => !x.hecho && x.monto);
    const tiene = suma(cuentas, 'monto'), entra = suma(faltaCobrar, 'monto'), paga = suma(faltaPagar, 'monto');
    const ingresa = suma(cobra, 'normal'), gasta = suma(gastos, 'normal');
    return { cuentas, ingresos, gastos, cobra, faltaCobrar, faltaPagar, tiene, entra, paga, queda: tiene + entra - paga,
      ingresa, gasta, sobra: ingresa - gasta, sobraConTodo: suma(ingresos, 'normal') - gasta, sinCobrar: ingresos.filter((x) => !x.activo) };
  }
  // Empezar un mes: nada hecho y cada monto como en un mes normal. Los saldos no cambian.
  const mesNuevo = (filas, mes) => filas.filter((x) => x.tipo !== 'cuenta').map((x) => ({ ...x, mes, hecho: false, monto: x.normal }));
  // El mes que se está llevando: cambia al empezar uno nuevo, no con el calendario.
  const mesActual = (filas, calendario) => filas.filter((x) => x.tipo !== 'cuenta').map((x) => x.mes).sort().at(-1) || calendario;

  // ---------- imágenes ----------
  const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  const num = (n) => nf.format(Math.round(n) || 0);
  const pesos = (n) => (Math.round(n) < 0 ? '−$ ' : '$ ') + nf.format(Math.abs(Math.round(n)));
  const renglones = (xs, campo) => xs.filter((x) => x[campo]).map((x) => [x.nombre, num(x[campo])]);

  function contenido(filas, cual, fecha, mes) {
    const t = totales(filas);
    if (cual === 'normal') {
      const sin = t.sinCobrar.map((x) => x.nombre);
      return { titulo: 'Tu mes normal', bajada: 'Lo que entra y lo que se gasta todos los meses', partes: [
        { texto: 'Te ingresa', total: t.ingresa, color: '#fff0cc', filas: renglones(t.cobra, 'normal'),
          nota: sin.length ? `Sin contar ${new Intl.ListFormat('es').format(sin)}, que hoy no se ${sin.length > 1 ? 'cobran' : 'cobra'}.` : '' },
        { texto: 'Gastás', total: t.gasta, color: '#f9dcdf', filas: renglones(t.gastos, 'normal') },
      ], pie: [t.sobra < 0 ? 'Te falta por mes' : 'Te sobra por mes', pesos(Math.abs(t.sobra))] };
    }
    return { titulo: 'Tus cuentas', bajada: fecha, partes: [
      { texto: 'Tenés', total: t.tiene, color: '#e3ecf6', filas: renglones(t.cuentas, 'monto') },
      { texto: 'Te falta cobrar en ' + mes, total: t.entra, color: '#fff0cc', filas: renglones(t.faltaCobrar, 'monto') },
      { texto: 'Te falta pagar en ' + mes, total: t.paga, color: '#f9dcdf', filas: renglones(t.faltaPagar, 'monto') },
    ], pie: ['Te queda a fin de ' + mes, pesos(t.queda)] };
  }

  const ANCHO = 540, BORDE = 34, ESCALA = 2, FILA = 47;
  const letra = (px, peso) => `${peso} ${px}px Inter, system-ui, sans-serif`;
  function enLineas(c, texto, ancho) {
    const lineas = [''];
    for (const p of texto.split(' ')) {
      const junta = (lineas.at(-1) + ' ' + p).trim();
      if (lineas.at(-1) && c.measureText(junta).width > ancho) lineas.push(p); else lineas[lineas.length - 1] = junta;
    }
    return lineas;
  }
  function recortar(c, texto, ancho) {
    if (c.measureText(texto).width <= ancho) return texto;
    while (texto && c.measureText(texto + '…').width > ancho) texto = texto.slice(0, -1);
    return texto.trimEnd() + '…';
  }
  // Devuelve un canvas. Siempre en claro: es para otra persona.
  async function imagen(filas, cual, fecha, mes) {
    await Promise.all([400, 500, 600, 700].map((p) => document.fonts.load(letra(20, p))));
    const d = contenido(filas, cual, fecha, mes), lienzo = document.createElement('canvas'), c = lienzo.getContext('2d');
    c.font = letra(17, 400);
    const notas = d.partes.map((p) => (p.nota ? enLineas(c, p.nota, ANCHO - 2 * BORDE) : []));
    const ALTO_CABEZA = 124, ALTO_PIE = 82;
    const alto = ALTO_CABEZA + d.partes.reduce((t, p, i) => t + 24 + 50 + p.filas.length * FILA + (notas[i].length ? 14 + notas[i].length * 24 : 0), 0) + 26 + ALTO_PIE;
    lienzo.width = ANCHO * ESCALA;
    lienzo.height = alto * ESCALA;
    c.scale(ESCALA, ESCALA);
    c.textBaseline = 'middle';
    const escribir = (texto, x, y, px, peso, color, lado = 'left') => { c.font = letra(px, peso); c.fillStyle = color; c.textAlign = lado; c.fillText(texto, x, y); };
    const par = (a, b, y, px, pesoA, pxB, pesoB, color) => {
      escribir(b, ANCHO - BORDE, y, pxB, pesoB, color, 'right');
      const libre = ANCHO - 2 * BORDE - c.measureText(b).width - 16;
      c.font = letra(px, pesoA);
      escribir(recortar(c, a, libre), BORDE, y, px, pesoA, color);
    };
    const AZUL = '#1f3a5c', TEXTO = '#17222e';
    c.fillStyle = '#fff'; c.fillRect(0, 0, ANCHO, alto);
    c.fillStyle = AZUL; c.fillRect(0, 0, ANCHO, ALTO_CABEZA); c.fillRect(0, alto - ALTO_PIE, ANCHO, ALTO_PIE);
    escribir(d.titulo, BORDE, 50, 35, 600, '#fff');
    escribir(d.bajada, BORDE, 90, 19, 400, '#ffffffd9');
    let y = ALTO_CABEZA;
    d.partes.forEach((p, i) => {
      y += 24;
      c.fillStyle = p.color;
      c.beginPath(); c.roundRect(BORDE - 14, y, ANCHO - 2 * BORDE + 28, 50, 10); c.fill();
      par(p.texto, pesos(p.total), y + 26, 22, 600, 22, 700, TEXTO);
      y += 50;
      for (const [nombre, monto] of p.filas) {
        par(nombre, monto, y + FILA / 2, 21, 400, 21, 500, TEXTO);
        y += FILA;
        c.fillStyle = '#e4e9ee'; c.fillRect(BORDE, y - 1, ANCHO - 2 * BORDE, 1);
      }
      if (notas[i].length) {
        y += 14;
        for (const l of notas[i]) { escribir(l, BORDE, y + 12, 17, 400, '#5c6a78'); y += 24; }
      }
    });
    par(d.pie[0], d.pie[1], alto - ALTO_PIE / 2, 21, 400, 29, 600, '#fff');
    return lienzo;
  }

  return { totales, mesNuevo, mesActual, contenido, imagen };
})();
