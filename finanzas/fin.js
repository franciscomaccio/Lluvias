(() => {
  'use strict';
  if (window.Diseno.saliendo) return; // se eligió el diseño anterior
  const C = window.Calc;
  const $ = (id) => document.getElementById(id);
  const COLORES = ['azul', 'amarillo', 'naranja', 'violeta', 'verde', 'gris'];

  // Solo funciona en su propia dirección: así no comparte almacenamiento con Chaparrón,
  // que publica este mismo repositorio completo.
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!local && !/^\/(index\.html)?$/.test(location.pathname)) {
    document.body.textContent = 'Esta página se abre desde su propia dirección.';
    return;
  }

  // La sesión sigue al cerrar la app, hasta una hora sin uso (ver sesion.js).
  const db = window.supabase.createClient(window.FIN_SUPABASE_URL, window.FIN_SUPABASE_KEY, {
    auth: { storage: window.localStorage, storageKey: Sesion.CLAVE, detectSessionInUrl: false, experimental: { passkey: true } },
  });

  let S = null;              // todos los datos, como están en la base
  let M = null;              // las filas de fin_madre; se leen recién al abrir esa sección
  let enMadre = false, vistaMadre = 'mes';
  let solapa = 'pesos';
  let tarjetaVista = null;   // la que se ve en el celular
  let verTabla = false;      // en el celular, el resumen completo
  let mes = C.mesDe(C.hoy());
  let modo = localStorage.getItem('finanzas-modo') || (matchMedia('(min-width: 900px)').matches ? 'planilla' : 'mes');

  // ---------- utilidades ----------
  // Todo texto entra por textContent, nunca como HTML.
  function h(tag, props, ...hijos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v);
    }
    e.append(...hijos.flat(Infinity).filter((x) => x != null && x !== false));
    return e;
  }
  const nf = (d) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const nf0 = nf(0), nf2 = nf(2), nfEdit = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
  const cero = (n) => (Math.abs(n) < 0.005 ? 0 : n);
  const num = (n) => nf0.format(cero(Math.round(n)));
  const pesos = (n) => (Math.round(n) < 0 ? '−$ ' : '$ ') + nf0.format(Math.abs(cero(Math.round(n))));
  const pesos2 = (n) => (n < -0.004 ? '−$ ' : '$ ') + nf2.format(Math.abs(cero(n)));
  const usd = (n) => (n < -0.004 ? '−' : '') + 'u$s ' + nf2.format(Math.abs(cero(n)));
  const editable = (n) => (n == null ? '' : nfEdit.format(n));
  const fechaMes = (m, op) => new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', ...op }).format(new Date(m + 'T00:00:00Z'));
  const mesLargo = (m) => fechaMes(m, { month: 'long', year: 'numeric' });
  const mesCorto = (m) => fechaMes(m, { month: 'short', year: '2-digit' });
  const dia = (f) => f.split('-').reverse().join('/');
  const porOrden = (a, b) => a.orden - b.orden || a.id - b.id;

  const ICONOS = {
    calendario: 'M5 5h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
    pesos: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11M16 13.5h.01',
    dolares: 'M12 3v18M16.5 7.5C16 6 14.3 5.5 12 5.5c-2.5 0-4.3 1.2-4.3 3.1 0 4.3 9 2.3 9 6.7 0 2-2 3.2-4.7 3.2-2.5 0-4.4-1-4.8-2.8',
    gastos: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
    tarjetas: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M7 15h3',
    resumen: 'M4 19h16M4 15l5-5 4 3 7-8M15 5h5v5',
    ojo: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    tapado: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 4l16 16',
    ajustes: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    salir: 'M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M10 12h11M17 8l4 4-4 4',
    bajar: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14',
    mas: 'M12 5v14M5 12h14', cerrar: 'M6 6l12 12M18 6L6 18', ok: 'M5 12.5l4.5 4.5L19 7.5', der: 'M9 5l7 7-7 7', izq: 'M15 5l-7 7 7 7', abajo: 'M5 9l7 7 7-7',
    compartir: 'M12 15V4M8 7.5l4-4 4 4M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7',
  };
  function icono(cual) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), t = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icono');
    svg.setAttribute('aria-hidden', 'true');
    t.setAttribute('d', ICONOS[cual]);
    svg.append(t);
    return svg;
  }
  // Los anchos van por propiedad: la política de seguridad no deja usar el atributo style.
  function barra(parte, clase = '') {
    const i = h('i');
    i.style.width = Math.max(0, Math.min(1, parte || 0)) * 100 + '%';
    return h('span', { class: 'avance ' + clase, 'aria-hidden': 'true' }, i);
  }

  // Total en grande con un ojo para taparlo, como en los bancos. Se recuerda en cada dispositivo.
  const OCULTOS = 'finanzas-ocultos';
  let ocultos;
  try { ocultos = new Set(JSON.parse(localStorage.getItem(OCULTOS)) || []); } catch (e) { ocultos = new Set(); }
  // Arriba de cada pestaña: de qué mes es, el total y las acciones.
  function portada({ mes: conMes, rotulo, clave, titulo, simbolo = '$', valor, detalle, avance, acciones }) {
    const tapado = clave && ocultos.has(clave);
    return h('section', { class: 'portada' + (clave ? '' : ' sin-total') },
      h('div', { class: 'portada-fondo' },
        conMes && selectorMes(),
        rotulo && h('p', { class: 'mes-fijo' }, rotulo),
        clave && [h('p', { class: 'rotulo' }, titulo),
          h('div', { class: 'con-ojo' },
            h('p', { class: 'total-grande' + (num(valor).length > 9 ? ' largo' : '') }, h('span', { class: 'simbolo' }, (Math.round(valor) < 0 ? '−' : '') + simbolo + ' '), tapado ? '••••••' : num(Math.abs(valor))),
            h('button', {
              type: 'button', class: 'ojo', 'aria-pressed': String(tapado), 'aria-label': 'Ocultar ' + titulo,
              onclick: () => {
                if (tapado) ocultos.delete(clave); else ocultos.add(clave);
                localStorage.setItem(OCULTOS, JSON.stringify([...ocultos]));
                pintar();
              },
            }, icono(tapado ? 'tapado' : 'ojo'))),
          detalle && !tapado && h('p', { class: 'rotulo' }, detalle),
          avance != null && !tapado && barra(avance)]),
      acciones && h('div', { class: 'acciones' }, acciones));
  }
  const titulo2 = (texto, ...lado) => h('div', { class: 'titulo' }, h('h2', {}, texto), lado);
  const botonMas = (texto, etiqueta, onclick) => h('button', { type: 'button', class: 'sumar', 'aria-label': etiqueta, onclick }, icono('mas'), texto);
  // Lo que no tiene monto queda junto en un renglón, que se abre al tocarlo.
  const abiertos = new Set();
  function plegados(clave, titulo, xs, fila) {
    if (!xs.length) return null;
    const abierto = abiertos.has(clave), nombres = xs.map((x) => x.nombre);
    return [
      h('button', { type: 'button', class: 'plegado', 'aria-expanded': String(abierto),
        onclick: () => { if (abierto) abiertos.delete(clave); else abiertos.add(clave); pintar(); } },
      h('span', {}, `${xs.length} ${titulo}: ${new Intl.ListFormat('es').format(nombres)}`), icono(abierto ? 'abajo' : 'der')),
      abierto && xs.map(fila)];
  }
  // Dos partes de un total, con sus montos.
  function partes(lista) {
    const CLASES = ['uno', 'dos', 'tres'];
    const tramo = ([, n], k) => { const i = h('i', { class: CLASES[k] }); i.style.flexGrow = Math.max(0, n); return i; };
    return h('div', { class: 'partes' }, h('div', { class: 'tramos', 'aria-hidden': 'true' }, lista.map(tramo)),
      h('div', { class: 'claves' }, lista.map(([texto, n], k) => h('p', { class: CLASES[k] }, texto, h('strong', {}, num(n))))));
  }

  let relojAviso;
  function avisar(t) {
    $('aviso').textContent = t;
    $('aviso').hidden = false;
    clearTimeout(relojAviso);
    relojAviso = setTimeout(() => { $('aviso').hidden = true; }, 4500);
  }

  // ---------- datos ----------
  // Un monto que no dice ser en dólares es en pesos: borra el de dólares que hubiera.
  const completos = (filas) => filas.map((f) => ({ monto_usd: null, ...f }));
  const TABLAS = {
    cuentas: ['fin_cuentas', 'id'], items: ['fin_items', 'id'], montos: ['fin_montos', 'item_id,mes'],
    tarjetas: ['fin_tarjetas', 'id'], consumos: ['fin_consumos', 'id'], consumoMontos: ['fin_consumo_montos', 'consumo_id,mes'],
    pagos: ['fin_tarjeta_pagos', 'tarjeta_id,mes'],
    ahorros: ['fin_movimientos', 'id'], gastosMes: ['fin_gastos', 'mes,clave'], cierres: ['fin_cierres', 'mes'],
    porDia: ['fin_por_dia', 'item_id'], porDiaValores: ['fin_por_dia_valores', 'item_id,mes'], porDiaPagos: ['fin_por_dia_pagos', 'item_id,fecha,clase'],
    ipc: ['fin_ipc', 'mes'], feriados: ['fin_feriados', 'fecha'],
    alquileres: ['fin_alquileres', 'id'], alquilerValores: ['fin_alquiler_valores', 'alquiler_id,mes'],
    sueldo: ['fin_sueldo', 'id'], sueldoAumentos: ['fin_sueldo_aumentos', 'mes'], sueldoMeses: ['fin_sueldo_meses', 'mes'],
  };
  async function todo(tabla, orden) {
    const filas = [], N = 1000; // la API devuelve de a 1000
    for (let i = 0; ; i += N) {
      let q = db.from(tabla).select('*');
      orden.split(',').forEach((c) => { q = q.order(c); });
      const { data, error } = await q.range(i, i + N - 1);
      if (error) throw error;
      filas.push(...data);
      if (data.length < N) return filas;
    }
  }
  // Lo escrito en la planilla de gastos se ve enseguida y se guarda en orden, de a uno.
  let cola = Promise.resolve(), pendientes = 0, version = 0;
  async function cargar() {
    let v;
    do { await cola; v = version; await leerTodo(() => v === version); } while (v !== version);
    await ajustarMontos();
  }
  // Los gastos por día, los alquileres, el sueldo y los ingresos en dólares se vuelven a calcular en cada
  // lectura, desde el mes en curso. Los meses cerrados quedan como estaban.
  const calculado = (itemId, m) => C.alquilerMes(S, itemId, m) || C.sueldoItem(S, itemId, m);
  async function ajustarMontos() {
    const actual = C.mesDe(C.hoy());
    const ms = Array.from({ length: MESES }, (_, i) => C.masMeses(actual, i));
    const filas = [...C.montosPorDia(S, ms), ...C.montosEnDolares(S, actual).filter((m) => !calculado(m.item_id, m.mes)), ...C.montosAlquiler(S, ms, actual), ...C.montosSueldo(S, ms, actual)];
    if (!filas.length) return;
    const claves = new Set(filas.map((x) => x.item_id + x.mes));
    S.montos = [...S.montos.filter((m) => !claves.has(m.item_id + m.mes)), ...filas];
    try { await ok(db.from('fin_montos').upsert(completos(filas))); } catch (e) { console.error(e); } // se reintenta en la próxima lectura
  }
  async function leerTodo(vale) {
    const claves = Object.keys(TABLAS);
    const [config, ...res] = await Promise.all([
      db.from('fin_config').select('*').single().then(({ data, error }) => { if (error) throw error; return data; }),
      ...claves.map((k) => todo(...TABLAS[k])),
    ]);
    const n = { config };
    claves.forEach((k, i) => { n[k] = res[i]; });
    if (vale()) S = n;
  }
  const ok = async (consulta) => {
    const { data, error } = await consulta;
    if (error) throw error;
    return data;
  };
  // Corre los cambios y vuelve a leer: la pantalla siempre muestra lo que quedó guardado.
  async function guardar(cambios, mensaje) {
    pila.length = 0; // deshacer solo vale para lo último hecho en la planilla
    try {
      await cambios();
      await cargar();
      pintar();
      if (mensaje) avisar(mensaje);
      registrarCierre();
      return true;
    } catch (e) {
      console.error(e);
      avisar('No se pudo guardar. Revisá la conexión y probá de nuevo.');
      try { await cargar(); pintar(); } catch (_) { /* sin red: queda lo que había */ }
      return false;
    }
  }
  // Guarda cómo está el mes en curso. Al empezar otro mes, lo último guardado queda como cierre.
  async function registrarCierre() {
    if (!S) return;
    registrarGastos();
    const t = C.totales(S, C.hoy()), m = C.mesDe(C.hoy());
    const previo = S.cierres.find((c) => c.mes === m);
    const fila = { mes: m, pesos: C.r2(t.pesosCierre), liquido_usd: C.r2(t.liquido), invertido_usd: C.r2(t.invertido),
      cotizacion: S.config.cotiz_usd || (previo && previo.cotizacion) || null };
    if (previo && Object.keys(fila).every((k) => previo[k] === fila[k])) return;
    try {
      await ok(db.from('fin_cierres').upsert(fila));
      if (!S) return;
      if (previo) Object.assign(previo, fila); else S.cierres.push({ comentario: '', ...fila });
    } catch (e) { console.error(e); }
  }
  // Guarda el detalle de gastos del mes en curso, y el de un mes cerrado si no se había guardado.
  let registro = Promise.resolve();
  function registrarGastos() {
    registro = registro.then(async () => {
      if (!S) return;
      const actual = C.mesDe(C.hoy()), subir = [], sobran = [];
      for (let m = C.DESDE_GASTOS; m <= actual; m = C.masMeses(m, 1)) {
        const previos = new Map(S.gastosMes.filter((g) => g.mes === m).map((g) => [g.clave, g]));
        if (m < actual && previos.size) continue;
        const filas = C.gastosMes(S, m);
        subir.push(...filas.filter((f) => { const p = previos.get(f.clave); return !p || Object.keys(f).some((k) => p[k] !== f[k]); }));
        const claves = new Set(filas.map((f) => f.clave));
        if (m === actual) sobran.push(...[...previos.keys()].filter((k) => !claves.has(k)));
      }
      if (subir.length) await ok(db.from('fin_gastos').upsert(subir));
      if (sobran.length) await ok(db.from('fin_gastos').delete().eq('mes', actual).in('clave', sobran));
      if (!S) return;
      const cambiada = new Set([...subir.map((f) => f.mes + f.clave), ...sobran.map((k) => actual + k)]);
      S.gastosMes = [...S.gastosMes.filter((g) => !cambiada.has(g.mes + g.clave)), ...subir];
    }).catch((e) => { console.error(e); });
  }
  const proximoOrden = (xs) => Math.max(0, ...xs.map((x) => x.orden)) + 1;

  // ---------- diálogos ----------
  const D = $('dialogo');
  // El teclado del celular tapa la página sin achicarla: la ventana se acomoda en lo que queda a la vista.
  const vista = window.visualViewport;
  function acomodar() {
    const teclado = D.open && vista.scale < 1.05 && window.innerHeight - vista.height > 120;
    D.style.margin = teclado ? `${vista.offsetTop + 8}px auto auto` : '';
    D.style.maxHeight = teclado ? `${vista.height - 16}px` : '';
    if (teclado && D.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
  }
  if (vista) ['resize', 'scroll'].forEach((t) => vista.addEventListener(t, acomodar));
  let alCerrar = null; // para volver a la ventana anterior
  D.addEventListener('close', () => { if (D.open || !alCerrar) return; const f = alCerrar; alCerrar = null; if (S) f(); });
  function dialogo(titulo, campos, { guardar: alGuardar, borrar, textoGuardar = 'Guardar' }) {
    const error = h('p', { class: 'error', role: 'alert' });
    const botones = [], equis = h('button', { type: 'button', class: 'equis', 'aria-label': 'Cerrar', onclick: () => D.close() }, icono('cerrar'));
    const trabar = (si) => [equis, ...botones].forEach((b) => { b.disabled = si; });
    const correr = async (fn) => {
      error.textContent = '';
      trabar(true);
      try { if (await fn() !== false) D.close(); }
      catch (e) { error.textContent = e.message; }
      finally { trabar(false); }
    };
    if (borrar) {
      let seguro = !borrar.confirmar;
      const b = h('button', { type: 'button', class: 'boton peligro' }, borrar.texto || 'Borrar');
      b.addEventListener('click', () => {
        if (!seguro) { seguro = true; b.textContent = borrar.confirmar; return; }
        correr(borrar.hacer);
      });
      botones.push(b);
    }
    botones.push(h('button', { type: 'button', class: 'boton', onclick: () => D.close() }, alGuardar ? 'Cancelar' : 'Cerrar'));
    if (alGuardar) botones.push(h('button', { type: 'submit', class: 'boton principal' }, textoGuardar));
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); if (alGuardar) correr(alGuardar); } },
      h('div', { class: 'encabezado' }, h('h2', {}, titulo), equis), campos, error, h('div', { class: 'pie' }, botones));
    D.replaceChildren(form);
    D.showModal();
    const primero = !form.querySelector('.dias') && form.querySelector('input:not([type=checkbox])'); // la lista de días no abre el teclado
    if (primero) { primero.focus(); primero.select(); }
  }
  const campo = (texto, input) => h('label', {}, texto, input);
  const tilde = (texto, input) => h('label', { class: 'tilde' }, input, h('span', {}, texto));
  const inMonto = (v, extra) => h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'monto', value: editable(v), ...extra });
  const inTexto = (v, extra) => h('input', { type: 'text', autocomplete: 'off', value: v || '', maxlength: '80', ...extra });
  const inTilde = (v, extra) => h('input', { type: 'checkbox', checked: !!v, ...extra });
  const inOpciones = (ops, v) => {
    const s = h('select', {}, ops.map(([val, t]) => h('option', { value: val }, t)));
    s.value = v;
    return s;
  };
  const inDia = (v) => h('input', { type: 'number', min: '1', max: '31', step: '1', inputmode: 'numeric', placeholder: 'Sin aviso', value: v || '' });
  const diaSemana = (f) => fechaMes(f, { weekday: 'long' }) + ' ' + Number(f.slice(8)) + '/' + Number(f.slice(5, 7));
  const venceEn = (x, m) => (x.vence_dia ? 'Vence el ' + diaSemana(C.vencimiento(S, x.vence_dia, m)) : null);
  // Debajo del día elegido, cuándo cae el próximo y cuándo llega el aviso.
  function notaVence(input) {
    const nota = h('p', { class: 'chico suave' });
    const ver = () => {
      const n = Number(input.value), actual = C.mesDe(C.hoy()), regla = 'Si cae en fin de semana o feriado, pasa al día hábil siguiente.';
      if (!(n >= 1 && n <= 31 && Number.isInteger(n))) { nota.textContent = regla; return; }
      const f = [C.masMeses(actual, -1), actual, C.masMeses(actual, 1)].map((m) => C.vencimiento(S, n, m)).find((x) => x >= C.hoy());
      nota.textContent = `${regla} El próximo es el ${diaSemana(f)}, con aviso el ${diaSemana(C.habilAnterior(S, f))} y ese mismo día.`;
    };
    input.addEventListener('input', ver);
    ver();
    return nota;
  }
  const leerDia = (input) => {
    if (input.value === '' && !input.validity.badInput) return null;
    if (!input.validity.valid) throw new Error('El día de vencimiento va de 1 a 31.');
    return Number(input.value);
  };
  const inColor = (v) => inOpciones(COLORES.map((c) => [c, c[0].toUpperCase() + c.slice(1)]), v);
  function leer(input, { vacio = null, min } = {}) {
    const n = C.leerNumero(input.value);
    if (Number.isNaN(n)) throw new Error('Ese número no se entiende. Escribilo como 1.234,56.');
    if (n == null) return vacio;
    if (min != null && n < min) throw new Error('El número tiene que ser ' + min + ' o más.');
    return n;
  }
  function leerNombre(input) {
    const t = input.value.trim();
    if (!t) throw new Error('Falta el nombre.');
    return t;
  }
  // Subir o bajar una fila dentro de su grupo, salteando las que no se ven
  function botonesOrden(tabla, fila, hermanos, seVe = () => true) {
    const lista = [...hermanos].sort(porOrden);
    const visibles = lista.filter((x) => x.id === fila.id || seVe(x));
    const i = visibles.findIndex((x) => x.id === fila.id);
    const mover = async (d) => {
      const nueva = lista.filter((x) => x.id !== fila.id);
      nueva.splice(nueva.indexOf(visibles[i + d]) + (d > 0 ? 1 : 0), 0, fila);
      const cambian = nueva.map((x, k) => [x, k + 1]).filter(([x, k]) => x.orden !== k);
      if (await guardar(() => Promise.all(cambian.map(([x, k]) => ok(db.from(tabla).update({ orden: k }).eq('id', x.id)))))) D.close();
    };
    return h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'boton', disabled: i <= 0, onclick: () => mover(-1) }, 'Subir'),
      h('button', { type: 'button', class: 'boton', disabled: i >= visibles.length - 1, onclick: () => mover(1) }, 'Bajar'));
  }

  // ---------- pesos y dólares ----------
  function entradaDirecta(valor, etiqueta, alCambiar) {
    const i = inMonto(valor, { 'aria-label': etiqueta });
    const antes = i.value;
    i.addEventListener('focus', () => i.select());
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') i.blur(); });
    i.addEventListener('change', () => {
      const n = C.leerNumero(i.value);
      if (Number.isNaN(n)) { avisar('Ese número no se entiende. Escribilo como 1.234,56.'); i.value = antes; return; }
      alCambiar(n || 0);
    });
    return i;
  }
  const cambiarCuenta = (c, cambio) => guardar(() => ok(db.from('fin_cuentas').update(cambio).eq('id', c.id)), 'Guardado');

  // Fondos donde cada cuenta pone la plata, con el nombre que usa la Cámara de Fondos.
  const FONDOS = [['Fima Premium - Clase A', 'FIMA Premium, de Galicia'], ['Mercado Fondo - Clase A', 'Mercado Fondo, de Mercado Pago'], ['Delta Pesos - Clase X', 'Delta Pesos, de Personal Pay']];
  const TNA_ESTIMADA = 18;
  const pctTna = (n) => nf2.format(n) + ' %';
  function editarCuenta(c, seccion) {
    const nombre = inTexto(c && c.nombre);
    const enPesos = seccion === 'pesos';
    const otros = c && c.suma_fima ? inMonto(c.monto) : null;
    const resta = inTilde(c && c.resta), teorico = inTilde(c ? c.en_teorico : true), sumaFima = inTilde(c && c.suma_fima), adelanta = inTilde(c && c.adelanta);
    const rinde = inOpciones([['', 'No rinde'], ...FONDOS.map(([f, t]) => [f, 'Tasa de ' + t]), ['mano', 'Tasa que escribo yo']], !c || c.tna == null ? '' : c.fondo || 'mano');
    const tna = inMonto(c && c.tna != null ? c.tna : TNA_ESTIMADA), campoTna = campo('TNA, en %', tna);
    const tildeAdelanta = tilde('El primer día no hábil ya suma lo de todo el fin de semana o feriado', adelanta);
    const verTna = () => { campoTna.hidden = rinde.value !== 'mano'; tildeAdelanta.hidden = !rinde.value; };
    rinde.addEventListener('change', verTna);
    verTna();
    dialogo(c ? 'Editar ' + c.nombre : 'Agregar', [
      campo('Nombre', nombre),
      otros && campo('Otros rendimientos, además de los calculados', otros),
      enPesos && tilde('Es una deuda: resta del total', resta),
      enPesos && tilde('Cuenta en el total teórico en dólares', teorico),
      enPesos && !(c && c.suma_fima) && [campo('Rendimiento', rinde), campoTna, tildeAdelanta],
      enPesos && tilde('Sumarle el rendimiento esperado de las otras cuentas', sumaFima),
      c && botonesOrden('fin_cuentas', c, S.cuentas.filter((x) => x.seccion === seccion)),
    ], {
      guardar: () => {
        const fila = { nombre: leerNombre(nombre) };
        if (enPesos) Object.assign(fila, { resta: resta.checked, en_teorico: teorico.checked, suma_fima: sumaFima.checked, adelanta: adelanta.checked,
          tna: !rinde.value ? null : rinde.value === 'mano' ? leer(tna, { vacio: 0, min: 0 }) : (c && c.tna) ?? TNA_ESTIMADA,
          fondo: rinde.value && rinde.value !== 'mano' ? rinde.value : null });
        if (fila.tna > 1000) throw new Error('Esa tasa es demasiado alta.');
        if (otros) fila.monto = leer(otros, { vacio: 0 });
        const cambiaFondo = fila.fondo && fila.fondo !== (c && c.fondo);
        return guardar(() => ok(c ? db.from('fin_cuentas').update(fila).eq('id', c.id)
          : db.from('fin_cuentas').insert({ ...fila, seccion, orden: proximoOrden(S.cuentas.filter((x) => x.seccion === seccion)) })))
          .then((bien) => { if (bien && cambiaFondo) traerTasas(); return bien; });
      },
      borrar: c && { confirmar: 'Confirmar borrado', hacer: () => guardar(() => ok(db.from('fin_cuentas').delete().eq('id', c.id))) },
    });
  }

  // La tasa de cada fondo sale del valor de cuotaparte que publica la Cámara de Fondos. Se
  // consulta al entrar y queda guardada: si no responde, se usa la última.
  let tasas = null; // null: consultando; false: falló; si no, la fecha del dato de cada fondo
  async function traerTasas() {
    if (!S || !S.cuentas.some((c) => c.fondo)) return;
    try {
      const traer = async (cual) => {
        const r = await fetch('https://api.argentinadatos.com/v1/finanzas/fci/mercadoDinero/' + cual, { credentials: 'omit' });
        if (!r.ok) throw new Error('tasas HTTP ' + r.status);
        return r.json();
      };
      const [ultimos, previos] = await Promise.all([traer('ultimo'), traer('penultimo')]);
      if (!S) return;
      const leidas = new Map(FONDOS.map(([f]) => [f, C.tasaFondo(ultimos, previos, f, C.hoy())]).filter(([, t]) => t));
      tasas = new Map([...leidas].map(([f, t]) => [f, t.fecha]));
      const cambian = S.cuentas.filter((c) => c.fondo && leidas.has(c.fondo) && leidas.get(c.fondo).tna !== c.tna);
      if (cambian.length) {
        await guardar(async () => { for (const c of cambian) await ok(db.from('fin_cuentas').update({ tna: leidas.get(c.fondo).tna }).eq('id', c.id).eq('fondo', c.fondo)); });
        return;
      }
    } catch (e) { console.error(e); tasas = false; }
    pintar();
  }
  const mesRinde = () => fechaMes(C.mesRendimiento(S, C.hoy()), { month: 'long' });
  function verRendimientos(suma) {
    const filas = C.rendimientos(S, C.hoy()), resta = filas.reduce((a, f) => a + f.bruto - f.monto, 0);
    const gastos = C.pagosPendientes(S, C.hoy(), C.mesRendimiento(S, C.hoy())).reduce((a, x) => a + x.monto, 0);
    const abrir = (c) => { D.close(); editarCuenta(c, 'pesos'); alCerrar = () => verRendimientos(suma); };
    const origen = (c) => (!c.fondo ? 'a mano' : tasas && tasas.has(c.fondo) ? 'dato del ' + dia(tasas.get(c.fondo)).slice(0, 5) : 'última guardada');
    dialogo('Rendimiento esperado', [
      h('p', {}, h('strong', {}, pesos2(C.rendimientoEsperado(S, C.hoy()))), h('span', { class: 'suave' }, ` que falta acreditar hasta fin de ${mesRinde()}`)),
      h('table', { class: 'detalle-gastos rendimientos' },
        h('thead', {}, h('tr', {}, ['Cuenta', 'TNA', 'Días', 'Rinde'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, filas.map((f) => h('tr', {},
          h('th', { scope: 'row' }, h('button', { type: 'button', onclick: () => abrir(f.cuenta) }, h('span', {}, f.cuenta.nombre, h('br'), h('span', { class: 'chico suave' }, origen(f.cuenta))))),
          h('td', {}, pctTna(f.cuenta.tna)), h('td', {}, String(f.dias)), h('td', {}, pesos2(f.bruto))))),
        resta > 0 && h('tfoot', {}, h('tr', {}, h('th', { scope: 'row', colspan: 3 }, 'Gastos por pagar'), h('td', {}, '−' + pesos2(resta))))),
      gastos > 0 && h('p', { class: 'chico suave' }, `Hay ${pesos(gastos)} en gastos y tarjetas sin pagar, que dejan de rendir desde su vencimiento. Los que no tienen día se reparten en partes iguales en el mes. Salen de la cuenta con más saldo.`),
      h('p', { class: 'chico suave' }, 'Son los días que todavía no están en tu saldo, con fines de semana y feriados. Desde el último día hábil del mes se cuenta también el mes siguiente. La tasa sale del último valor publicado de cada fondo. Tocá una cuenta para cambiarla o escribirla vos.'),
      h('button', { type: 'button', class: 'boton liso', onclick: () => abrir(suma) }, 'Editar esta fila'),
    ], {});
  }
  function listaCuentas(seccion) {
    const conEuros = seccion === 'usd_liquido', enPesos = seccion === 'pesos';
    const cuentas = S.cuentas.filter((c) => c.seccion === seccion).sort(porOrden);
    const suma = cuentas.reduce((a, c) => a + (c.resta ? 0 : Math.max(0, c.monto)), 0);
    const nota = (c) => (c.resta ? 'Se resta del total' : c.tna != null ? `Rinde ${nf(1).format(c.tna)} % anual` : null);
    const fila = (c) => {
      const f = c.suma_fima ? C.rendimientoEsperado(S, C.hoy()) : 0;
      const bajo = c.suma_fima ? `Hasta fin de ${mesRinde()}${c.monto ? `: ${pesos(f)}, más ${pesos(c.monto)} de otros` : ''}` : enPesos && nota(c);
      return h('div', { class: 'cuenta' + (conEuros ? ' dos' : '') },
        h('button', { type: 'button', class: 'nombre', onclick: () => editarCuenta(c, seccion) }, c.nombre, bajo && h('small', {}, bajo)),
        // El rendimiento se calcula solo, y al tocarlo se ve de qué cuentas sale.
        c.suma_fima
          ? h('button', { type: 'button', class: 'calculado num', 'aria-label': `${c.nombre}: ${pesos(c.monto + f)}. Ver detalle`, onclick: () => verRendimientos(c) }, (c.monto + f > 0 ? '+' : '') + num(c.monto + f))
          : h('div', { class: 'saldo-cuenta' }, entradaDirecta(c.monto, c.nombre, (n) => cambiarCuenta(c, { monto: n })),
            enPesos && !c.resta && c.monto > 0 && barra(c.monto / suma)),
        conEuros && entradaDirecta(c.monto_eur, c.nombre + ' en euros', (n) => cambiarCuenta(c, { monto_eur: n })));
    };
    const enCero = (c) => !c.monto && !c.monto_eur && !c.suma_fima;
    return [
      conEuros && h('div', { class: 'cuenta dos titulos' }, h('span'), h('span', {}, 'US$'), h('span', {}, 'Euros')),
      cuentas.filter((c) => !enCero(c)).map(fila),
      plegados(seccion, 'en cero', cuentas.filter(enCero), fila),
    ];
  }
  const nuevaCuenta = (seccion, etiqueta) => botonMas('Cuenta', etiqueta, () => editarCuenta(null, seccion));

  function vistaPesos() {
    const t = C.totales(S, C.hoy());
    return [
      portada({ clave: 'pesos', titulo: 'Total en pesos', valor: t.pesos, detalle: S.config.cotiz_usd > 0 && `Equivale a u$s ${num(t.pesos / S.config.cotiz_usd)}` }),
      h('section', { class: 'angosto' }, titulo2('Dónde está', nuevaCuenta('pesos', 'Agregar cuenta en pesos')), listaCuentas('pesos')),
    ];
  }

  // Cotización del BNA (billetes, compra y venta). Se consulta al entrar y queda guardada: si el
  // banco no responde se usa la última, y ahí se puede corregir a mano.
  let bna = null; // null: consultando; false: falló; si no, { usd, eur, usdCompra, eurCompra, fecha, hora }
  async function traerCotizacion() {
    try {
      const { data, error } = await db.functions.invoke('fin-cotizacion');
      if (error) throw error;
      if (![data.usd, data.eur, data.usdCompra, data.eurCompra].every((n) => n > 0)) throw new Error('cotización inválida');
      bna = data;
    } catch (e) { console.error(e); bna = false; }
    if (!S) return;
    const nueva = bna && { cotiz_usd: bna.usd, cotiz_eur: bna.eur, cotiz_usd_compra: bna.usdCompra, cotiz_eur_compra: bna.eurCompra };
    if (nueva && Object.keys(nueva).some((k) => S.config[k] !== nueva[k])) {
      await guardar(() => ok(db.from('fin_config').update(nueva).eq('id', true)));
    } else { pintar(); registrarCierre(); }
  }

  function vistaDolares() {
    const t = C.totales(S, C.hoy());
    const cot = (clave, texto) => (bna !== false ? h('div', {}, h('p', { class: 'chico suave' }, texto), h('p', { class: 'num' }, pesos2(S.config[clave]))) : campo(texto, entradaDirecta(S.config[clave], texto, (n) => {
      if (n < 0) { avisar('La cotización no puede ser negativa.'); pintar(); return; }
      guardar(() => ok(db.from('fin_config').update({ [clave]: n }).eq('id', true)), 'Guardado');
    })));
    const par = (a, b, fuerte) => [h('span', { class: fuerte ? 'fuerte' : '' }, a), h('span', { class: fuerte ? 'fuerte' : '' }, b)];
    return [
      portada({ clave: 'dolares', titulo: 'Total en dólares', simbolo: 'u$s', valor: t.total, detalle: `Con tus pesos llegarías a u$s ${num(t.teorico)}` }),
      h('section', { class: 'columnas' },
        h('div', {}, !ocultos.has('dolares') && partes([['Líquido', t.liquido], ['Invertido', t.invertido]]),
          titulo2('Líquido', nuevaCuenta('usd_liquido', 'Agregar cuenta líquida')), listaCuentas('usd_liquido'),
          titulo2('Invertido', nuevaCuenta('usd_invertido', 'Agregar cuenta invertida')), listaCuentas('usd_invertido')),
        h('div', {},
          h('div', { class: 'cotizacion' }, h('h2', {}, 'Banco Nación'),
            h('div', { class: 'mitades' }, cot('cotiz_usd_compra', 'Dólar, compra'), cot('cotiz_usd', 'Dólar, venta'), cot('cotiz_eur_compra', 'Euro, compra'), cot('cotiz_eur', 'Euro, venta')),
            h('p', { class: 'chico suave' }, bna ? `Billetes, ${dia(bna.fecha)}${bna.hora ? ' a las ' + bna.hora : ''}.`
              : bna === false ? 'No se pudo consultar el BNA. Son los últimos valores guardados; podés corregirlos.' : 'Consultando el BNA…',
              ' De dólares a pesos se usa compra; de pesos a dólares, venta.')),
          titulo2('En detalle'),
          h('div', { class: 'renglones' },
            par('Líquido en dólares', usd(t.liquidoUsd)),
            t.euros ? par('Líquido con euros', usd(t.liquido)) : [],
            par('Líquido en pesos', pesos(t.liquidoPesos)),
            par('Invertido', usd(t.invertido)),
            par('Parte invertida', nf2.format(t.pctInvertido * 100) + ' %'),
            par('Total', usd(t.total), true),
            par('Total en pesos', pesos(t.totalPesos), true),
            par('Poder de compra de los pesos', usd(t.poder)),
            par('Total teórico', usd(t.teorico), true),
            par('Total teórico en pesos', pesos(t.teoricoPesos), true)))),
    ];
  }

  // ---------- meses: controles comunes ----------
  const selectorMes = () => h('div', { class: 'selector-mes' },
    h('button', { type: 'button', class: 'flecha', 'aria-label': 'Mes anterior', onclick: () => { mes = C.masMeses(mes, -1); pintar(); } }, icono('izq')),
    h('strong', {}, mesLargo(mes)),
    h('button', { type: 'button', class: 'flecha', 'aria-label': 'Mes siguiente', onclick: () => { mes = C.masMeses(mes, 1); pintar(); } }, icono('der')));
  const selectorModo = () => h('div', { class: 'modo', role: 'group', 'aria-label': 'Forma de ver' },
    [['mes', 'Un mes'], ['planilla', 'Planilla']].map(([v, t]) => h('button', {
      type: 'button', 'aria-pressed': String(modo === v),
      onclick: () => { modo = v; localStorage.setItem('finanzas-modo', v); pintar(); },
    }, t)));
  const MESES = 24; // lo que muestran las planillas y alcanza la proyección por IPC
  const mesesPlanilla = () => Array.from({ length: MESES }, (_, i) => C.masMeses(mes, i));
  const punto = (color) => h('span', { class: 'punto c-' + color });

  // ---------- gastos previstos ----------
  // Planilla como en Excel: seleccionar, escribir, copiar, pegar, borrar y deshacer.
  const pila = [];      // para deshacer: por cada cambio, las celdas tocadas y su fila anterior
  let planilla = null;  // lo que está en pantalla: { items, ms, celdas }
  let sel = null;       // { ancla, foco }, cada una { id, mes }
  let editor = null;    // la celda que se está escribiendo
  const lugar = (p) => ({ f: planilla.items.findIndex((i) => i.id === p.id), c: planilla.ms.indexOf(p.mes) });
  const celda = (f, c) => ({ id: planilla.items[f].id, mes: planilla.ms[c] });
  const limitar = (n, max) => Math.max(0, Math.min(max, n));
  function rango() {
    if (!planilla || !sel) return null;
    const a = lugar(sel.ancla), b = lugar(sel.foco);
    if (Math.min(a.f, a.c, b.f, b.c) < 0) return null;
    return { f1: Math.min(a.f, b.f), f2: Math.max(a.f, b.f), c1: Math.min(a.c, b.c), c2: Math.max(a.c, b.c), foco: b, ancla: a };
  }
  function marcarSeleccion(enfocar) {
    if (!planilla) return;
    const r = rango();
    planilla.celdas.forEach((fila, f) => fila.forEach((b, c) => {
      const dentro = !!r && f >= r.f1 && f <= r.f2 && c >= r.c1 && c <= r.c2;
      b.classList.toggle('sel', dentro);
      b.classList.toggle('ancla', !!r && f === r.ancla.f && c === r.ancla.c);
      b.tabIndex = (r ? f === r.foco.f && c === r.foco.c : !f && !c) ? 0 : -1;
    }));
    planilla.detalle.disabled = !r;
    planilla.deshacer.disabled = !pila.length;
    if (r && enfocar) {
      const b = planilla.celdas[r.foco.f][r.foco.c];
      b.focus({ preventScroll: true });
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  function seleccionar(f, c, extender) {
    const p = celda(limitar(f, planilla.items.length - 1), limitar(c, planilla.ms.length - 1));
    sel = { ancla: extender && rango() ? sel.ancla : p, foco: p };
    marcarSeleccion(true);
  }

  // Aplica en pantalla y manda a guardar. Si algo falla, se vuelve a leer lo que quedó en la base.
  let fallo = false;
  function aplicarMontos(filas, borrar) {
    const clave = (x) => x.item_id + '|' + x.mes, fuera = new Set([...filas, ...borrar].map(clave));
    S.montos = [...S.montos.filter((m) => !fuera.has(clave(m))), ...filas];
    version++;
    pendientes++;
    const porMes = new Map();
    borrar.forEach((x) => porMes.set(x.mes, [...(porMes.get(x.mes) || []), x.item_id]));
    cola = cola.then(async () => {
      if (filas.length) await ok(db.from('fin_montos').upsert(completos(filas)));
      for (const [m, ids] of porMes) await ok(db.from('fin_montos').delete().eq('mes', m).in('item_id', ids));
    }).catch((e) => { console.error(e); fallo = true; });
    cola.then(async () => {
      if (--pendientes) return;
      if (!fallo) { registrarGastos(); return; }
      fallo = false;
      pila.length = 0;
      avisar('No se pudo guardar todo. Revisá la conexión y lo que quedó en la planilla.');
      try { if (S) { await cargar(); pintar(); } } catch (e) { console.error(e); }
    });
    pintar();
  }
  function escribir(cambios) {
    const { filas, borrar } = C.cambiosPlanilla(S.montos, S.config.ipc_mensual, cambios, S.items, C.mesDe(C.hoy()));
    return anotar(filas, borrar);
  }
  // Vaciar un gasto del mes en curso es haberlo pagado: sale del saldo, queda registrado como
  // gasto del mes y lo proyectado no cambia. Para borrar el monto está el clic derecho.
  function vaciarCeldas(cambios) {
    const actual = C.mesDe(C.hoy()), pagos = [], resto = [];
    cambios.forEach((x) => {
      const m = montoDe(x.item_id, x.mes), i = S.items.find((y) => y.id === x.item_id);
      if (m && m.monto && x.mes === actual && i.tipo === 'gasto' && !i.de_a_poco) pagos.push({ ...m, hecho: true }); else resto.push(x);
    });
    const { filas, borrar } = C.cambiosPlanilla(S.montos, S.config.ipc_mensual, resto, S.items, actual);
    if (anotar([...filas, ...pagos.filter((x) => !montoDe(x.item_id, x.mes).hecho)], borrar) && pagos.length) {
      avisar('Marcado como pagado. Si querías borrar el monto, usá el clic derecho.');
    }
  }
  // Guarda un cambio de la planilla y lo deja listo para deshacer.
  function anotar(filas, borrar) {
    const suelto = (x) => !C.porDiaDe(S, x.item_id), antes = filas.length + borrar.length;
    filas = filas.filter(suelto);
    borrar = borrar.filter(suelto);
    if (filas.length + borrar.length < antes) avisar(`${S.items.find((i) => C.porDiaDe(S, i.id)).nombre} se calcula por día: tocá su monto para cambiarlo.`);
    // El monto de un alquiler o del sueldo se calcula; marcarlo como cobrado sí se puede.
    const delContrato = (x) => { const m = montoDe(x.item_id, x.mes); return calculado(x.item_id, x.mes) && (!m || x.monto !== m.monto || x.base_mes !== m.base_mes); };
    if ([...filas, ...borrar].some(delContrato)) {
      filas = filas.filter((x) => !delContrato(x));
      borrar = borrar.filter((x) => !delContrato(x));
      avisar('Ese ingreso se calcula solo: tocá su monto para cambiarlo.');
    }
    if (!filas.length && !borrar.length) return false;
    pila.push([...filas, ...borrar].map((x) => ({ item_id: x.item_id, mes: x.mes, fila: montoDe(x.item_id, x.mes) })));
    if (pila.length > 30) pila.shift();
    aplicarMontos(filas, borrar);
    return true;
  }
  function deshacer() {
    const antes = pila.pop();
    if (!antes) return;
    aplicarMontos(antes.filter((x) => x.fila).map((x) => x.fila), antes.filter((x) => !x.fila));
    avisar('Deshecho');
  }
  window.addEventListener('beforeunload', (e) => { if (pendientes) e.preventDefault(); });

  function editarCelda(texto) {
    const r = rango();
    if (!r) return;
    const { f, c } = r.foco, p = celda(f, c), boton = planilla.celdas[f][c], x = montoDe(p.id, p.mes);
    if (C.porDiaDe(S, p.id) || calculado(p.id, p.mes) || (x && x.monto_usd != null)) { editarMonto(planilla.items[f], p.mes); return; }
    sel = { ancla: p, foco: p };
    marcarSeleccion(false);
    const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'celda-editor', 'aria-label': `${planilla.items[f].nombre}, ${mesLargo(p.mes)}` });
    i.value = texto == null ? editable(x && cuenta(planilla.items[f], x)) : texto;
    // Devuelve false si lo escrito no es un número y hay que seguir en la celda.
    const cerrar = (guardarlo, df, dc, insistir) => {
      if (editor !== cerrar) return true;
      const n = guardarlo ? C.leerNumero(i.value) : null;
      const mal = guardarlo && (Number.isNaN(n) || Math.abs(n) >= 1e13);
      if (mal) avisar('Ese número no se entiende. Escribilo como 1.234,56.');
      if (mal && insistir) return false;
      editor = null;
      i.replaceWith(boton);
      if (df || dc) seleccionar(f + df, c + dc); else marcarSeleccion(insistir);
      if (guardarlo && !mal) {
        if (n) escribir([{ item_id: p.id, mes: p.mes, monto: C.r2(n) }]);
        else if (n == null || (x && x.monto && p.mes === C.mesDe(C.hoy()))) vaciarCeldas([{ item_id: p.id, mes: p.mes, monto: null }]);
        else escribir([{ item_id: p.id, mes: p.mes, monto: 0 }]);
      }
      if (pintarDespues) pintar();
      return true;
    };
    editor = cerrar;
    i.addEventListener('blur', () => cerrar(true, 0, 0, false));
    i.addEventListener('keydown', (e) => {
      e.stopPropagation();
      const mover = { Enter: [e.shiftKey ? -1 : 1, 0], Tab: [0, e.shiftKey ? -1 : 1],
        ...(texto == null ? {} : { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }) }[e.key];
      if (mover) { e.preventDefault(); cerrar(true, ...mover, true); }
      else if (e.key === 'Escape') { e.preventDefault(); cerrar(false, 0, 0, true); }
    });
    boton.replaceWith(i);
    i.focus();
    if (texto == null) i.select();
  }
  function vaciarSeleccion(borrarlos) {
    const r = rango(), cambios = [];
    if (!r) return;
    for (let f = r.f1; f <= r.f2; f++) for (let c = r.c1; c <= r.c2; c++) { const p = celda(f, c); cambios.push({ item_id: p.id, mes: p.mes, monto: null }); }
    if (!borrarlos) { vaciarCeldas(cambios); return; }
    const { filas, borrar } = C.cambiosPlanilla(S.montos, S.config.ipc_mensual, cambios);
    anotar(filas, borrar);
  }
  function pegar(texto) {
    const r = rango();
    if (!r || !texto) return;
    let datos;
    try { datos = C.leerPegado(texto); } catch (e) { avisar(`No se pegó nada: ${e.message}. Copiá solo las celdas con montos.`); return; }
    const alto = datos.length, ancho = Math.max(...datos.map((x) => x.length));
    // Si lo seleccionado es un múltiplo de lo copiado, se repite hasta llenarlo.
    const veces = (hay, trae) => (hay % trae ? trae : hay);
    const filas = veces(r.f2 - r.f1 + 1, alto), columnas = veces(r.c2 - r.c1 + 1, ancho);
    const cambios = [];
    let afuera = 0;
    for (let i = 0; i < filas; i++) for (let j = 0; j < columnas; j++) {
      const monto = datos[i % alto][j % ancho];
      if (monto === undefined) continue;
      const f = r.f1 + i, c = r.c1 + j;
      if (f >= planilla.items.length || c >= planilla.ms.length) { if (monto != null) afuera++; continue; }
      const p = celda(f, c);
      cambios.push({ item_id: p.id, mes: p.mes, monto });
    }
    sel = { ancla: celda(r.f1, r.c1), foco: celda(limitar(r.f1 + filas - 1, planilla.items.length - 1), limitar(r.c1 + columnas - 1, planilla.ms.length - 1)) };
    if (!escribir(cambios)) marcarSeleccion(true);
    if (afuera) avisar(`${afuera === 1 ? 'Un monto quedó' : afuera + ' montos quedaron'} afuera de la planilla y no se ${afuera === 1 ? 'pegó' : 'pegaron'}.`);
  }
  // Clic derecho: lo más usado, para todas las filas elegidas. De cada fila se toma el
  // primer mes elegido que tenga monto.
  function basesElegidas() {
    const r = rango(), bases = [];
    for (let f = r.f1; f <= r.f2; f++) {
      const m = planilla.ms.slice(r.c1, r.c2 + 1).find((x) => montoDe(planilla.items[f].id, x));
      if (m) bases.push(montoDe(planilla.items[f].id, m));
    }
    return bases;
  }
  const hijosDe = (b) => S.montos.filter((x) => x.item_id === b.item_id && x.base_mes === b.mes);
  function proyectarElegidas() {
    const hechas = basesElegidas().map((b) => C.proyeccion(S.montos, S.config.ipc_mensual, b, MESES));
    const salteados = hechas.reduce((a, x) => a + x.salteados, 0);
    if (anotar(hechas.flatMap((x) => x.filas), [])) {
      avisar(salteados ? `Proyectado. ${salteados === 1 ? 'Un mes ya cargado quedó' : salteados + ' meses ya cargados quedaron'} como estaba${salteados === 1 ? '' : 'n'}.` : 'Proyectado');
    }
  }
  function quitarProyeccion() {
    const hijos = basesElegidas().flatMap(hijosDe);
    if (anotar(hijos.filter((x) => x.hecho).map((x) => ({ ...x, base_mes: null })), hijos.filter((x) => !x.hecho))) avisar('Proyección quitada');
  }
  let cerrarMenu = () => {};
  function menuPlanilla(e) {
    const p = posicionDe(e.target);
    if (!p || punteroTactil) return;
    e.preventDefault();
    cerrarMenu();
    if (editor) editor(true, 0, 0, false);
    const r = rango();
    if (!r || p[0] < r.f1 || p[0] > r.f2 || p[1] < r.c1 || p[1] > r.c2) seleccionar(...p); else marcarSeleccion(true);
    const bases = basesElegidas(), actual = C.mesDe(C.hoy());
    const pagables = bases.filter((b) => marcable(S.items.find((i) => i.id === b.item_id), b.mes)), pagados = pagables.length > 0 && pagables.every((b) => b.hecho);
    const opcion = (texto, hacer, activa = true) => h('button', { type: 'button', role: 'menuitem', disabled: !activa, onclick: () => { cerrarMenu(); hacer(); } }, texto);
    const foco = celda(rango().foco.f, rango().foco.c), item = planilla.items[rango().foco.f];
    const menu = h('div', { class: 'menu', role: 'menu', 'aria-label': 'Opciones de la celda' },
      opcion(`Proyectar por IPC (${nfEdit.format(S.config.ipc_mensual)} %) a ${MESES} meses`, proyectarElegidas, bases.length > 0),
      bases.some((b) => hijosDe(b).length) && opcion('Quitar la proyección', quitarProyeccion),
      pagables.length > 0 && opcion(pagados ? 'Desmarcar como hecho' : 'Marcar como pagado o cobrado', () => anotar(pagables.map((b) => ({ ...b, hecho: !pagados })), [])),
      opcion('Borrar el monto', () => vaciarSeleccion(true), bases.length > 0),
      opcion(vaDeAPoco(item, foco.mes) ? 'Anotar un gasto…' : 'Más opciones…', () => editarMonto(item, foco.mes)));
    const afuera = (ev) => { if (!menu.contains(ev.target)) cerrarMenu(); };
    cerrarMenu = () => {
      cerrarMenu = () => {};
      menu.remove();
      document.removeEventListener('pointerdown', afuera, true);
      document.removeEventListener('scroll', afuera, true);
      marcarSeleccion(true);
    };
    menu.addEventListener('contextmenu', (ev) => ev.preventDefault());
    menu.addEventListener('keydown', (ev) => {
      const ops = [...menu.querySelectorAll('button:not(:disabled)')], d = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
      if (d) ops[(ops.indexOf(document.activeElement) + d + ops.length) % ops.length].focus();
      else if (ev.key === 'Escape' || ev.key === 'Tab') cerrarMenu();
      else return;
      ev.preventDefault();
    });
    document.body.append(menu);
    // Con el teclado no hay puntero: se abre debajo de la celda.
    const b = planilla.celdas[rango().foco.f][rango().foco.c].getBoundingClientRect();
    const x = e.clientX || b.left, y = e.clientY || b.bottom;
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8)) + 'px';
    (menu.querySelector('button:not(:disabled)') || menu).focus({ preventScroll: true });
    document.addEventListener('pointerdown', afuera, true);
    document.addEventListener('scroll', afuera, true);
  }
  const enPlanilla = (e) => !!planilla && !editor && !!e && !!e.closest && !!e.closest('.planilla td');
  const copiar = (e) => {
    const r = enPlanilla(document.activeElement) && rango();
    if (!r) return false;
    const filas = [];
    for (let f = r.f1; f <= r.f2; f++) {
      filas.push(planilla.ms.slice(r.c1, r.c2 + 1).map((m) => { const x = montoDe(planilla.items[f].id, m); return x ? String(cuenta(planilla.items[f], x)).replace('.', ',') : ''; }).join('\t'));
    }
    e.preventDefault();
    e.clipboardData.setData('text/plain', filas.join('\n'));
    return true;
  };
  document.addEventListener('copy', copiar);
  document.addEventListener('cut', (e) => { if (copiar(e)) vaciarSeleccion(true); });
  document.addEventListener('paste', (e) => {
    if (!enPlanilla(document.activeElement) || !rango()) return;
    e.preventDefault();
    pegar(e.clipboardData.getData('text/plain'));
  });
  function teclaPlanilla(e) {
    if (!enPlanilla(e.target)) return;
    if (!rango()) { const i = planilla.celdas.findIndex((x) => x.includes(e.target)); sel = { ancla: celda(i, planilla.celdas[i].indexOf(e.target)) }; sel.foco = sel.ancla; }
    const r = rango(), { f, c } = r.foco, ctrl = e.ctrlKey || e.metaKey, F = planilla.items.length - 1, M = planilla.ms.length - 1;
    const flecha = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (flecha) { const paso = ctrl ? 1000 : 1; seleccionar(f + flecha[0] * paso, c + flecha[1] * paso, e.shiftKey); }
    else if (e.key === 'Home') seleccionar(ctrl ? 0 : f, 0, e.shiftKey);
    else if (e.key === 'End') seleccionar(ctrl ? F : f, M, e.shiftKey);
    else if (e.key === 'Tab') { const n = c + (e.shiftKey ? -1 : 1); if (n < 0 || n > M) return; seleccionar(f, n); }
    else if (e.key === 'Enter' || e.key === 'F2') editarCelda();
    else if (e.key === 'Delete' || e.key === 'Backspace') vaciarSeleccion();
    else if (e.key === 'Escape') seleccionar(f, c);
    else if (e.key === ' ') { if (e.shiftKey) { sel = { ancla: celda(r.f1, 0), foco: celda(r.f2, M) }; marcarSeleccion(true); } }
    else if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) deshacer();
    else if (ctrl && e.key.toLowerCase() === 'a') { sel = { ancla: celda(0, 0), foco: celda(F, M) }; marcarSeleccion(false); }
    else if (!ctrl && !e.altKey && /^[\d,.-]$/.test(e.key)) editarCelda(e.key);
    else return;
    e.preventDefault();
  }
  // Con el mouse se selecciona, y arrastrando se elige un rango. Con el dedo se abre la ventana del monto.
  let punteroTactil = true;
  const posicionDe = (e) => { const b = e && e.closest && e.closest('[data-f]'); return b && [Number(b.dataset.f), Number(b.dataset.c)]; };
  function punteroPlanilla(e) {
    punteroTactil = e.pointerType === 'touch';
    const p = posicionDe(e.target);
    if (punteroTactil || !p || e.button) return;
    if (editor) editor(true, 0, 0, false);
    seleccionar(...p, e.shiftKey);
    const mover = (ev) => {
      if (!planilla) return;
      const marco = document.querySelector('.planilla'), m = marco.getBoundingClientRect();
      marco.scrollBy(ev.clientX > m.right - 24 ? 24 : ev.clientX < m.left + 150 ? -24 : 0, ev.clientY > m.bottom - 24 ? 24 : ev.clientY < m.top + 40 ? -24 : 0);
      const q = posicionDe(document.elementFromPoint(ev.clientX, ev.clientY));
      const r = rango();
      if (q && r && (q[0] !== r.foco.f || q[1] !== r.foco.c)) { sel = { ancla: sel.ancla, foco: celda(...q) }; marcarSeleccion(false); }
    };
    const soltar = () => {
      document.removeEventListener('pointermove', mover);
      document.removeEventListener('pointerup', soltar);
      document.removeEventListener('pointercancel', soltar);
    };
    document.addEventListener('pointermove', mover);
    document.addEventListener('pointerup', soltar);
    document.addEventListener('pointercancel', soltar);
  }

  const montoDe = (id, m) => S.montos.find((x) => x.item_id === id && x.mes === m);
  // Lo que se ve y se suma: en los gastos que se pagan de a poco, lo que queda de este mes.
  const cuenta = (item, x) => C.queda(item, x, C.mesDe(C.hoy()));
  // Los gastos se marcan hasta el mes en curso; los ingresos, también los del mes que viene, que a
  // veces se cobran antes.
  const marcable = (item, m) => m <= C.masMeses(C.mesDe(C.hoy()), item.tipo === 'ingreso' ? 1 : 0);
  const AL_COBRAR = 'Marcado como cobrado. Actualizá el saldo de la cuenta donde entró.';
  const vaDeAPoco = (item, m) => item.de_a_poco && m === C.mesDe(C.hoy());
  const claseMonto = (m) => (!m ? 'vacio' : m.hecho ? 'hecho' : m.base_mes || (C.porDiaDe(S, m.item_id) && m.mes > C.mesDe(C.hoy())) || (C.alquilerMes(S, m.item_id, m.mes) || {}).estimado || (m.mes > C.mesDe(C.hoy()) && C.sueldoItem(S, m.item_id, m.mes)) ? 'proyectado' : '');

  // ---------- gastos por día trabajado ----------
  const nombreDia = (f) => fechaMes(f, { weekday: 'long', day: 'numeric' });
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  function editarPorDia(item, m) {
    const p = C.porDiaDe(S, item.id), c = C.porDia(S, p, m);
    if (!c) { avisar('No hay un valor de la hora para ese mes.'); return; }
    const leeHoras = (i) => { const n = leer(i, { vacio: 0, min: 0 }); if (n > 24) throw new Error('Las horas de un día van de 0 a 24.'); return n; };
    const valor = inMonto(c.hora.valor), otros = inMonto(c.otros || null), resumen = h('p', { class: 'resumen-dias', role: 'status' });
    const filas = [], lista = h('div', { class: 'dias' });
    const pagoAg = c.aguinaldo && inTilde(c.aguinaldo.pagado != null), montoAg = h('span', { class: 'num' });
    const agregar = (d) => {
      const horas = inMonto(d.horas, { 'aria-label': 'Horas del ' + nombreDia(d.fecha) }), paga = inTilde(d.pagado != null), monto = h('span', { class: 'num' });
      const f = { ...d, inHoras: horas, inPaga: paga, monto };
      filas.push(f);
      filas.sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
      f.fila = h('div', { class: 'dia' }, tilde(nombreDia(d.fecha), paga), horas, h('span', { class: 'suave' }, 'h'), monto);
      lista.replaceChildren(...filas.map((x) => x.fila));
      [horas, paga].forEach((x) => x.addEventListener('input', calcular));
    };
    // Lo ya pagado no cambia si después cambia el valor de la hora, salvo que se cambien sus horas.
    const cobra = (f, hora) => { const n = leeHoras(f.inHoras); return f.pagado != null && n === f.horas ? f.pagado : C.r2(n * hora); };
    function cuentas() {
      const hora = leer(valor, { min: 0.01 });
      if (hora == null) throw new Error('Falta el valor de la hora.');
      const montos = filas.map((f) => cobra(f, hora)), jornales = C.r2(montos.reduce((a, x) => a + x, 0));
      const ag = !c.aguinaldo ? 0 : pagoAg.checked && c.aguinaldo.pagado != null ? c.aguinaldo.pagado : C.r2(jornales / 2);
      const sueltos = leer(otros, { vacio: 0, min: 0 });
      const pagado = C.r2(montos.reduce((a, x, i) => a + (filas[i].inPaga.checked ? x : 0), 0) + (pagoAg && pagoAg.checked ? ag : 0) + sueltos);
      return { hora, montos, ag, sueltos, total: C.r2(jornales + ag), pagado };
    }
    let tocado = false;
    function calcular(cambio) {
      if (cambio) tocado = true;
      let x;
      try { x = cuentas(); } catch (e) { return; } // a medio escribir
      filas.forEach((f, i) => { f.monto.textContent = num(x.montos[i]); });
      montoAg.textContent = num(x.ag);
      resumen.replaceChildren(h('strong', {}, 'Quedan ' + pesos(Math.max(0, x.total - x.pagado))), ` de ${pesos(x.total)}. Pagado: ${pesos(x.pagado)}.`);
    }
    c.dias.forEach(agregar);
    [valor, otros, pagoAg].filter(Boolean).forEach((x) => x.addEventListener('input', calcular));
    const u = c.hora.ultimo, pc = (n) => nfEdit.format(n) + ' %';
    const origen = !u ? 'Puesto a mano desde este mes. Los siguientes suman el IPC.'
      : `${pesos2(u.previo)} más ${pc(u.ipc)}, ${u.estimado ? `estimado: falta publicar el IPC de ${mesLargo(u.mes)}` : `IPC de ${mesLargo(u.mes)}`}. Si lo cambiás, los meses siguientes parten de ese valor.`;
    const nuevo = h('input', { type: 'date', min: m, max: C.finDeMes(m), 'aria-label': 'Otro día trabajado' });
    nuevo.addEventListener('change', () => {
      const f = nuevo.value;
      if (!f || C.mesDe(f) !== m || filas.some((x) => x.fecha === f)) return;
      agregar({ fecha: f, comun: false, horas: p.horas, pagado: null });
      nuevo.value = '';
      calcular(true);
    });
    calcular();
    dialogo(`${item.nombre}, ${mesLargo(m)}`, [
      resumen, h('p', { class: 'chico suave' }, 'Tildá los días que ya pagaste. Si un día no vino, poné 0 horas.'), lista,
      c.sinTrabajo.length > 0 && h('p', { class: 'chico suave' }, `No cuenta por feriado: ${new Intl.ListFormat('es').format(c.sinTrabajo.map(nombreDia))}.`),
      c.aguinaldo && h('div', { class: 'dia aguinaldo' }, tilde('Aguinaldo, 50 % del mes', pagoAg), montoAg),
      h('div', { class: 'mitades' }, campo('Agregar otro día', nuevo), campo('Otros pagos a cuenta', otros)),
      campo('Valor de la hora', valor), h('p', { class: 'chico suave' }, origen),
      h('button', { type: 'button', class: 'boton', onclick: () => {
        if (tocado) { avisar('Primero guardá los cambios de este mes.'); return; }
        D.close();
        editarReglaPorDia(item, () => editarPorDia(item, m));
      } }, 'Días y horas de siempre'),
    ], {
      guardar: () => {
        const x = cuentas(), poner = [], sacar = [];
        const fila = (fecha, clase, horas, pagado) => ({ item_id: item.id, fecha, clase, horas, pagado });
        filas.forEach((f, i) => {
          const n = leeHoras(f.inHoras), propias = f.comun && n === p.horas ? null : n, pagado = f.inPaga.checked ? x.montos[i] : null;
          if (propias == null && pagado == null || (!f.comun && n === 0)) sacar.push([f.fecha, 'dia']); else poner.push(fila(f.fecha, 'dia', propias, pagado));
        });
        if (c.aguinaldo) { if (pagoAg.checked) poner.push(fila(m, 'aguinaldo', null, x.ag)); else sacar.push([m, 'aguinaldo']); }
        if (x.sueltos) poner.push(fila(m, 'otro', null, x.sueltos)); else sacar.push([m, 'otro']);
        const clave = (y) => y.fecha + y.clase, fuera = new Set([...poner.map(clave), ...sacar.map((y) => y.join(''))]);
        const habia = new Set(S.porDiaPagos.filter((y) => y.item_id === item.id).map(clave));
        const ancla = { item_id: item.id, mes: m, valor: x.hora }, cambiaHora = x.hora !== c.hora.valor;
        // Un mes cerrado no se vuelve a calcular solo: se corrige acá, junto con su detalle de gastos.
        const cerrado = m < C.mesDe(C.hoy()) ? C.montosPorDia({ ...S, porDia: [p],
          porDiaPagos: [...S.porDiaPagos.filter((y) => y.item_id !== item.id || !fuera.has(clave(y))), ...poner],
          porDiaValores: cambiaHora ? [...S.porDiaValores.filter((v) => v.item_id !== item.id || v.mes !== m), ancla] : S.porDiaValores }, [m]) : [];
        const registrado = cerrado.length && S.gastosMes.some((g) => g.mes === m && g.clave === 'i' + item.id);
        return guardar(async () => {
          if (cambiaHora) await ok(db.from('fin_por_dia_valores').upsert(ancla));
          if (poner.length) await ok(db.from('fin_por_dia_pagos').upsert(poner));
          for (const [fecha, clase] of sacar) if (habia.has(fecha + clase)) await ok(db.from('fin_por_dia_pagos').delete().eq('item_id', item.id).eq('fecha', fecha).eq('clase', clase));
          if (cerrado.length) await ok(db.from('fin_montos').upsert(completos(cerrado)));
          if (registrado) await ok(db.from('fin_gastos').update({ previsto: cerrado[0].monto, gastado: cerrado[0].gastado }).eq('mes', m).eq('clave', 'i' + item.id));
        }, 'Guardado');
      },
    });
  }
  function editarReglaPorDia(item, volver) {
    const p = C.porDiaDe(S, item.id), horas = inMonto(p.horas), aguinaldo = inTilde(p.aguinaldo);
    const dias = [1, 2, 3, 4, 5, 6, 0].map((d) => [d, inTilde(p.dias.includes(d))]);
    dialogo(item.nombre + ', días y horas', [
      h('div', { class: 'mitades' }, dias.map(([d, t]) => tilde(DIAS[d][0].toUpperCase() + DIAS[d].slice(1), t))),
      campo('Horas por día', horas), tilde('Aguinaldo en junio y diciembre', aguinaldo),
      h('p', { class: 'chico suave' }, 'Los feriados no se cuentan. Cambia desde el mes en curso en adelante.'),
    ], {
      guardar: () => {
        const n = leer(horas), elegidos = dias.filter(([, t]) => t.checked).map(([d]) => d);
        if (!(n > 0 && n <= 24)) throw new Error('Las horas por día van de 1 a 24.');
        if (!elegidos.length) throw new Error('Elegí al menos un día.');
        return guardar(() => ok(db.from('fin_por_dia').update({ dias: elegidos, horas: n, aguinaldo: aguinaldo.checked }).eq('item_id', item.id)), 'Guardado');
      },
    });
    alCerrar = volver;
  }
  // El IPC del Indec y los feriados especiales, publicados por argentinadatos.com. Quedan
  // guardados: si no responde, se sigue con lo último.
  async function traerIndices() {
    if (!S || !(S.porDia.length || S.alquileres.length || S.sueldo.length)) return;
    try {
      const traer = async (que) => {
        const r = await fetch('https://api.argentinadatos.com/v1/' + que, { credentials: 'omit' });
        if (r.status === 404) return []; // el año que viene puede no estar todavía
        if (!r.ok) throw new Error(que + ' HTTP ' + r.status);
        return r.json();
      };
      const anio = Number(C.hoy().slice(0, 4));
      const [ipc, ...feriados] = await Promise.all([traer('finanzas/indices/inflacion'), traer('feriados/' + anio), traer('feriados/' + (anio + 1))]);
      if (!S) return;
      const tengo = new Map(S.ipc.map((x) => [x.mes, x.valor])), dias = new Set(S.feriados.map((x) => x.fecha));
      const ipcs = C.leerIpc(ipc).filter((x) => tengo.get(x.mes) !== x.valor), nuevos = C.leerFeriados(feriados.flat()).filter((x) => !dias.has(x.fecha));
      if (!ipcs.length && !nuevos.length) return;
      await guardar(async () => {
        if (ipcs.length) await ok(db.from('fin_ipc').upsert(ipcs));
        if (nuevos.length) await ok(db.from('fin_feriados').upsert(nuevos));
      });
    } catch (e) { console.error(e); }
  }

  function editarMonto(item, m) {
    if (C.porDiaDe(S, item.id)) { editarPorDia(item, m); return; }
    if (C.alquilerMes(S, item.id, m)) { verAlquilerMes(item, m); return; }
    if (C.sueldoItem(S, item.id, m)) { verSueldoMes(C.masMeses(m, -1), item); return; }
    const actual = montoDe(item.id, m);
    const hijos = S.montos.filter((x) => x.item_id === item.id && x.base_mes === m);
    const enUsd = !!actual && actual.monto_usd != null, cotiz = C.cotizIngreso(S.config);
    const monto = inMonto(actual && (enUsd ? actual.monto_usd : actual.monto));
    const moneda = item.tipo === 'ingreso' && inOpciones([['ars', 'Pesos'], ['usd', 'Dólares']], enUsd ? 'usd' : 'ars');
    const esUsd = () => !!moneda && moneda.value === 'usd';
    // Lo ya cobrado queda en los pesos de ese momento.
    const fijo = (n) => enUsd && n === actual.monto_usd && (actual.hecho || m < C.mesDe(C.hoy()));
    const proyecta = inTilde(hijos.length > 0), pisar = inTilde(false), hecho = inTilde(actual && actual.hecho);
    const parcial = !!actual && vaDeAPoco(item, m);
    const gasto = inMonto(null), resto = inMonto(actual && cuenta(item, actual));
    const nota = h('p', { class: 'chico suave' });
    const proximos = Array.from({ length: MESES }, (_, i) => C.masMeses(m, i + 1));
    const manuales = proximos.filter((x) => { const r = montoDe(item.id, x); return r && !r.base_mes; });
    const filaPisar = tilde(`Reemplazar también ${manuales.length === 1 ? 'el mes cargado' : 'los ' + manuales.length + ' meses cargados'} a mano`, pisar);
    const filaProyecta = tilde(`Proyectar por inflación (IPC) los próximos ${MESES} meses`, proyecta);
    // Corregir lo que se cobró no cambia lo que ya estaba proyectado para los meses siguientes.
    const conserva = () => item.tipo === 'ingreso' && hecho.checked && hijos.length > 0 && proyecta.checked && !pisar.checked && !esUsd();
    const refrescar = () => {
      filaProyecta.hidden = esUsd();
      filaPisar.hidden = esUsd() || !proyecta.checked || !manuales.length;
      const n = C.leerNumero(monto.value);
      if (esUsd()) {
        nota.textContent = fijo(n) ? `Quedó en ${pesos(actual.monto)}, con el dólar de ese momento.`
          : `${n ? `Son ${pesos(n * cotiz)}, a` : 'Se pasa a pesos a'} ${pesos2(cotiz)} por dólar (BNA venta). Se actualiza con la cotización hasta que lo marques como cobrado.`;
        return;
      }
      nota.textContent = conserva() ? 'Los meses ya proyectados no cambian.' : proyecta.checked && n
        ? `${nfEdit.format(S.config.ipc_mensual)} % por mes: llega a ${pesos(C.proyectar(n, S.config.ipc_mensual, MESES))} en ${mesLargo(proximos[MESES - 1])}.`
        : actual && actual.base_mes ? `Proyectado desde ${mesLargo(actual.base_mes)}. Si lo cambiás, queda fijo.` : '';
    };
    [monto, proyecta, pisar, hecho, moneda].filter(Boolean).forEach((x) => x.addEventListener('input', refrescar));
    refrescar();
    // Lo que queda sigue a lo que se escribe en los otros dos campos.
    const recalcular = () => {
      const n = C.leerNumero(monto.value), g = C.leerNumero(gasto.value) || 0;
      if (n != null && !Number.isNaN(n)) resto.value = editable(Math.max(0, C.r2(n - (actual.gastado || 0) - g)));
    };
    if (parcial) {
      [monto, gasto].forEach((x) => x.addEventListener('input', recalcular));
      resto.addEventListener('input', () => { gasto.value = ''; });
    }
    const borrarProyeccion = () => ok(db.from('fin_montos').delete().eq('item_id', item.id).eq('base_mes', m));

    dialogo(`${item.nombre}, ${mesLargo(m)}`, [
      parcial && [campo('Gasté ahora', gasto), campo('Queda por gastar este mes', resto)],
      moneda ? h('div', { class: 'mitades' }, campo('Monto', monto), campo('Moneda', moneda)) : campo(parcial ? 'Monto de todo el mes' : 'Monto', monto),
      filaProyecta,
      filaPisar, nota,
      marcable(item, m) && tilde(item.tipo === 'ingreso' ? 'Ya lo cobré' : 'Ya lo pagué', hecho),
    ], {
      guardar: () => {
        const escrito = leer(monto), dolares = esUsd() ? escrito : null;
        if (escrito == null) throw new Error('Falta el monto.');
        if (dolares != null && !cotiz) throw new Error('Falta la cotización del dólar. Cargala en Dólares.');
        const n = dolares == null ? escrito : fijo(dolares) ? actual.monto : C.r2(dolares * cotiz);
        if (dolares != null) proyecta.checked = false;
        let gastado = (actual && actual.gastado) || 0;
        if (parcial) {
          const g = leer(gasto, { min: 0 });
          const q = leer(resto, { vacio: 0, min: 0 });
          if (q > n) throw new Error('Lo que queda no puede ser más que el monto de todo el mes.');
          gastado = g ? C.r2(gastado + g) : q === Math.max(0, C.r2(n - gastado)) ? gastado : C.r2(n - q); // se puede gastar más que lo previsto
        }
        const igual = actual && actual.monto === n;
        // Un proyectado que solo se marca como pagado sigue siendo proyectado.
        const base = igual && !proyecta.checked && dolares == null ? actual.base_mes : null;
        const filas = [{ item_id: item.id, mes: m, monto: n, monto_usd: dolares, base_mes: base, hecho: hecho.checked, gastado }];
        const proyectar = proyecta.checked && !conserva();
        if (proyectar) {
          const destinos = new Set(proximos.filter((x) => pisar.checked || !manuales.includes(x)));
          hijos.forEach((x) => destinos.add(x.mes));
          destinos.forEach((x) => filas.push({
            item_id: item.id, mes: x, base_mes: m, hecho: false, gastado: (montoDe(item.id, x) || {}).gastado || 0,
            monto: C.proyectar(n, S.config.ipc_mensual, C.difMeses(m, x)),
          }));
        }
        return guardar(async () => {
          await ok(db.from('fin_montos').upsert(completos(filas)));
          if (!proyecta.checked && hijos.length) await borrarProyeccion();
        }, proyectar ? 'Guardado y proyectado' : 'Guardado');
      },
      borrar: actual && {
        texto: 'Vaciar',
        confirmar: hijos.length ? 'Vaciar también lo proyectado' : null,
        hacer: () => guardar(async () => {
          if (hijos.length) await borrarProyeccion();
          await ok(db.from('fin_montos').delete().eq('item_id', item.id).eq('mes', m));
        }),
      },
    });
  }

  // Los pagos del mes en un calendario. Sin un día elegido, el detalle muestra todo el mes.
  function verCalendario(m) {
    const caja = h('div', { class: 'calendario' });
    let elegido = null;
    const suma = (xs) => xs.reduce((a, x) => a + x.monto, 0);
    const abrir = (x) => { D.close(); if (x.tarjeta) editarTarjeta(x.tarjeta); else if (C.porDiaDe(S, x.item.id)) editarPorDia(x.item, x.mes); else editarItem(x.item); };
    const estado = (x) => (x.pagado ? 'Pagado' : x.fecha && x.fecha < C.hoy() ? 'Sin marcar como pagado' : null);
    const fila = (x) => {
      const de = x.tarjeta || x.item, nota = [x.detalle, x.mes !== m && 'Es de ' + mesLargo(x.mes), estado(x)].filter(Boolean).join(' · ');
      return h('button', { type: 'button', class: 'pago' + (x.pagado ? ' hecho' : ''), onclick: () => abrir(x) },
        punto(de.color), h('span', {}, de.nombre, nota && h('small', {}, nota)), h('span', { class: 'num' }, num(x.monto)));
    };
    const grupo = (titulo, xs, nota) => [h('h3', {}, h('span', { class: 'mayuscula' }, titulo), h('span', { class: 'num' }, num(suma(xs)))), nota && h('p', { class: 'chico suave' }, nota), xs.map(fila)];
    const ir = (n) => { m = C.masMeses(m, n); elegido = null; ver(); caja.querySelectorAll('.flecha')[n < 0 ? 0 : 1].focus(); };
    function ver() {
      const { pagos, sinFecha, despues } = C.calendarioPagos(S, m), hoy = C.hoy();
      const porFecha = new Map();
      pagos.forEach((x) => porFecha.set(x.fecha, [...(porFecha.get(x.fecha) || []), x]));
      const elegir = (f) => { elegido = elegido === f ? null : f; ver(); caja.querySelector(`[data-fecha="${f}"]`).focus(); };
      const casilla = (f) => {
        const xs = porFecha.get(f), n = Number(f.slice(8)), clase = (f === hoy ? ' hoy' : '') + (C.habilDesde(S, f, 1) === f ? '' : ' libre');
        if (!xs) return h('span', { class: 'casilla' + clase }, h('b', {}, n));
        const falta = xs.filter((x) => !x.pagado);
        return h('button', {
          type: 'button', class: 'casilla con' + clase + (falta.length ? '' : ' hecho'), 'data-fecha': f, 'aria-pressed': String(elegido === f),
          'aria-label': `${nombreDia(f)}: ${xs.map((x) => (x.tarjeta || x.item).nombre).join(', ')}, ${pesos(suma(xs))}${falta.length ? '' : ', pagado'}`, onclick: () => elegir(f),
        }, h('b', {}, n), h('span', { class: 'puntos' }, xs.slice(0, 4).map((x) => punto((x.tarjeta || x.item).color))));
      };
      const vacias = (new Date(m + 'T00:00:00Z').getUTCDay() + 6) % 7, cuantos = Number(C.finDeMes(m).slice(8));
      const fechas = elegido ? [elegido] : [...porFecha.keys()];
      caja.replaceChildren(
        h('div', { class: 'selector-mes' },
          h('button', { type: 'button', class: 'flecha', 'aria-label': 'Mes anterior', onclick: () => ir(-1) }, icono('izq')),
          h('strong', { 'aria-live': 'polite' }, mesLargo(m)),
          h('button', { type: 'button', class: 'flecha', 'aria-label': 'Mes siguiente', onclick: () => ir(1) }, icono('der'))),
        h('div', { class: 'cuadricula' },
          ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'].map((d) => h('small', { 'aria-hidden': 'true' }, d)),
          Array.from({ length: vacias }, () => h('span', {})),
          Array.from({ length: cuantos }, (_, i) => casilla(C.masDias(m, i)))),
        h('div', { class: 'pagos' },
          elegido && h('button', { type: 'button', class: 'enlace chico', onclick: () => elegir(elegido) }, 'Ver todo el mes'),
          fechas.map((f) => grupo(nombreDia(f), porFecha.get(f))),
          !pagos.length && h('p', { class: 'suave' }, 'No hay pagos con fecha este mes.'),
          !elegido && despues.length > 0 && grupo('Vencen el mes siguiente', despues, 'Su día no es hábil y pasan al próximo.'),
          !elegido && sinFecha.length > 0 && grupo('Sin día', sinFecha, 'Tocá uno para ponerle el día en que vence.')));
    }
    ver();
    dialogo('Calendario de pagos', [caja], {});
    D.scrollTop = 0;
  }

  function editarItem(item) {
    const nombre = inTexto(item && item.nombre);
    const tipo = inOpciones([['gasto', 'Gasto'], ['ingreso', 'Ingreso']], item ? item.tipo : 'gasto');
    const color = inColor(item ? item.color : 'gris'), poco = inTilde(item && item.de_a_poco);
    const filaPoco = tilde('Lo voy pagando de a poco durante el mes', poco);
    const vence = inDia(item && item.vence_dia), filaVence = h('div', {}, campo('Día en que vence, para avisarte', vence), notaVence(vence));
    const regla = item && C.porDiaDe(S, item.id);
    tipo.disabled = !!regla;
    const verFilas = () => { filaPoco.hidden = tipo.value !== 'gasto' || !!regla; filaVence.hidden = tipo.value !== 'gasto' || poco.checked; vence.disabled = filaVence.hidden; };
    tipo.addEventListener('change', verFilas);
    poco.addEventListener('change', verFilas);
    verFilas();
    dialogo(item ? 'Editar ' + item.nombre : 'Agregar ítem', [
      campo('Nombre', nombre), h('div', { class: 'mitades' }, campo('Tipo', tipo), campo('Color', color)),
      filaPoco, filaVence,
      regla && h('button', { type: 'button', class: 'boton', onclick: () => { D.close(); editarReglaPorDia(item, () => editarItem(item)); } }, 'Días y horas de siempre'),
      item && botonesOrden('fin_items', item, S.items.filter((x) => x.tipo === item.tipo)),
    ], {
      guardar: () => {
        const fila = { nombre: leerNombre(nombre), tipo: tipo.value, color: color.value, de_a_poco: tipo.value === 'gasto' && poco.checked, vence_dia: filaVence.hidden ? null : leerDia(vence) };
        return guardar(() => ok(item ? db.from('fin_items').update(fila).eq('id', item.id)
          : db.from('fin_items').insert({ ...fila, orden: proximoOrden(S.items) })));
      },
      borrar: item && { confirmar: 'Borrar con todos sus meses', hacer: () => guardar(() => ok(db.from('fin_items').delete().eq('id', item.id))) },
    });
  }

  // Al cambiar el IPC se rehace todo lo proyectado de este mes en adelante.
  async function cambiarIpc(ipc) {
    const actual = C.mesDe(C.hoy());
    const filas = S.montos.filter((m) => m.base_mes && m.mes >= actual && !m.hecho).map((m) => {
      const base = montoDe(m.item_id, m.base_mes);
      return base && { ...m, monto: C.proyectar(base.monto, ipc, C.difMeses(m.base_mes, m.mes)) };
    }).filter(Boolean);
    return guardar(async () => {
      await ok(db.from('fin_config').update({ ipc_mensual: ipc }).eq('id', true));
      if (filas.length) await ok(db.from('fin_montos').upsert(completos(filas)));
    }, 'Proyecciones actualizadas');
  }
  function editarIpc() {
    const ipc = inMonto(S.config.ipc_mensual);
    const nota = h('p', { class: 'chico suave' }, 'Al guardar se recalculan los meses proyectados.');
    const traer = h('button', { type: 'button', class: 'boton' }, 'Usar el último IPC publicado');
    traer.addEventListener('click', async () => {
      traer.disabled = true;
      try {
        const r = await fetch('https://api.argentinadatos.com/v1/finanzas/indices/inflacion', { credentials: 'omit' });
        if (!r.ok) throw new Error(r.status);
        const u = (await r.json()).filter((x) => x.fecha && Number.isFinite(x.valor)).sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).pop();
        ipc.value = editable(u.valor);
        nota.textContent = `INDEC, ${mesLargo(C.mesDe(u.fecha))}: ${nfEdit.format(u.valor)} %. Al guardar se recalculan los meses proyectados.`;
      } catch (e) {
        nota.textContent = 'No se pudo traer el IPC. Escribilo a mano.';
      }
      traer.disabled = false;
    });
    dialogo('Inflación mensual para proyectar', [campo('IPC por mes, en %', ipc), traer, nota], {
      guardar: () => {
        const n = leer(ipc);
        if (n == null) throw new Error('Falta el IPC.');
        if (n <= -100 || n > 100) throw new Error('El IPC mensual tiene que ser un porcentaje razonable.');
        return cambiarIpc(n);
      },
    });
  }

  const botonMonto = (item, m, extra) => {
    const x = montoDe(item.id, m), n = x && cuenta(item, x);
    const total = x && vaDeAPoco(item, m) ? ` de ${num(x.monto)}` : '';
    return h('button', {
      ...extra, ...(total && { title: `Quedan ${num(n)}${total}` }), ...(x && x.monto_usd != null && { title: usd(x.monto_usd) }),
      type: 'button', class: 'valor ' + claseMonto(x), 'aria-label': `${item.nombre}, ${mesLargo(m)}: ${x ? num(n) + total : 'sin monto'}`,
      onclick: () => { if (!extra || punteroTactil) editarMonto(item, m); },
    }, x ? num(n) : '–');
  };

  function vistaGastos() {
    const actual = C.mesDe(C.hoy());
    const gastos = S.items.filter((i) => i.tipo === 'gasto').sort(porOrden);
    const ingresos = S.items.filter((i) => i.tipo === 'ingreso').sort(porOrden);
    const acciones = [selectorModo(),
      h('button', { type: 'button', class: 'boton', onclick: () => verCalendario(mes) }, icono('calendario'), 'Calendario'),
      h('button', { type: 'button', class: 'boton', onclick: editarIpc }, `IPC ${nfEdit.format(S.config.ipc_mensual)} %`),
      h('button', { type: 'button', class: 'boton', 'aria-label': 'Agregar ítem', onclick: () => editarItem(null) }, icono('mas'), 'Ítem')];
    const irATarjeta = (t) => { solapa = 'tarjetas'; tarjetaVista = t.id; pintar(); window.scrollTo(0, 0); };
    const saldo = (n) => h('span', { class: n < 0 ? 'negativo' : '' }, num(n));
    // Lo de los meses que vienen que ya entró o salió de los pesos de hoy.
    const nombreAdelanto = (a) => `${a.pagos ? 'Ya cobrado o pagado' : 'Ya cobrado'} de ${a.meses.length > 1 ? 'otros meses' : fechaMes(a.meses[0], { month: 'long' })}`;
    const enDolares = (n) => n && S.config.cotiz_usd ? h('span', { class: 'chico suave' }, 'u$s ' + num(n / S.config.cotiz_usd)) : null;

    if (modo === 'mes') {
      const f = C.flujo(S, [mes], C.hoy())[mes];
      const llegado = mes <= actual, registro = llegado && C.gastosDe(S, mes, actual);
      const sumar = (k) => registro.reduce((a, x) => a + x[k], 0);
      const total = registro
        ? { titulo: 'Gastado en el mes', valor: sumar('gastado'), detalle: `de ${pesos(sumar('previsto'))} previstos`, avance: sumar('gastado') / (sumar('previsto') || 1) }
        : { titulo: mes === actual ? 'Falta pagar' : mes > actual ? 'Gastos previstos' : 'Total de gastos', valor: f.gastos };
      const vence = (x) => venceEn(x, mes);
      // El círculo marca como pagado o cobrado. En los meses que todavía no se pueden marcar es solo el color.
      const marca = (x, hecho, accion, hacer) => (!hacer || !(x.tipo ? marcable(x, mes) : llegado) ? h('span', { class: 'lugar' }, punto(x.color))
        : h('button', { type: 'button', class: `marcar c-${x.color}${hecho ? ' si' : ''}`, 'aria-pressed': String(!!hecho), 'aria-label': `${x.nombre}: ${accion}`, onclick: hacer }, h('span', {}, hecho && icono('ok'))));
      const fila = (i) => {
        const x = montoDe(i.id, mes), poco = x && vaDeAPoco(i, mes), pasado = poco && (x.gastado || 0) - x.monto;
        const accion = i.tipo === 'ingreso' ? 'cobrado' : 'pagado';
        const listo = x && x.monto && poco && C.porDiaDe(S, i.id) && x.gastado >= x.monto;
        const marcar = x && C.porDiaDe(S, i.id) ? () => editarMonto(i, mes) : x && x.monto ? () => { if (anotar([{ ...x, hecho: !x.hecho }], [])) avisar(x.hecho ? 'Desmarcado' : i.tipo === 'ingreso' ? AL_COBRAR : `Marcado como ${accion}`); } : null;
        const nota = poco && !x.hecho ? (pasado > 0 ? `Te pasaste por ${num(pasado)}` : `Quedan ${num(cuenta(i, x))}`) : x && x.monto_usd != null ? usd(x.monto_usd) : vence(i);
        return h('div', { class: 'fila' }, marca(i, x && (x.hecho || listo), accion, marcar),
          h('button', { type: 'button', class: 'nombre', onclick: () => editarItem(i) }, i.nombre, nota && h('small', {}, nota)),
          h('button', { type: 'button', class: 'valor ' + claseMonto(x), 'aria-label': `${i.nombre}, ${mesLargo(mes)}: ${x ? num(x.monto) : 'sin monto'}`, onclick: () => editarMonto(i, mes) }, x ? num(x.monto) : '–'),
          poco && !x.hecho && barra((x.gastado || 0) / (x.monto || 1)));
      };
      const filaTarjeta = (t) => {
        const r = C.tarjetaMes(S, t, mes);
        return h('div', { class: 'fila' }, marca(t, r.paga, 'pagada', () => marcarPaga(t, mes, !r.paga)),
          h('button', { type: 'button', class: 'nombre', onclick: () => irATarjeta(t) }, t.nombre, vence(t) && h('small', {}, vence(t))),
          h('button', { type: 'button', class: 'valor' + (r.paga ? ' hecho' : ''), 'aria-label': `${t.nombre}, ${mesLargo(mes)}: ${num(r.total)}. Ver tarjeta`, onclick: () => irATarjeta(t) }, num(r.total)));
      };
      const conMonto = (i) => !!montoDe(i.id, mes), sinMonto = (i) => !conMonto(i);
      const deAPoco = gastos.filter((i) => i.de_a_poco && conMonto(i)), fijos = gastos.filter((i) => !i.de_a_poco && conMonto(i));
      const tarjetas = [...S.tarjetas].sort(porOrden).filter((t) => C.tarjetaMes(S, t, mes).total);
      return [portada({ mes: true, clave: 'gastos', ...total, acciones }),
        h('section', { class: 'columnas' },
          h('div', {},
            deAPoco.length > 0 && [titulo2('Durante el mes'), deAPoco.map(fila)],
            titulo2(deAPoco.length ? 'Fijos' : 'Gastos'), tarjetas.map(filaTarjeta), fijos.map(fila),
            plegados('gastos', 'sin monto este mes', gastos.filter(sinMonto), fila)),
          h('div', {}, titulo2('Ingresos'), ingresos.filter(conMonto).map(fila),
            plegados('ingresos', 'sin monto este mes', ingresos.filter(sinMonto), fila),
            h('div', { class: 'renglones cierre' },
              h('strong', {}, 'Total de ingresos'), h('span', {}, h('strong', {}, pesos(f.ingresosTotal)), h('br'), enDolares(f.ingresosTotal)),
              f.disponible != null && [h('span', {}, 'Disponible hoy en pesos'), h('span', {}, pesos(f.disponible))],
              f.anterior != null && [h('span', {}, 'Saldo del mes anterior'), h('span', {}, pesos(f.anterior))],
              mes === actual && [h('span', {}, 'Falta cobrar'), h('span', {}, pesos(f.ingresos))],
              h('span', {}, mes === actual ? 'Falta pagar' : 'Gastos'), h('span', {}, pesos(-f.gastos)),
              f.adelanto && [h('span', {}, nombreAdelanto(f.adelanto)), h('span', {}, pesos(-f.adelanto.monto))],
              f.disponible == null && [h('span', {}, 'Diferencia del mes'), h('span', { class: f.neto < 0 ? 'negativo' : '' }, pesos(f.neto))]))),
        f.saldo != null && h('section', { class: 'saldo-fijo' }, h('span', {}, mes === actual ? 'Te queda a fin de mes' : 'Saldo a fin de mes'), h('strong', { class: 'num' + (f.saldo < 0 ? ' negativo' : '') }, pesos(f.saldo)))];
    }

    const ms = mesesPlanilla();
    const F = C.flujo(S, ms, C.hoy());
    const suma = (t, fn) => h('tr', { class: 'suma' }, h('th', { scope: 'row' }, t), ms.map((m) => { const v = fn(F[m]); return h('td', {}, v == null ? '' : saldo(v)); }));
    const items = [...gastos, ...ingresos];
    const celdas = items.map((i, f) => ms.map((m, c) => botonMonto(i, m, { 'data-f': f, 'data-c': c })));
    const filaMontos = (i) => filaTabla(i, ms, (m) => celdas[items.indexOf(i)][ms.indexOf(m)], () => editarItem(i));
    const detalle = h('button', { type: 'button', class: 'boton', onclick: () => { const r = rango(); if (r) editarMonto(planilla.items[r.foco.f], planilla.ms[r.foco.c]); } }, 'Anotar gasto, proyectar o marcar pagado');
    const atras = h('button', { type: 'button', class: 'boton', onclick: deshacer }, 'Deshacer');
    planilla = { items, ms, celdas, detalle, deshacer: atras };
    const ALERTAS = { falta: 'Los gastos superan los ingresos', justo: 'Sobra menos del 10 % de los ingresos' }, alertas = ms.map((m) => C.alertaMes(F[m]));
    const armado = [portada({ mes: true, acciones }), h('div', { class: 'ayuda-planilla' }, detalle, atras,
      h('p', { class: 'chico suave' }, 'Hacé clic en una celda y escribí. Arrastrá para elegir varias; Ctrl+C copia, Ctrl+V pega y Supr vacía, o marca como pagado en el mes en curso. Clic derecho: proyectar por IPC.')),
    h('div', { class: 'tabla-marco planilla', onkeydown: teclaPlanilla, oncontextmenu: menuPlanilla, onpointerdown: punteroPlanilla,
      onmousedown: (e) => { if (posicionDe(e.target)) e.preventDefault(); }, ondblclick: (e) => { if (posicionDe(e.target) && !punteroTactil) editarCelda(); } }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Ítem'), ms.map((m) => h('th', { scope: 'col', class: m === actual ? 'actual' : '' }, mesCorto(m))))),
      h('tbody', {},
        h('tr', { class: 'grupo' }, h('th', { scope: 'row' }, 'Tarjetas'), ms.map((m) => h('td', {}, num(F[m].tarjetas)))),
        gastos.map(filaMontos),
        h('tr', { class: 'grupo' }, h('th', { scope: 'row' }, 'Total de gastos'), ms.map((m) => h('td', {}, num(F[m].gastos)))),
        ingresos.map(filaMontos),
        h('tr', { class: 'grupo' }, h('th', { scope: 'row' }, 'Total de ingresos'), ms.map((m) => h('td', {}, num(F[m].ingresosTotal), h('br'), enDolares(F[m].ingresosTotal)))),
        suma('Disponible hoy', (f) => f.disponible),
        F[actual] && F[actual].adelanto && suma(nombreAdelanto(F[actual].adelanto), (f) => (f.adelanto ? -f.adelanto.monto : null)),
        suma('Saldo anterior', (f) => f.anterior),
        suma('Diferencia del mes', (f) => f.diferencia)),
      h('tfoot', {}, h('tr', { class: 'grupo' }, h('th', { scope: 'row' }, 'Saldo'), ms.map((m) => h('td', {}, F[m].saldo == null ? '' : saldo(F[m].saldo)))))))];
    const tabla = armado[2].querySelector('table');
    alertas.forEach((a, c) => {
      if (!a) return;
      [...tabla.rows].forEach((r) => r.cells[c + 1].classList.add('mes-' + a));
      tabla.tHead.rows[0].cells[c + 1].title = ALERTAS[a];
    });
    if (alertas.some(Boolean)) armado.splice(2, 0, h('p', { class: 'chico leyenda-meses' }, Object.keys(ALERTAS).filter((a) => alertas.includes(a)).map((a) => h('span', {}, h('i', { class: 'mes-' + a }), ALERTAS[a]))));
    return armado;
  }
  const filaTabla = (x, ms, celda, alNombre) => h('tr', {},
    h('th', { scope: 'row' }, h('button', { type: 'button', onclick: alNombre }, punto(x.color || 'gris'), h('span', {}, x.nombre))),
    ms.map((m) => h('td', {}, celda(m))));

  // ---------- tarjetas ----------
  const consumoEn = (id, m) => S.consumoMontos.find((x) => x.consumo_id === id && x.mes === m);
  // Solo se muestran los consumos con monto en el mes, o en alguno de los meses de la planilla.
  // "...en 1 pago" junta los gastos sueltos de cada tarjeta, así que está siempre, y al final.
  const enUnPago = (c) => /en (1|un) pago$/i.test(c.nombre.trim());
  const ordenConsumos = (a, b) => enUnPago(a) - enUnPago(b) || porOrden(a, b);
  const consumoVisible = (c) => {
    if (enUnPago(c)) return true;
    const ms = modo === 'mes' ? [mes] : mesesPlanilla();
    return S.consumoMontos.some((x) => x.consumo_id === c.id && x.monto && ms.includes(x.mes));
  };
  const ultimoMonto = (id) => S.consumoMontos.filter((x) => x.consumo_id === id && x.monto).sort((a, b) => (a.mes < b.mes ? 1 : -1))[0];
  const filasCuotas = (id, m, n, monto) => Array.from({ length: n }, (_, i) => ({ consumo_id: id, mes: C.masMeses(m, i), monto }));
  const inCuotas = (v) => h('input', { type: 'number', min: '1', max: '60', step: '1', inputmode: 'numeric', value: String(v) });
  function leerCuotas(input) {
    const n = Number(input.value);
    if (!Number.isInteger(n) || n < 1 || n > 60) throw new Error('Las cuotas van de 1 a 60.');
    return n;
  }

  function editarCuota(consumo, m) {
    const actual = consumoEn(consumo.id, m);
    const monto = inMonto(actual && actual.monto), cuotas = inCuotas(1);
    dialogo(`${consumo.nombre}, ${mesLargo(m)}`, [
      campo('Monto del mes', monto),
      campo('Repetir en cuántos meses, contando este', cuotas),
    ], {
      guardar: () => {
        const n = leer(monto), k = leerCuotas(cuotas);
        if (n == null) throw new Error('Falta el monto.');
        return guardar(() => ok(db.from('fin_consumo_montos').upsert(filasCuotas(consumo.id, m, k, n))), 'Guardado');
      },
      borrar: actual && {
        texto: 'Vaciar',
        hacer: () => {
          const k = leerCuotas(cuotas);
          return guardar(() => ok(db.from('fin_consumo_montos').delete().eq('consumo_id', consumo.id).gte('mes', m).lt('mes', C.masMeses(m, k))));
        },
      },
    });
  }
  // Alta de un consumo: uno nuevo, o uno que ya estuvo y vuelve a tener monto.
  function agregarConsumo(tarjeta, previo, desde = mes) {
    const nombre = inTexto(), monto = inMonto(null), cuotas = inCuotas(1);
    const primera = h('input', { type: 'month', value: desde.slice(0, 7) });
    const anteriores = S.consumos.filter((c) => c.tarjeta_id === tarjeta.id && (c === previo || !consumoVisible(c)))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const cual = inOpciones([['', 'Uno nuevo'], ...anteriores.map((c) => [String(c.id), c.nombre])], previo ? String(previo.id) : '');
    const elegido = () => anteriores.find((c) => String(c.id) === cual.value);
    const completar = () => {
      const c = elegido(), u = c && ultimoMonto(c.id);
      nombre.value = c ? c.nombre : '';
      nombre.disabled = !!c;
      monto.value = editable(u ? u.monto : null);
    };
    cual.addEventListener('change', completar);
    completar();
    dialogo('Agregar a ' + tarjeta.nombre, [
      anteriores.length > 0 && campo('Consumo', cual),
      campo('Nombre', nombre), campo('Monto de cada cuota', monto),
      h('div', { class: 'mitades' }, campo('Primera cuota', primera), campo('Cuotas', cuotas)),
    ], {
      guardar: () => {
        const nom = leerNombre(nombre), n = leer(monto), k = leerCuotas(cuotas), c = elegido();
        if (!n) throw new Error('Falta el monto.');
        if (!/^\d{4}-\d{2}$/.test(primera.value)) throw new Error('Falta el mes de la primera cuota.');
        const m0 = primera.value + '-01';
        const ocupado = c && filasCuotas(c.id, m0, k, n).find((f) => (consumoEn(c.id, f.mes) || {}).monto);
        if (ocupado) throw new Error(`${c.nombre} ya tiene un monto en ${mesLargo(ocupado.mes)}.`);
        return guardar(async () => {
          let id = c && c.id;
          if (!c) {
            const orden = proximoOrden(S.consumos.filter((x) => x.tarjeta_id === tarjeta.id));
            id = (await ok(db.from('fin_consumos').insert({ tarjeta_id: tarjeta.id, nombre: nom, orden }).select().single())).id;
          }
          await ok(db.from('fin_consumo_montos').upsert(filasCuotas(id, m0, k, n)));
        }, 'Guardado');
      },
    });
  }
  function editarConsumo(consumo, tarjeta) {
    const actual = C.mesDe(C.hoy());
    const nombre = inTexto(consumo.nombre);
    const enActual = consumoEn(consumo.id, actual);
    dialogo('Editar ' + consumo.nombre, [
      campo('Nombre', nombre),
      !(enActual && enActual.monto) && h('button', { type: 'button', class: 'boton', onclick: () => { D.close(); agregarConsumo(tarjeta, consumo, actual); } }, 'Copiar a ' + mesLargo(actual).toLowerCase()),
      !enUnPago(consumo) && botonesOrden('fin_consumos', consumo, S.consumos.filter((x) => x.tarjeta_id === consumo.tarjeta_id && !enUnPago(x)), consumoVisible),
    ], {
      guardar: () => {
        const nom = leerNombre(nombre);
        return guardar(() => ok(db.from('fin_consumos').update({ nombre: nom }).eq('id', consumo.id)));
      },
      borrar: { confirmar: 'Borrar con todos sus meses', hacer: () => guardar(() => ok(db.from('fin_consumos').delete().eq('id', consumo.id))) },
    });
  }
  function editarTarjeta(t) {
    const nombre = inTexto(t && t.nombre), color = inColor(t ? t.color : 'gris'), recargo = inMonto(t ? t.recargo : 1.5), vence = inDia(t && t.vence_dia);
    dialogo(t ? 'Editar ' + t.nombre : 'Agregar tarjeta', [
      campo('Nombre', nombre), h('div', { class: 'mitades' }, campo('Costo de firma, en %', recargo), campo('Color', color)),
      campo('Día en que vence el resumen, para avisarte', vence), notaVence(vence),
      t && botonesOrden('fin_tarjetas', t, S.tarjetas),
    ], {
      guardar: () => {
        const fila = { nombre: leerNombre(nombre), color: color.value, recargo: leer(recargo, { vacio: 0, min: 0 }), vence_dia: leerDia(vence) };
        return guardar(() => ok(t ? db.from('fin_tarjetas').update(fila).eq('id', t.id)
          : db.from('fin_tarjetas').insert({ ...fila, orden: proximoOrden(S.tarjetas) })));
      },
      borrar: t && { confirmar: 'Borrar con todos sus consumos', hacer: () => guardar(() => ok(db.from('fin_tarjetas').delete().eq('id', t.id))) },
    });
  }
  const marcarPaga = (t, m, paga) => guardar(() => ok(paga
    ? db.from('fin_tarjeta_pagos').upsert({ tarjeta_id: t.id, mes: m })
    : db.from('fin_tarjeta_pagos').delete().eq('tarjeta_id', t.id).eq('mes', m)));

  // ---------- gráficos ----------
  const sv = (tag, atributos, ...hijos) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(atributos).forEach(([k, v]) => e.setAttribute(k, v));
    e.append(...hijos);
    return e;
  };
  const enCorto = (n) => (n >= 1e6 ? nfEdit.format(n / 1e6) + ' M' : n >= 1e3 ? nfEdit.format(n / 1e3) + ' mil' : num(n));
  // series: [{ nombre, clase, valores }], con null donde no hay dato
  // Con soloDetalle la serie no se dibuja y aparece al recorrer el gráfico; con area se rellena.
  // linea: { nombre, valor } es una altura fija, y rotulo, el punto que lleva su monto escrito.
  function graficoLineas({ titulo, controles, ms, series, formato, oculto, etiqueta, linea, rotulo, alLado = 0, alto = 280 }) {
    const datos = [...series.filter((s) => !s.soloDetalle).flatMap((s) => s.valores), linea && linea.valor].filter((v) => v != null);
    const caja = getComputedStyle($('vista')), util = $('vista').clientWidth - parseFloat(caja.paddingLeft) - parseFloat(caja.paddingRight);
    const ancho = Math.max(280, util - alLado);
    const izq = 58, der = 24, arriba = 12, abajo = 30;
    const max = Math.max(...datos, 1), min = Math.min(...datos, 0);
    const bruto = (max - min) / 4, escala = 10 ** Math.floor(Math.log10(bruto));
    const paso = [1, 2, 2.5, 5, 10].map((x) => x * escala).find((x) => x >= bruto);
    const piso = Math.floor(min / paso) * paso, techo = Math.ceil(max / paso) * paso;
    const x = (i) => izq + (ancho - izq - der) * i / (ms.length - 1);
    const y = (v) => arriba + (alto - arriba - abajo) * (techo - v) / (techo - piso);

    const svg = sv('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: ancho, height: alto, role: 'img', tabindex: '0', 'aria-label': etiqueta + ' Con las flechas se recorre mes a mes.' });
    for (let v = piso; v <= techo + paso / 2; v += paso) {
      svg.append(sv('line', { class: 'guia', x1: izq, x2: ancho - der, y1: y(v), y2: y(v) }),
        sv('text', { x: izq - 8, y: y(v) + 4, 'text-anchor': 'end' }, oculto ? '•••' : enCorto(v)));
    }
    const minimo = ms.length * 62 / (ancho - izq - der);
    const cada = [1, 2, 3, 6, 12, 24, 36].find((n) => n >= minimo) || 60;
    ms.forEach((m, i) => { if (i % cada === 0) svg.append(sv('text', { x: x(i), y: alto - 8, 'text-anchor': 'middle' }, mesCorto(m))); });
    const cursor = sv('line', { class: 'cursor', y1: arriba, y2: alto - abajo, visibility: 'hidden' });
    svg.append(cursor);
    const puntos = series.map((s) => {
      if (!s.soloDetalle && s.area) {
        const con = s.valores.map((v, i) => [v, i]).filter(([v]) => v != null);
        if (con.length > 1) svg.append(sv('path', { class: 'area', d: `M${x(con[0][1])} ${y(0)}` + con.map(([v, i]) => `L${x(i)} ${y(v)}`).join('') + `L${x(con[con.length - 1][1])} ${y(0)}Z` }));
      }
      if (!s.soloDetalle) svg.append(sv('path', { class: 'serie ' + s.clase, d: s.valores.map((v, i) => (v == null ? '' : `${i && s.valores[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join('') }));
      return sv('circle', { class: 'marca ' + s.clase, r: 4.5, visibility: 'hidden' });
    });
    if (linea) {
      svg.append(sv('line', { class: 'meta', x1: izq, x2: ancho - der, y1: y(linea.valor), y2: y(linea.valor) }),
        sv('text', { class: 'destacado', x: izq + 4, y: y(linea.valor) - 7 }, linea.nombre));
    }
    if (rotulo) {
      const { i, valor } = rotulo;
      svg.append(sv('circle', { class: 'marca total', r: 5, cx: x(i), cy: y(valor) }));
      if (!oculto) svg.append(sv('text', { class: 'destacado', x: x(i), y: y(valor) + 24, 'text-anchor': i > ms.length * 0.8 ? 'end' : 'middle' }, num(valor)));
    }
    svg.append(...puntos);

    const clave = (s) => h('span', { class: 'clave ' + s.clase });
    const detalle = h('div', { class: 'detalle', hidden: true, 'aria-live': 'polite' });
    let sel = -1;
    const ver = (i) => {
      sel = i;
      cursor.setAttribute('visibility', i < 0 ? 'hidden' : 'visible');
      puntos.forEach((p, k) => p.setAttribute('visibility', i < 0 || series[k].sinPunto || series[k].union === i || series[k].valores[i] == null ? 'hidden' : 'visible'));
      detalle.hidden = i < 0;
      if (i < 0) return;
      cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i));
      const con = series.filter((s) => s.valores[i] != null && s.union !== i); // union: donde una serie empieza sobre otra
      series.forEach((s, k) => { if (s.valores[i] != null) { puntos[k].setAttribute('cx', x(i)); puntos[k].setAttribute('cy', y(s.valores[i])); } });
      detalle.replaceChildren(h('p', { class: 'suave' }, mesLargo(ms[i])),
        ...con.map((s) => h('p', {}, clave(s), h('strong', {}, oculto ? '••••••' : formato(s.valores[i])), h('span', { class: 'suave' }, s.nombre))));
      const w = detalle.offsetWidth;
      detalle.style.left = Math.max(0, x(i) + 14 + w > ancho ? x(i) - 14 - w : x(i) + 14) + 'px';
    };
    const alPuntero = (e) => {
      const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * ancho / r.width;
      ver(Math.min(ms.length - 1, Math.max(0, Math.round((px - izq) / (ancho - izq - der) * (ms.length - 1)))));
    };
    svg.addEventListener('pointermove', alPuntero);
    svg.addEventListener('pointerdown', alPuntero);
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') ver(-1); });
    svg.addEventListener('blur', () => ver(-1));
    svg.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      ver(Math.min(ms.length - 1, Math.max(0, sel + d)));
    });
    return h('section', {}, h('div', { class: 'titulo' }, h('h2', {}, titulo), controles),
      h('div', { class: 'leyenda' }, series.filter((s) => !s.soloDetalle).map((s) => h('span', {}, clave(s), s.nombre))),
      h('div', { class: 'grafico' }, svg, detalle));
  }
  function graficoTarjetas(tarjetas) {
    const ms = mesesPlanilla();
    const series = tarjetas.map((t) => ({ nombre: t.nombre, clase: 'c-' + t.color, valores: ms.map((m) => C.tarjetaMes(S, t, m).total) }))
      .filter((s) => s.valores.some(Boolean));
    if (!series.length) return null;
    if (series.length > 1) series.push({ nombre: 'Total', clase: 'total', valores: ms.map((_, i) => series.reduce((a, s) => a + s.valores[i], 0)) });
    return graficoLineas({ titulo: 'Próximos meses', ms, series, formato: pesos, oculto: modo === 'mes' && ocultos.has('tarjetas'), etiqueta: 'Totales de tarjetas por mes.' });
  }
  let anchoPintado = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === anchoPintado) return;
    anchoPintado = window.innerWidth;
    if (solapa === 'tarjetas' || solapa === 'resumen') pintar();
  });

  function vistaTarjetas() {
    const actual = C.mesDe(C.hoy());
    const tarjetas = [...S.tarjetas].sort(porOrden);
    const consumos = (t) => S.consumos.filter((c) => c.tarjeta_id === t.id && consumoVisible(c)).sort(ordenConsumos);
    const boton = (c, m) => {
      const x = consumoEn(c.id, m);
      return h('button', {
        type: 'button', class: 'valor' + (x ? '' : ' vacio'), 'aria-label': `${c.nombre}, ${mesLargo(m)}: ${x ? num(x.monto) : 'sin monto'}`,
        onclick: () => editarCuota(c, m),
      }, x ? num(x.monto) : '–');
    };
    const acciones = [selectorModo(), h('button', { type: 'button', class: 'boton', 'aria-label': 'Agregar tarjeta', onclick: () => editarTarjeta(null) }, icono('mas'), 'Tarjeta')];
    const pct = (t) => nfEdit.format(t.recargo) + ' %';

    if (modo === 'mes') {
      const resumenes = tarjetas.map((t) => C.tarjetaMes(S, t, mes)), sumar = (k) => resumenes.reduce((a, r) => a + r[k], 0);
      const total = sumar('total'), vista = tarjetas.find((t) => t.id === tarjetaVista) || tarjetas[0];
      const estado = (t, r) => (r.paga ? 'Pagada' : venceEn(t, mes));
      // Hasta cuándo sigue, contando los meses seguidos que tienen monto.
      const hasta = (c) => {
        let m = mes;
        while ((consumoEn(c.id, C.masMeses(m, 1)) || {}).monto) m = C.masMeses(m, 1);
        return m === mes ? null : `Hasta ${mesLargo(m)}`;
      };
      return [portada({ mes: true, clave: 'tarjetas', titulo: 'Total de tarjetas', valor: total, detalle: total ? `Incluye ${pesos(total - sumar('sub'))} de costo de firma` : null, acciones }),
        // En el celular se ve una tarjeta por vez; en la PC, todas.
        tarjetas.length > 1 && h('section', { class: 'fichas', role: 'group', 'aria-label': 'Elegir tarjeta' }, tarjetas.map((t, i) => h('button', {
          type: 'button', 'aria-pressed': String(t === vista), onclick: () => { tarjetaVista = t.id; pintar(); },
        }, h('small', {}, t.nombre), h('strong', {}, num(resumenes[i].total)), h('small', {}, estado(t, resumenes[i]))))),
        h('section', { class: 'columnas tres' }, tarjetas.map((t, i) => {
          const r = resumenes[i];
          return h('div', { class: t === vista ? 'elegida' : 'otra' },
            h('div', { class: 'titulo' }, h('h2', {}, h('button', { type: 'button', class: 'nombre', onclick: () => editarTarjeta(t) }, punto(t.color), t.nombre)),
              botonMas('Consumo', 'Agregar consumo a ' + t.nombre, () => agregarConsumo(t))),
            !consumos(t).length && h('p', { class: 'chico suave' }, 'Sin consumos este mes.'),
            consumos(t).map((c) => h('div', { class: 'fila corta' },
              h('button', { type: 'button', class: 'nombre', onclick: () => editarConsumo(c, t) }, c.nombre, hasta(c) && h('small', {}, hasta(c))), boton(c, mes))),
            h('div', { class: 'renglones cierre' }, h('span', {}, 'Suma'), h('span', {}, pesos(r.sub)),
              h('span', {}, `Costo de firma, ${pct(t)}`), h('span', {}, pesos(r.total - r.sub)),
              h('strong', {}, 'Total'), h('strong', {}, pesos(r.total))),
            mes <= actual && tilde('Resumen pagado', inTilde(r.paga, { onchange: (e) => marcarPaga(t, mes, e.target.checked) })));
        })),
        tarjetas.length > 0 && h('section', { class: 'saldo-fijo' }, h('span', {}, 'Total de tarjetas'), h('strong', { class: 'num' }, ocultos.has('tarjetas') ? '••••••' : pesos(total))),
        graficoTarjetas(tarjetas)];
    }
    const ms = mesesPlanilla();
    return [portada({ mes: true, acciones }), h('div', { class: 'tabla-marco' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Consumo'), ms.map((m) => h('th', { scope: 'col', class: m === actual ? 'actual' : '' }, mesCorto(m))))),
      h('tbody', {}, tarjetas.map((t) => [
        h('tr', { class: 'grupo' }, h('th', { scope: 'row' }, t.nombre), h('td', { colSpan: ms.length })),
        consumos(t).map((c) => filaTabla({ nombre: c.nombre, color: t.color }, ms, (m) => boton(c, m), () => editarConsumo(c, t))),
        h('tr', {}, h('th', { scope: 'row' }, h('button', { type: 'button', class: 'suave', onclick: () => agregarConsumo(t) }, 'Agregar consumo')), h('td', { colSpan: ms.length })),
        h('tr', { class: 'suma' }, h('th', { scope: 'row' }, 'Suma'), ms.map((m) => h('td', {}, num(C.tarjetaMes(S, t, m).sub)))),
        h('tr', { class: 'suma' }, h('th', { scope: 'row' }, `Con ${pct(t)} de firma`), ms.map((m) => h('td', {}, num(C.tarjetaMes(S, t, m).total)))),
      ])),
      h('tfoot', {}, h('tr', { class: 'grupo' }, h('th', { scope: 'row' }, 'Total'), ms.map((m) => h('td', {}, num(tarjetas.reduce((a, t) => a + C.tarjetaMes(S, t, m).total, 0)))))))), graficoTarjetas(tarjetas)];
  }

  // ---------- resumen ----------
  const TIPOS = [['compra', 'Compré dólares'], ['uso', 'Usé o vendí dólares'], ['inversion', 'Invertí pesos'], ['rescate', 'Retiré de inversiones, en pesos']];
  const enDolares = (tipo) => tipo === 'compra' || tipo === 'uso';
  const montoAhorro = (a) => (enDolares(a.tipo) ? usd(a.monto) : pesos(a.monto));
  let horizonte = 12;

  const lugaresAhorro = () => [...new Set([...S.cuentas.filter((c) => c.seccion === 'usd_invertido').map((c) => c.nombre), ...S.ahorros.map((x) => x.lugar)])].filter(Boolean).sort();

  function editarAhorro(a, m) {
    const tipo = inOpciones(TIPOS, a ? a.tipo : 'inversion'), monto = inMonto(a && a.monto), lugar = inTexto(a && a.lugar, { list: 'lugares' });
    const cuando = h('input', { type: 'month', value: (a ? a.mes : m).slice(0, 7), max: C.hoy().slice(0, 7), required: true });
    const titulo = h('span'), campoLugar = campo('Dónde', lugar);
    const ajustar = () => { titulo.textContent = enDolares(tipo.value) ? 'Monto en dólares' : 'Monto en pesos'; campoLugar.hidden = enDolares(tipo.value); };
    tipo.addEventListener('change', ajustar);
    ajustar();
    dialogo(a ? 'Editar movimiento' : 'Registrar movimiento', [
      campo('Qué hice', tipo), campo(titulo, monto), campoLugar, campo('Mes', cuando),
      h('datalist', { id: 'lugares' }, lugaresAhorro().map((x) => h('option', { value: x }))),
    ], {
      guardar: () => {
        const n = leer(monto);
        if (!(n > 0)) throw new Error('El monto tiene que ser mayor que cero.');
        if (!/^\d{4}-\d{2}$/.test(cuando.value) || cuando.value > C.hoy().slice(0, 7)) throw new Error('Elegí un mes que no sea futuro.');
        const fila = { mes: cuando.value + '-01', tipo: tipo.value, monto: n, lugar: enDolares(tipo.value) ? '' : lugar.value.trim() };
        return guardar(() => ok(a ? db.from('fin_movimientos').update(fila).eq('id', a.id) : db.from('fin_movimientos').insert(fila)), 'Guardado');
      },
      borrar: a && { hacer: () => guardar(() => ok(db.from('fin_movimientos').delete().eq('id', a.id))) },
    });
  }
  // Los movimientos de un mes de una columna del Resumen, con un campo para sumar otro a lo que ya hay.
  const COLUMNAS_AHORRO = {
    inversion: { titulo: 'Invertí', tipos: ['inversion', 'rescate'], resta: 'rescate' },
    compra: { titulo: 'Compré', tipos: ['compra'] },
    uso: { titulo: 'Usé', tipos: ['uso'] },
  };
  const sumaAhorro = (m, k) => S.ahorros.filter((a) => a.mes === m && COLUMNAS_AHORRO[k].tipos.includes(a.tipo)).reduce((n, a) => n + (a.tipo === COLUMNAS_AHORRO[k].resta ? -a.monto : a.monto), 0);
  function verAhorros(m, k) {
    const { titulo, tipos, resta } = COLUMNAS_AHORRO[k], filas = S.ahorros.filter((a) => a.mes === m && tipos.includes(a.tipo));
    const formato = enDolares(k) ? usd : pesos, total = sumaAhorro(m, k), ultima = filas.filter((a) => a.tipo === k).pop();
    const mas = inMonto(null), lugar = inTexto(ultima && ultima.lugar, { list: 'lugares' }), nota = h('p', { class: 'chico suave' });
    const ver = () => {
      const n = C.leerNumero(mas.value);
      nota.textContent = n > 0 ? `El mes queda en ${formato(C.r2(total + n))}.` : filas.length ? 'Tocá un movimiento para corregirlo o borrarlo.' : '';
    };
    mas.addEventListener('input', ver);
    ver();
    dialogo(`${titulo} en ${mesLargo(m).toLowerCase()}`, [
      filas.length > 0 && h('div', { class: 'renglones' }, filas.map((a) => [
        h('button', { type: 'button', class: 'enlace movimiento', onclick: () => { D.close(); editarAhorro(a); alCerrar = () => verAhorros(m, k); } }, a.tipo === 'rescate' ? 'Retiré' + (a.lugar ? ' de ' + a.lugar : '') : a.lugar || titulo),
        h('span', {}, (a.tipo === resta ? '−' : '') + formato(a.monto))]),
      h('strong', {}, 'Total del mes'), h('strong', {}, formato(total))),
      campo(enDolares(k) ? 'Sumar, en dólares' : 'Sumar, en pesos', mas), !enDolares(k) && campo('Dónde', lugar), nota,
      h('datalist', { id: 'lugares' }, lugaresAhorro().map((x) => h('option', { value: x }))),
    ].filter(Boolean), {
      textoGuardar: 'Sumar',
      guardar: () => {
        const n = leer(mas);
        if (!(n > 0)) throw new Error('El monto tiene que ser mayor que cero.');
        return guardar(() => ok(db.from('fin_movimientos').insert({ mes: m, tipo: k, monto: n, lugar: enDolares(k) ? '' : lugar.value.trim() })), 'Sumado');
      },
    });
  }
  function editarCierre(m) {
    const actual = m === C.mesDe(C.hoy()), c = S.cierres.find((x) => x.mes === m) || {};
    const cot = inMonto(c.cotizacion), comentario = inTexto(c.comentario, { maxlength: '200' });
    const p = inMonto(c.pesos), l = inMonto(c.liquido_usd), i = inMonto(c.invertido_usd);
    const abrir = (fn) => { D.close(); fn(); };
    dialogo(mesLargo(m), [
      h('div', {}, S.ahorros.filter((a) => a.mes === m).map((a) => h('div', { class: 'fila' }, h('span'),
        h('button', { type: 'button', class: 'nombre', onclick: () => abrir(() => editarAhorro(a)) }, TIPOS.find(([k]) => k === a.tipo)[1] + (a.lugar ? ', ' + a.lugar : '')),
        h('span', { class: 'num' }, montoAhorro(a))))),
      h('button', { type: 'button', class: 'boton', onclick: () => abrir(() => editarAhorro(null, m)) }, 'Sumar un movimiento'),
      actual ? h('p', { class: 'chico suave' }, 'Los saldos y el dólar de este mes salen de las otras pestañas. Al terminar el mes queda guardado lo último.')
        : [campo('Cotización del dólar en el mes', cot), campo('Pesos al cierre', p), h('div', { class: 'mitades' }, campo('Dólares líquidos', l), campo('Dólares invertidos', i))],
      campo('Comentario', comentario),
    ], {
      guardar: () => {
        const n = leer(cot);
        if (n != null && n <= 0) throw new Error('La cotización tiene que ser mayor que cero.');
        const fila = { mes: m, comentario: comentario.value.trim() };
        if (!actual) Object.assign(fila, { cotizacion: n, pesos: leer(p), liquido_usd: leer(l), invertido_usd: leer(i) });
        return guardar(() => ok(db.from('fin_cierres').upsert(fila)), 'Guardado');
      },
    });
  }

  // Detalle de lo gastado en un mes. Los meses cerrados se corrigen acá mismo.
  function verGastos(m) {
    const actual = C.mesDe(C.hoy()), cerrado = m < actual, filas = C.gastosDe(S, m, actual);
    const suma = (k) => filas.reduce((a, f) => a + f[k], 0);
    const sinMarcar = filas.filter((f) => !f.de_a_poco && !f.gastado);
    const abrir = (f) => {
      D.close();
      const id = Number(f.clave.slice(1));
      if (cerrado) corregirGasto(f);
      else if (f.clave[0] === 't') pagarTarjeta(S.tarjetas.find((t) => t.id === id), m);
      else editarMonto(S.items.find((i) => i.id === id), m);
      alCerrar = () => verGastos(m);
    };
    dialogo('Gastos de ' + mesLargo(m).toLowerCase(), [
      h('p', {}, h('strong', {}, pesos(suma('gastado'))), h('span', { class: 'suave' }, ` gastados de ${pesos(suma('previsto'))} previstos`)),
      filas.length ? h('table', { class: 'detalle-gastos' },
        h('thead', {}, h('tr', {}, ['Ítem', 'Gastado', 'Previsto'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, filas.map((f) => h('tr', {},
          h('th', { scope: 'row' }, h('button', { type: 'button', onclick: () => abrir(f) }, punto(f.color), h('span', {}, f.nombre))),
          h('td', {}, f.gastado ? num(f.gastado) : '–'), h('td', { class: 'suave' }, num(f.previsto)))))) : h('p', { class: 'suave' }, 'Sin gastos cargados.'),
      sinMarcar.length > 0 && h('p', { class: 'chico suave' }, `${sinMarcar.length === 1 ? 'Hay un gasto sin marcar como pagado' : `Hay ${sinMarcar.length} gastos sin marcar como pagados`}, por ${pesos(sinMarcar.reduce((a, f) => a + f.previsto, 0))}. No ${sinMarcar.length === 1 ? 'está sumado' : 'están sumados'}. Tocá el nombre para ${cerrado ? 'corregirlo' : 'marcarlo'}.`),
    ], {});
  }
  function pagarTarjeta(t, m) {
    const paga = inTilde(C.tarjetaMes(S, t, m).paga);
    dialogo(`${t.nombre}, ${mesLargo(m)}`, [h('p', {}, pesos(C.tarjetaMes(S, t, m).total)), tilde('Resumen pagado', paga)], { guardar: () => marcarPaga(t, m, paga.checked) });
  }
  function corregirGasto(f) {
    const gastado = inMonto(f.gastado || f.previsto);
    dialogo(`${f.nombre}, ${mesLargo(f.mes)}`, [campo('Gastado en el mes', gastado), h('p', { class: 'chico suave' }, `Previsto: ${pesos(f.previsto)}`)], {
      guardar: () => {
        const n = leer(gastado, { vacio: 0, min: 0 });
        return guardar(() => ok(db.from('fin_gastos').upsert({ ...f, gastado: n })), 'Guardado');
      },
    });
  }

  function editarMeta() {
    const { meta_usd: meta, meta_mes: mes } = S.config;
    const monto = inMonto(meta), cuando = h('input', { type: 'month', value: (mes || '').slice(0, 7), min: C.masMeses(C.mesDe(C.hoy()), 1).slice(0, 7) });
    const poner = (fila) => guardar(() => ok(db.from('fin_config').update(fila).eq('id', true)));
    dialogo('Meta de ahorro', [
      campo('Cuánto querés tener, en dólares', monto), campo('Para cuándo (opcional)', cuando),
      h('p', { class: 'chico suave' }, 'Cuenta el ahorro total: líquido más invertido.'),
    ], {
      guardar: () => {
        const n = leer(monto, { min: 0 });
        if (!n) throw new Error('Escribí la meta en dólares.');
        if (!/^(\d{4}-\d{2})?$/.test(cuando.value)) throw new Error('Escribí el mes como 2028-06.');
        if (cuando.value && cuando.value + '-01' <= C.mesDe(C.hoy())) throw new Error('Elegí un mes que todavía no haya empezado.');
        return poner({ meta_usd: n, meta_mes: cuando.value ? cuando.value + '-01' : null });
      },
      borrar: meta && { texto: 'Quitar meta', hacer: () => poner({ meta_usd: null, meta_mes: null }) },
    });
  }
  function panelMeta(hoy, ritmo, tapar) {
    const { meta_usd: meta, meta_mes: metaMes } = S.config;
    if (!meta) {
      return h('section', {}, titulo2('Meta de ahorro'),
        h('p', { class: 'suave' }, 'Poné un monto en dólares y mirá en qué mes llegarías.'),
        h('button', { type: 'button', class: 'boton', onclick: editarMeta }, 'Poner una meta'));
    }
    const m = C.metaAhorro({ meta, metaMes, total: hoy.total, ritmo, actual: hoy.mes });
    const pasada = metaMes && metaMes <= hoy.mes && m.falta > 0;
    const renglon = (a, b) => [h('span', {}, a), h('span', { class: 'fuerte' }, b)];
    const falta = (o) => (o.extra > 0.5 ? `${tapar(usd(o.extra))} más que tu ritmo de ahora` : 'te alcanza con tu ritmo de ahora');
    return h('section', { class: 'meta-ahorro' },
      titulo2('Meta: ' + tapar(usd(meta)), h('button', { type: 'button', class: 'sumar', onclick: editarMeta }, 'Cambiar')),
      h('progress', { max: '100', value: String(Math.max(0, Math.min(100, (hoy.total / meta) * 100))), 'aria-label': 'Avance hacia la meta' }),
      m.falta === 0 ? h('p', {}, '¡Llegaste a tu meta!') : [
        h('div', { class: 'renglones' }, renglon('Te faltan', tapar(usd(m.falta))),
          renglon('A tu ritmo llegás en', m.llega ? mesLargo(m.llega) : 'Sin fecha')),
        !m.llega && h('p', { class: 'chico suave' }, ritmo == null ? 'Todavía no hay meses cerrados para calcular tu ritmo.' : 'Con tu ritmo de ahora no llegarías.'),
        pasada && h('p', { class: 'chico suave' }, `El mes que elegiste, ${mesLargo(metaMes)}, ya empezó. Tocá Cambiar para poner otro.`),
        m.opciones.length > 0 && [h('h3', {}, metaMes ? 'Para llegar cuando querés' : m.llega ? 'Para llegar antes' : 'Para llegar'),
          h('div', { class: 'renglones' }, m.opciones.map((o) => [
            h('span', {}, `En ${mesLargo(o.mes)}`), h('span', { class: 'fuerte' }, tapar(usd(o.porMes))),
            h('small', { class: 'entero' }, `por mes: ${falta(o)}`)]))],
      ]);
  }
  function vistaResumen() {
    const { filas, ritmo, meses } = C.resumen(S, C.hoy());
    const hoy = filas[filas.length - 1], oculto = ocultos.has('resumen');
    const tapar = (t) => (oculto ? '••••••' : t);
    const saldos = hoy.conPesos == null ? [] : C.proyeccionGastos(S, C.hoy(), 120), ultimo = saldos.filter((x) => !x.estimado).at(-1);
    const futuro = ritmo == null && !ultimo ? 0 : horizonte;
    const ms = [...filas.map((f) => f.mes), ...Array.from({ length: futuro }, (_, i) => C.masMeses(hoy.mes, i + 1))];
    const serie = (nombre, clase, de) => ({ nombre, clase, valores: ms.map((_, i) => (filas[i] ? de(filas[i]) : null)) });
    const series = [{ ...serie('Ahorro total', 'total', (f) => f.total), area: true }, serie('Con los pesos', 'c-azul', (f) => f.conPesos),
      { ...serie('Líquido', 'c-verde', (f) => f.liquido), soloDetalle: true }, { ...serie('Invertido', 'c-amarillo', (f) => f.invertido), soloDetalle: true },
      { ...serie('Pesos en dólares', 'c-azul', (f) => f.pesosUsd), soloDetalle: true }];
    if (ritmo != null) series.push({ nombre: 'Proyección del ahorro', clase: 'total punteada', valores: ms.map((_, i) => (i < filas.length - 1 ? null : hoy.total + ritmo * (i - filas.length + 1))) });
    if (ultimo) {
      const futuros = (de, hoyMismo) => ms.map((_, i) => { const n = i - filas.length; return n === -1 ? hoyMismo : n >= 0 && saldos[n] ? de(saldos[n]) : null; });
      const corte = filas.length + saldos.indexOf(ultimo); // el último mes cargado
      series.push({ nombre: 'Con el saldo de Gastos', clase: 'c-azul punteada', valores: futuros((x) => (x.estimado ? null : x.total), hoy.conPesos) },
        ...(ms.length - 1 > corte && saldos.length > saldos.indexOf(ultimo) + 1 ? [{ nombre: 'Con Gastos, estimado', clase: 'c-azul punteada estimada', union: corte, valores: futuros((x) => (x.estimado || x === ultimo ? x.total : null), null) }] : []),
        { nombre: 'Saldo del mes en Gastos', clase: 'c-azul', valores: futuros((x) => x.queda, null), soloDetalle: true, sinPunto: true });
    }
    const PLAZOS = [[12, '12 meses'], [24, '2 años'], [60, '5 años'], [120, '10 años']];
    const cifra = (n, formato = num) => (n == null ? '–' : formato(n));
    const cambio = (n) => h('td', { class: n < -0.5 ? 'negativo' : '' }, n == null ? '–' : (n > 0.5 ? '+' : n < -0.5 ? '−' : '') + num(Math.abs(n)));
    const total = (de) => filas.reduce((a, f) => a + (de(f) || 0), 0);
    const columnas = ['Mes', 'Pesos al cierre', 'Pesos en u$s', 'Gasté $', 'Compré u$s', 'Usé u$s', 'Líquido u$s', 'Cambio', 'Invertí $', 'Invertido u$s', 'Cambio', 'Resultado u$s', 'Ahorro u$s', 'Cambio', 'Con pesos u$s', 'Dólar', 'Comentario'];
    const celdaAhorro = (f, k) => h('td', {}, h('button', { type: 'button', class: 'valor enlace', 'aria-label': `${COLUMNAS_AHORRO[k].titulo} en ${mesLargo(f.mes)}: ${f[k] ? num(f[k]) : 'nada'}. Ver o sumar`, onclick: () => verAhorros(f.mes, k) }, f[k] ? num(f[k]) : '–'));
    const conSigno = (n) => (n > 0.5 ? '+' : n < -0.5 ? '−' : '') + num(Math.abs(n));
    const meta = S.config.meta_usd, lado = window.innerWidth >= 1100;
    const maximo = Math.max(hoy.total, ...series.filter((s) => !s.soloDetalle).flatMap((s) => s.valores));
    return [
      portada({ clave: 'resumen', titulo: 'Ahorro total', simbolo: 'u$s', valor: hoy.total, detalle: hoy.cambioTotal != null && `${conSigno(hoy.cambioTotal)} en ${fechaMes(hoy.mes, { month: 'long' })}`,
        acciones: h('button', { type: 'button', class: 'boton principal', onclick: () => editarAhorro(null, hoy.mes) }, icono('mas'), 'Registrar movimiento') }),
      !oculto && partes([['Líquido', hoy.liquido], ['Invertido', hoy.invertido], hoy.pesosUsd > 0 && ['Pesos en dólares', hoy.pesosUsd]].filter(Boolean)),
      !oculto && hoy.conPesos != null && h('p', { class: 'con-pesos' }, 'Con tus pesos sumarías ', h('strong', {}, usd(hoy.conPesos)),
        h('small', {}, `${pesos(hoy.pesos)} al dólar de venta, ${pesos(hoy.cotizacion)}${C.adelantos(S, hoy.mes).length ? '. Sin lo ya cobrado para después' : ''}`)),
      h('div', { class: 'progreso' },
        ms.length > 1 && graficoLineas({
          titulo: 'Progreso, en dólares', ms, series, formato: usd, oculto, etiqueta: 'Ahorro en dólares por mes y su proyección.', ...(lado && { alLado: 340, alto: 440 }),
          // Una meta muy lejana aplastaría la curva: ahí se ve solo en su panel.
          linea: meta && meta <= maximo * 1.6 ? { nombre: oculto ? 'Meta' : 'Meta ' + num(meta), valor: meta } : null,
          rotulo: hoy.total != null && { i: filas.length - 1, valor: hoy.total },
          controles: futuro > 0 && h('div', { class: 'modo', role: 'group', 'aria-label': 'Plazo de la proyección' }, PLAZOS.map(([n, t]) => h('button', {
            type: 'button', 'aria-pressed': String(horizonte === n), onclick: () => { horizonte = n; pintar(); } }, t))),
        }),
        h('div', {}, panelMeta(hoy, ritmo, tapar),
          ritmo != null && h('section', {}, titulo2('Si seguís a este ritmo'),
            h('div', { class: 'renglones lineas' }, PLAZOS.map(([n, t]) => [h('span', {}, `En ${t}`), h('span', { class: 'fuerte' }, tapar(usd(hoy.total + ritmo * n)))])),
            h('p', { class: 'chico suave' }, `Usa el promedio de los últimos ${meses === 1 ? 'mes cerrado' : meses + ' meses cerrados'}: ${tapar(usd(ritmo))} por mes, con el resultado de las inversiones incluido. Es una estimación${meses < 12 ? ' y con tan pocos meses puede cambiar mucho' : ''}.`)),
          ultimo && h('section', {}, titulo2('Con el saldo de Gastos'),
            h('div', { class: 'renglones lineas' }, (saldos.length < 12 ? [[ultimo, `En ${mesLargo(ultimo.mes)}`]] : PLAZOS.map(([n, t]) => [saldos[n - 1], `En ${t}`])).filter(([x]) => x).map(([x, t]) => [
              h('span', {}, t, x.estimado && h('small', {}, 'Estimado')), h('span', { class: 'fuerte' }, tapar(usd(x.total)))])),
            h('p', { class: 'chico suave' }, `Parte de tus dólares y tus pesos de hoy, y suma lo que te queda cada mes en Gastos, pasado a dólares. Lo que compres o inviertas sale de ese saldo, así que no se suma aparte. Supone que el dólar sube ${nfEdit.format(S.config.ipc_mensual)} % por mes, como el IPC de tus proyecciones. Sale de lo que cargaste hasta ${mesLargo(ultimo.mes)}.`),
            saldos.some((x) => x.estimado) && h('p', { class: 'chico suave' }, `Desde ahí es una estimación más gruesa: repite en dólares tu último año cargado, con aguinaldos y bono. No cuenta alquileres con el contrato terminado ni gastos de tarjeta que todavía no cargaste.`)))),
      h('section', { class: 'mes-a-mes' }, titulo2('Mes a mes', h('button', { type: 'button', class: 'sumar solo-celular', 'aria-expanded': String(verTabla), onclick: () => { verTabla = !verTabla; pintar(); } }, verTabla ? 'Ver menos' : 'Ver todo')),
        // En el celular, lo principal de los últimos meses; la tabla completa se abre con "Ver todo".
        !verTabla && h('div', { class: 'solo-celular' }, [...filas].reverse().slice(0, 4).map((f) => h('div', { class: 'fila corta' },
          h('div', {}, h('button', { type: 'button', class: 'nombre', onclick: () => editarCierre(f.mes) }, h('span', { class: 'mayuscula' }, mesLargo(f.mes)), f.enCurso && h('small', {}, 'En curso')),
            f.gastado != null && h('button', { type: 'button', class: 'enlace chico', onclick: () => verGastos(f.mes) }, 'Gasté ' + pesos(f.gastado)),
            ['inversion', 'compra'].filter((k) => f[k] || f.enCurso).map((k) => h('button', { type: 'button', class: 'enlace chico', onclick: () => verAhorros(f.mes, k) }, k === 'compra' ? 'Compré ' + usd(f.compra) : 'Invertí ' + pesos(f.inversion)))),
          h('p', { class: 'valor' }, cifra(f.total), f.cambioTotal != null && h('small', { class: f.cambioTotal < -0.5 ? 'negativo' : 'sube' }, conSigno(f.cambioTotal))))))),
      h('div', { class: 'tabla-marco' + (verTabla ? '' : ' solo-pc') }, h('table', { class: 'tabla-simple' },
        h('thead', {}, h('tr', {}, columnas.map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, [...filas].reverse().map((f) => h('tr', {},
          h('th', { scope: 'row' }, h('button', { type: 'button', onclick: () => editarCierre(f.mes) }, mesCorto(f.mes) + (f.enCurso ? ', en curso' : ''))),
          h('td', {}, cifra(f.pesos)), h('td', {}, cifra(f.pesosUsd)),
          h('td', {}, f.gastado == null ? '–' : h('button', { type: 'button', class: 'valor enlace', 'aria-label': `Gastos de ${mesLargo(f.mes)}: ${num(f.gastado)}. Ver detalle`, onclick: () => verGastos(f.mes) }, num(f.gastado))),
          celdaAhorro(f, 'compra'), celdaAhorro(f, 'uso'),
          h('td', { class: f.estimado ? 'proyectado' : '' }, cifra(f.liquido)), cambio(f.cambioLiquido),
          celdaAhorro(f, 'inversion'), h('td', {}, cifra(f.invertido)), cambio(f.cambioInvertido), cambio(f.resultado),
          h('td', { class: 'fuerte' }, cifra(f.total)), cambio(f.cambioTotal), h('td', {}, cifra(f.conPesos)), h('td', {}, cifra(f.cotizacion)), h('td', { class: 'comentario' }, f.comentario))),
        h('tr', { class: 'grupo' }, h('th', { scope: 'row' }, 'Suma'), h('td'), h('td'), h('td', {}, num(total((f) => f.gastado))), h('td', {}, num(total((f) => f.compra))), h('td', {}, num(total((f) => f.uso))), h('td'), h('td'),
          h('td', {}, num(total((f) => f.inversion))), h('td'), h('td'), cambio(total((f) => f.resultado)), h('td'), h('td'), h('td'), h('td'), h('td'))))),
      h('p', { class: 'chico suave' + (verTabla ? '' : ' solo-pc') }, 'Pesos en u$s: los dólares que podrías comprar con los pesos del cierre, al valor de venta de ese mes. Resultado: lo que cambió lo invertido, menos los pesos que pusiste ese mes pasados a dólares. En cursiva, el líquido estimado con tus compras y usos, en los meses sin cierre. Tocá un mes para editarlo, lo gastado para ver el detalle, o lo que invertiste, compraste o usaste para sumar más. Los gastos se registran desde enero de 2027.'),
    ];
  }

  // ---------- alquileres ----------
  const pcAlquiler = (n) => nf(2).format(n) + ' %';
  const cambiarA = (abrir) => { D.close(); abrir(); };
  const plazo = ({ desde, hasta }) => { // "sept a nov 26", o "dic 26 a feb 27" si cambia el año
    if (hasta === desde) return mesCorto(desde);
    return `${desde.slice(0, 4) === hasta.slice(0, 4) ? fechaMes(desde, { month: 'short' }) : mesCorto(desde)} a ${mesCorto(hasta)}`;
  };
  function seccionAlquileres() {
    const actual = C.mesDe(C.hoy());
    return [
      S.alquileres.map((a) => {
        const t = C.tramosAlquiler(S, a).find((x) => actual >= x.desde && actual <= x.hasta);
        return h('button', { type: 'button', class: 'boton fila-alquiler', onclick: () => cambiarA(() => verAlquiler(a)) },
          h('span', {}, a.nombre), h('span', { class: 'chico suave' }, t ? `Neto ${pesos(t.neto)}` : actual < a.inicio ? `Empieza en ${mesLargo(a.inicio)}` : 'Terminado'));
      }),
      h('button', { type: 'button', class: 'boton', onclick: () => cambiarA(() => editarAlquiler(null)) }, 'Agregar alquiler'),
    ].flat();
  }
  function verAlquiler(a) {
    const tramos = C.tramosAlquiler(S, a), actual = C.mesDe(C.hoy()), t = tramos.find((x) => actual >= x.desde && actual <= x.hasta), proximo = tramos.find((x) => x.desde > actual);
    const volver = () => { const x = S.alquileres.find((y) => y.id === a.id); if (x) verAlquiler(x); };
    dialogo(a.nombre, [
      t && h('p', { class: 'resumen-dias' }, h('strong', {}, pesos2(t.neto)), `Neto de este mes: ${pesos2(t.bruto)}${a.comision ? ` menos ${pesos2(t.comision)} de comisión (${pcAlquiler(a.comision)})` : ''}.`),
      h('p', { class: 'chico suave' }, `Contrato de ${a.meses} meses, de ${mesLargo(a.inicio)} a ${mesLargo(tramos[tramos.length - 1].hasta)}.${proximo && proximo.suba != null ? ` Próximo ajuste: ${mesLargo(proximo.desde)}.` : ''}`),
      h('table', { class: 'detalle-gastos alquiler' },
        h('thead', {}, h('tr', {}, ['Meses', 'Ajuste', 'Alquiler', 'Neto'].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, tramos.map((x) => h('tr', { class: (x === t ? 'vigente' : '') + (x.estimado ? ' estimado' : '') },
          h('th', { scope: 'row' }, x.suba == null ? h('span', { class: 'sin-ajuste' }, plazo(x)) : h('button', { type: 'button', onclick: () => cambiarA(() => { editarAjuste(a, x); alCerrar = volver; }) }, plazo(x))),
          h('td', {}, x.suba == null ? '–' : pcAlquiler(x.suba)), h('td', {}, num(x.bruto)), h('td', {}, num(x.neto)))))),
      h('div', { class: 'renglones' }, h('span', {}, 'Neto de todo el contrato'), h('strong', {}, pesos(tramos.reduce((s, x) => s + x.neto * x.meses, 0)))),
      h('p', { class: 'chico suave' }, `En cursiva, lo estimado con tu IPC de ${nfEdit.format(S.config.ipc_mensual)} % hasta que se publique. Tocá un ajuste para ver su cuenta o cargar el monto real.`),
      h('button', { type: 'button', class: 'boton', onclick: () => cambiarA(() => { editarAlquiler(a); alCerrar = volver; }) }, 'Editar contrato'),
    ].filter(Boolean), {});
  }
  function editarAjuste(a, t) {
    const real = inMonto(t.real), factor = (t.ipcs.reduce((f, x) => f * (1 + x.valor / 100), 1) - 1) * 100;
    dialogo(`Ajuste de ${mesLargo(t.desde)}`, [
      h('div', { class: 'renglones' }, t.ipcs.map((x) => [h('span', {}, `IPC de ${mesLargo(x.mes)}${x.estimado ? ', estimado' : ''}`), h('span', {}, pcAlquiler(x.valor))]),
        h('strong', {}, 'Acumulado'), h('strong', {}, pcAlquiler(factor)), h('span', {}, 'Alquiler calculado'), h('span', {}, pesos2(t.calculado))),
      campo('Monto real de la inmobiliaria, si es otro', real),
      h('p', { class: 'chico suave' }, 'Es el alquiler antes de la comisión. Los ajustes siguientes parten de ese monto. Dejalo vacío para usar el calculado.'),
    ], {
      guardar: () => {
        const n = leer(real, { min: 0.01 }), tabla = db.from('fin_alquiler_valores');
        return guardar(() => ok(n == null ? tabla.delete().eq('alquiler_id', a.id).eq('mes', t.desde) : tabla.upsert({ alquiler_id: a.id, mes: t.desde, monto: n })), 'Guardado');
      },
    });
  }
  function editarAlquiler(a) {
    const nombre = inTexto(a ? a.nombre : ''), inicio = h('input', { type: 'month', value: (a ? a.inicio : C.mesDe(C.hoy())).slice(0, 7), required: true });
    const entero = (v, min, max) => h('input', { type: 'number', inputmode: 'numeric', min, max, step: '1', required: true, value: v });
    const meses = entero(a ? a.meses : 24, 1, 120), cada = entero(a ? a.ajuste_cada : 3, 0, 24);
    const monto = inMonto(a && a.monto), comision = inMonto(a ? a.comision : null);
    const ingresos = S.items.filter((i) => i.tipo === 'ingreso').sort(porOrden), sugerido = ingresos.find((i) => /alquiler/i.test(i.nombre));
    const destino = inOpciones([['', 'No sumarlo a Gastos'], ...ingresos.map((i) => [String(i.id), i.nombre])], String((a ? a.item_id : sugerido && sugerido.id) || ''));
    // Los meses futuros que dejan de estar en el contrato salen de Gastos. Lo cobrado queda.
    const limpiar = async (despues) => {
      if (!a || a.item_id == null) return;
      const S2 = { ...S, alquileres: S.alquileres.filter((x) => x.id !== a.id).concat(despues || []) }, actual = C.mesDe(C.hoy());
      const sobran = S.montos.filter((m) => m.item_id === a.item_id && m.mes >= actual && !m.hecho && C.alquilerMes(S, a.item_id, m.mes) && !C.alquilerMes(S2, a.item_id, m.mes)).map((m) => m.mes);
      if (sobran.length) await ok(db.from('fin_montos').delete().eq('item_id', a.item_id).in('mes', sobran));
    };
    dialogo(a ? 'Editar contrato' : 'Agregar alquiler', [
      campo('Nombre', nombre),
      h('div', { class: 'mitades' }, campo('Primer mes', inicio), campo('Duración, en meses', meses)),
      h('div', { class: 'mitades' }, campo('Alquiler inicial', monto), campo('Comisión, %', comision)),
      campo('Ajuste por IPC cada cuántos meses (0: sin ajuste)', cada),
      campo('Sumar el neto en Gastos como', destino),
      h('p', { class: 'chico suave' }, 'El neto reemplaza lo cargado en ese ingreso durante el contrato, desde el mes que viene.'),
    ], {
      guardar: () => {
        if (!inicio.value) throw new Error('Falta el primer mes.');
        const n = leer(monto, { min: 0.01 }), pc = leer(comision, { vacio: 0, min: 0 });
        if (n == null) throw new Error('Falta el alquiler inicial.');
        if (pc >= 100) throw new Error('La comisión va de 0 a 100 %.');
        if (destino.value && S.sueldo.some((x) => x.item_id === Number(destino.value))) throw new Error('Ese ingreso ya lo usa tu sueldo. Elegí otro.');
        const fila = { nombre: leerNombre(nombre), inicio: inicio.value + '-01', meses: Number(meses.value), monto: n, ajuste_cada: Number(cada.value), comision: pc, item_id: destino.value ? Number(destino.value) : null };
        return guardar(async () => {
          if (!a) { await ok(db.from('fin_alquileres').insert(fila)); return; }
          await ok(db.from('fin_alquileres').update(fila).eq('id', a.id));
          await limpiar({ ...a, ...fila });
        }, 'Guardado');
      },
      borrar: a && { confirmar: 'Borrar también lo previsto en Gastos', hacer: () => guardar(async () => { await limpiar(null); await ok(db.from('fin_alquileres').delete().eq('id', a.id)); }, 'Borrado') },
    });
  }
  // Al tocar el monto en Gastos: de qué contratos sale, y si ya se cobró.
  // Lo que entró de verdad en un ingreso calculado: arranca en lo previsto y, una vez cobrado, no se
  // recalcula. Al desmarcarlo vuelve a lo previsto.
  function cobroReal(item, m, fila, previsto) {
    const hecho = inTilde(fila.hecho), monto = inMonto(fila.monto), caja = campo('Cuánto cobré', monto);
    const ver = () => { caja.hidden = !hecho.checked; };
    hecho.addEventListener('change', ver);
    ver();
    return {
      campos: [tilde('Ya lo cobré', hecho), caja, h('p', { class: 'chico suave' }, `Previsto: ${pesos2(previsto)}. Si cobraste otro monto, cambia solo este mes.`)],
      leer: () => {
        const n = hecho.checked ? leer(monto, { min: 0.01 }) : previsto;
        if (n == null) throw new Error('Falta cuánto cobraste.');
        return { hecho: hecho.checked, monto: n };
      },
      anotar: async (x) => {
        if (x.hecho !== fila.hecho || (x.hecho && x.monto !== fila.monto)) await ok(db.from('fin_montos').update(x).eq('item_id', item.id).eq('mes', m));
      },
    };
  }
  function verAlquilerMes(item, m) {
    const x = C.alquilerMes(S, item.id, m), fila = montoDe(item.id, m), cobro = fila && marcable(item, m) && cobroReal(item, m, fila, x.neto);
    dialogo(`${item.nombre}, ${mesLargo(m)}`, [
      h('div', { class: 'renglones' }, x.partes.map(({ alquiler, tramo }) => [
        h('span', {}, x.partes.length > 1 ? alquiler.nombre : 'Alquiler'), h('span', {}, pesos2(tramo.bruto)),
        tramo.comision > 0 && [h('span', {}, `Comisión, ${pcAlquiler(alquiler.comision)}`), h('span', {}, '−' + pesos2(tramo.comision))]]),
      h('strong', {}, 'Neto'), h('strong', {}, pesos2(x.neto))),
      x.estimado && h('p', { class: 'chico suave' }, 'Estimado: falta publicar parte del IPC del ajuste.'),
      !fila && h('p', { class: 'chico suave' }, 'No está sumado en este mes, porque ya había empezado cuando cargaste el contrato.'),
      cobro && cobro.campos,
      x.partes.map(({ alquiler }) => h('button', { type: 'button', class: 'boton', onclick: () => cambiarA(() => verAlquiler(alquiler)) }, x.partes.length > 1 ? 'Ver ' + alquiler.nombre : 'Ver contrato')),
    ].flat().filter(Boolean), cobro ? { guardar: () => { const n = cobro.leer(); return guardar(() => cobro.anotar(n), 'Guardado'); } } : {});
  }

  // ---------- ajustes: sueldo ----------
  function seccionSueldo() {
    const x = S.sueldo.length ? C.sueldoMes(S, C.mesDe(C.hoy())) : null;
    return h('button', { type: 'button', class: 'boton fila-alquiler', onclick: () => cambiarA(() => (S.sueldo.length ? verSueldo() : editarSueldo())) },
      h('span', {}, 'Evolución salarial'), h('span', { class: 'chico suave' }, x ? `Neto ${pesos(x.neto)}` : 'Falta tu bruto'));
  }
  const volverASueldo = () => { if (S.sueldo.length) verSueldo(); };
  function verSueldo() {
    const s = S.sueldo[0], actual = C.mesDe(C.hoy()), x = C.sueldoMes(S, actual), vs = C.sueldoVsIpc(S);
    const abrir = (m) => cambiarA(() => { verSueldoMes(m); alCerrar = volverASueldo; });
    const fila = (m, a, clase) => {
      const f = s.bruto != null && C.sueldoMes(S, m);
      return h('tr', { class: clase || null }, h('th', { scope: 'row' }, h('button', { type: 'button', onclick: () => abrir(m) }, mesCorto(m))),
        h('td', {}, a ? pcAlquiler(a.porcentaje) : '–'), f && h('td', {}, num(f.bruto)), f && h('td', {}, f.neto == null ? '–' : num(f.neto)));
    };
    const tabla = (filas) => h('table', { class: 'detalle-gastos alquiler' },
      h('thead', {}, h('tr', {}, ['Mes', 'Aumento', ...(s.bruto != null ? ['Bruto', 'Neto'] : [])].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, filas));
    const proximos = Array.from({ length: MESES }, (_, i) => C.masMeses(actual, i)).map((m) => [m, C.aumentoSueldo(S, m)]).filter(([, a]) => a && a.estimado);
    const reales = S.sueldoAumentos.filter((a) => a.porcentaje).sort((a, b) => (a.mes < b.mes ? 1 : -1));
    dialogo('Evolución salarial', [
      x ? h('p', { class: 'resumen-dias' }, h('strong', {}, pesos2(x.neto)), `Neto de ${mesLargo(actual)}, sobre un bruto de ${pesos2(x.bruto)}${x.total !== x.neto ? `. Con aguinaldo o bono, ${pesos2(x.total)}` : ''}.`)
        : h('p', {}, 'Cargá tu sueldo bruto en "Configurar" para ver los descuentos y el neto.'),
      vs && h('p', { class: 'chico suave' }, `De ${mesLargo(vs.desde)} a ${mesLargo(vs.hasta)}, tu sueldo subió ${pcAlquiler(vs.sueldo)} y los precios ${pcAlquiler(vs.ipc)}.`),
      h('h3', {}, 'Próximos aumentos'), tabla(proximos.map(([m, a]) => fila(m, a, 'estimado'))),
      h('p', { class: 'chico suave' }, `Estimados por IPC cada ${s.aumento_cada === 1 ? 'mes' : s.aumento_cada + ' meses'}; lo que falta publicar usa tu ${nfEdit.format(S.config.ipc_mensual)} %. Tocá un mes para ver sus descuentos o cargar el aumento real.`),
      reales.length > 0 && h('details', {}, h('summary', {}, `Aumentos anteriores (${reales.length})`), tabla(reales.map((a) => fila(a.mes, a)))),
      h('div', { class: 'fila-botones' },
        h('button', { type: 'button', class: 'boton', onclick: () => abrir(actual) }, 'Ver ' + mesLargo(actual)),
        h('button', { type: 'button', class: 'boton', onclick: () => cambiarA(() => { editarSueldo(); alCerrar = volverASueldo; }) }, 'Configurar')),
    ].filter(Boolean), {});
  }
  // Los descuentos de un mes y su aumento. Desde Gastos, además, si ya se cobró: ahí cuenta para el mes siguiente.
  function verSueldoMes(m, item) {
    const s = S.sueldo[0], x = C.sueldoMes(S, m), a = C.aumentoSueldo(S, m), real = inMonto(a && a.real);
    const recibo = S.sueldoMeses.find((r) => r.mes === m) || {}, ganancias = inMonto(recibo.ganancias);
    const compensacion = inMonto(recibo.compensacion, { placeholder: x && x.compensacion ? editable(x.compensacion) : null }), bono = inMonto(recibo.bono, { placeholder: x && x.bono ? editable(x.bono) : null });
    const mesGastos = C.masMeses(m, 1), entra = C.cobroSueldo(S, mesGastos);
    const guardado = item && montoDe(item.id, mesGastos), cobro = guardado && entra && marcable(item, mesGastos) && cobroReal(item, mesGastos, guardado, entra.total);
    const renglon = (t, v) => [h('span', {}, t), h('span', {}, v)], menos = (n) => (n < 0 ? '+' + pesos2(-n) : (n ? '−' : '') + pesos2(n));
    dialogo(`Sueldo de ${mesLargo(m)}`, [
      x && h('div', { class: 'renglones' }, renglon('Bruto', pesos2(x.bruto)), x.plus && renglon('Plus por vacaciones' + (x.plus.dias ? `, ${x.plus.dias} días` : ''), pesos2(x.plus.monto)),
        renglon(`Jubilación, ${pcAlquiler(s.jubilacion)}`, menos(x.aportes[0])), renglon(`Obra social, ${pcAlquiler(s.obra_social)}`, menos(x.aportes[1])), renglon(`Ley 19.032, ${pcAlquiler(s.ley)}`, menos(x.aportes[2])),
        x.ganancias != null && [renglon('Ganancias' + (x.ganancias < 0 ? ', devolución' : '') + (x.gananciasReal ? '' : ', estimado'), menos(x.ganancias)), x.compensacion > 0 && renglon('Compensación de gastos', pesos2(x.compensacion)), h('strong', {}, 'Neto'), h('strong', {}, pesos2(x.neto))],
        x.aguinaldo && renglon('Aguinaldo neto', pesos2(x.aguinaldo.neto)), x.bono > 0 && renglon('Bono, sin descuentos', pesos2(x.bono)),
        (x.aguinaldo || x.bono > 0) && [h('strong', {}, 'Total del mes'), h('strong', {}, pesos2(x.total))]),
      entra && h('p', { class: 'chico suave' }, `Lo cobrás el último día hábil, así que en Gastos cuenta para ${mesLargo(mesGastos)}.`
        + (x.aguinaldo && (!entra.aguinaldo || entra.aguinaldo.mes !== m) ? ' El aguinaldo cuenta para diciembre, porque se cobra antes.' : '')
        + (entra.aguinaldo && entra.aguinaldo.mes !== m ? ` Ese mes suma también el aguinaldo de diciembre, de ${pesos2(entra.aguinaldo.neto)}.` : '')
        + (guardado ? ` En total ${guardado.hecho ? 'entraron' : 'entran'} ${pesos2(guardado.monto)}.` : '')),
      x && x.topeado && h('p', { class: 'chico suave' }, 'El bruto supera el tope de aportes, así que los tres primeros descuentos se calculan sobre ese tope.'),
      a && a.ipcs.length > 0 && h('div', { class: 'renglones' }, a.ipcs.map((i) => renglon(`IPC de ${mesLargo(i.mes)}${i.estimado ? ', estimado' : ''}`, pcAlquiler(i.valor))),
        h('strong', {}, 'Acumulado'), h('strong', {}, pcAlquiler(a.calculado))),
      cobro && cobro.campos,
      h('h3', {}, 'Según tu recibo'),
      h('div', { class: 'mitades' }, campo('Aumento, %', real), campo('Ganancias', ganancias)),
      h('div', { class: 'mitades' }, campo('Compensación', compensacion), campo('Bono', bono)),
      h('p', { class: 'chico suave' }, 'Lo que dejes vacío se estima. La compensación sigue igual hasta que cargues otra.'),
    ].flat().filter(Boolean), {
      guardar: () => {
        const n = leer(real, { min: -99 }), tabla = db.from('fin_sueldo_aumentos');
        const nuevo = { mes: m, ganancias: leer(ganancias), compensacion: leer(compensacion, { min: 0 }), bono: leer(bono, { min: 0 }) };
        const vacio = nuevo.ganancias == null && nuevo.compensacion == null && nuevo.bono == null;
        if (n != null && n >= 1000) throw new Error('El aumento es un porcentaje.');
        const cobrado = cobro && cobro.leer();
        return guardar(async () => {
          // Primero lo cobrado: así el monto de ese mes queda fijo antes de recalcular.
          if (cobro) await cobro.anotar(cobrado);
          if (n !== (a ? a.real : null)) await ok(n == null ? tabla.delete().eq('mes', m) : tabla.upsert({ mes: m, porcentaje: n }));
          if (!vacio) await ok(db.from('fin_sueldo_meses').upsert(nuevo));
          else if (recibo.mes) await ok(db.from('fin_sueldo_meses').delete().eq('mes', m));
        }, 'Guardado');
      },
    });
  }
  function editarSueldo() {
    const s = S.sueldo[0] || { bruto: null, bruto_mes: null, aumento_mes: C.mesDe(C.hoy()), aumento_cada: 3, jubilacion: 11, obra_social: 3, ley: 3, conyuge: false, hijos: 0, otras: 0, aguinaldo: true, item_id: null, ingreso: null, vacaciones_mes: null, vacaciones_pc: null, bono_mes: null, bono_sueldos: 0, bono_neto: true, aguinaldo_dic_antes: true };
    const MESES_ANIO = [['', 'No'], ...Array.from({ length: 12 }, (_, i) => [String(i + 1), fechaMes(`2026-${String(i + 1).padStart(2, '0')}-01`, { month: 'long' })])];
    const ingreso = h('input', { type: 'date', value: s.ingreso || '' }), vacacionesMes = inOpciones(MESES_ANIO, String(s.vacaciones_mes || '')), bonoMes = inOpciones(MESES_ANIO, String(s.bono_mes || '')), bonoSueldos = inMonto(s.bono_sueldos || null), plusPc = inMonto(s.vacaciones_pc), bonoBase = inOpciones([['neto', 'Neto'], ['bruto', 'Bruto']], s.bono_neto ? 'neto' : 'bruto');
    const inMes = (v) => h('input', { type: 'month', value: v.slice(0, 7), required: true }), entero = (v, min, max) => h('input', { type: 'number', inputmode: 'numeric', min, max, step: '1', required: true, value: v });
    const bruto = inMonto(s.bruto), brutoMes = inMes(s.bruto_mes || C.mesDe(C.hoy())), aumentoMes = inMes(s.aumento_mes), cada = entero(s.aumento_cada, 1, 24);
    const pcs = [inMonto(s.jubilacion), inMonto(s.obra_social), inMonto(s.ley)], conyuge = inTilde(s.conyuge), hijos = h('input', { type: 'number', inputmode: 'decimal', min: 0, max: 20, step: '0.5', required: true, value: s.hijos }), otras = inMonto(s.otras || null), aguinaldo = inTilde(s.aguinaldo), aguinaldoDic = inOpciones([['antes', 'Antes de fin de año'], ['con', 'Con el sueldo, a fin de mes']], s.aguinaldo_dic_antes ? 'antes' : 'con');
    const ingresos = S.items.filter((i) => i.tipo === 'ingreso').sort(porOrden);
    const destino = inOpciones([['', 'No sumarlo a Gastos'], ...ingresos.map((i) => [String(i.id), i.nombre])], String(s.item_id || ''));
    dialogo('Configurar sueldo', [
      campo('Sueldo bruto', bruto), campo('Mes en que cobraste ese bruto', brutoMes),
      campo('Un mes con aumento', aumentoMes), campo('Aumento cada cuántos meses', cada),
      h('h3', {}, 'Descuentos'),
      h('div', { class: 'mitades' }, campo('Jubilación, %', pcs[0]), campo('Obra social, %', pcs[1])), campo('Ley 19.032 (PAMI), %', pcs[2]),
      h('h3', {}, 'Ganancias'),
      tilde('Deduzco cónyuge', conyuge),
      h('div', { class: 'mitades' }, campo('Hijos a cargo', hijos), campo('Otras deducciones por mes', otras)),
      h('p', { class: 'chico suave' }, 'Usá lo que declaraste en SiRADIG. Si a un hijo lo deducen entre dos, cuenta como 0,5.'),
      h('h3', {}, 'Plus por vacaciones y bono'),
      campo('Fecha de ingreso', ingreso), campo('Mes en que cobrás el plus', vacacionesMes),
      campo('Plus, % del bruto (vacío: según tu antigüedad)', plusPc),
      h('div', { class: 'mitades' }, campo('Mes del bono', bonoMes), campo('Bono, en sueldos', bonoSueldos)), campo('El bono se cuenta sobre el sueldo', bonoBase),
      h('p', { class: 'chico suave' }, 'Por antigüedad, cada día de vacaciones suma la diferencia entre 1/25 y 1/30 del sueldo. El bono va sin descuentos.'),
      h('h3', {}, 'En Gastos'),
      tilde('Sumar el aguinaldo de junio y diciembre', aguinaldo), campo('Cuándo cobrás el aguinaldo de diciembre', aguinaldoDic),
      campo('Sumar el neto como', destino),
      h('p', { class: 'chico suave' }, 'Cada sueldo se cobra el último día hábil y cuenta para el mes siguiente. Reemplaza lo cargado en ese ingreso desde el mes que viene.'),
    ], {
      guardar: () => {
        const n = leer(bruto, { min: 0.01 }), [jubilacion, obra_social, ley] = pcs.map((p) => leer(p, { vacio: 0, min: 0 })), item_id = destino.value ? Number(destino.value) : null;
        if (!aumentoMes.value || (n != null && !brutoMes.value)) throw new Error('Falta un mes.');
        if ([jubilacion, obra_social, ley].some((p) => p > 50)) throw new Error('Cada descuento va de 0 a 50 %.');
        const pcPlus = leer(plusPc, { min: 0 });
        if (pcPlus > 100) throw new Error('El plus va de 0 a 100 %.');
        if (vacacionesMes.value && !ingreso.value && pcPlus == null) throw new Error('Falta tu fecha de ingreso.');
        const sueldosBono = leer(bonoSueldos, { vacio: 0, min: 0 });
        if (sueldosBono >= 100) throw new Error('El bono va en cantidad de sueldos.');
        if (item_id != null && n == null) throw new Error('Falta el sueldo bruto para sumarlo a Gastos.');
        if (item_id != null && S.alquileres.some((a) => a.item_id === item_id)) throw new Error('Ese ingreso ya lo usa un alquiler. Elegí otro.');
        return guardar(() => ok(db.from('fin_sueldo').upsert({
          id: true, bruto: n, bruto_mes: n == null ? null : brutoMes.value + '-01', aumento_mes: aumentoMes.value + '-01', aumento_cada: Number(cada.value), jubilacion, obra_social, ley,
          conyuge: conyuge.checked, hijos: Number(hijos.value), otras: leer(otras, { vacio: 0, min: 0 }), aguinaldo: aguinaldo.checked, aguinaldo_dic_antes: aguinaldoDic.value === 'antes', item_id,
          ingreso: ingreso.value || null, vacaciones_mes: Number(vacacionesMes.value) || null, vacaciones_pc: pcPlus, bono_mes: Number(bonoMes.value) || null, bono_sueldos: sueldosBono, bono_neto: bonoBase.value === 'neto',
        })), 'Guardado');
      },
    });
  }

  // ---------- ajustes: copia en Excel ----------
  // Una hoja por tabla, con todas sus columnas, para poder volver a cargar los datos. Las que
  // empiezan con "ver:" solo ayudan a leer.
  async function bajarExcel() {
    const HOJAS = [
      ['Cuentas', ...TABLAS.cuentas], ['Items de gastos', ...TABLAS.items], ['Gastos por mes', ...TABLAS.montos],
      ['Tarjetas', ...TABLAS.tarjetas], ['Consumos', ...TABLAS.consumos], ['Consumos por mes', ...TABLAS.consumoMontos],
      ['Tarjetas pagadas', ...TABLAS.pagos], ['Resumen cierres', ...TABLAS.cierres], ['Resumen movimientos', ...TABLAS.ahorros],
      ['Resumen gastos', ...TABLAS.gastosMes],
      ['Por dia', ...TABLAS.porDia], ['Valor de la hora', ...TABLAS.porDiaValores], ['Dias pagados', ...TABLAS.porDiaPagos], ['IPC', ...TABLAS.ipc], ['Feriados especiales', ...TABLAS.feriados],
      ['Alquileres', ...TABLAS.alquileres], ['Alquileres montos reales', ...TABLAS.alquilerValores], ['Sueldo', ...TABLAS.sueldo], ['Sueldo aumentos', ...TABLAS.sueldoAumentos], ['Sueldo recibos', ...TABLAS.sueldoMeses], ['Configuracion', 'fin_config', 'id'],
      ['FIMA anterior', 'fin_fima', 'mes'], ['FIMA retiros', 'fin_fima_movs', 'id'],
    ];
    await cola;
    const datos = await Promise.all(HOJAS.map(([, tabla, orden]) => todo(tabla, orden)));
    const por = (tabla) => new Map(datos[HOJAS.findIndex((x) => x[1] === tabla)].map((f) => [f.id, f.nombre]));
    const VER = { item_id: ['ver: item', por('fin_items')], tarjeta_id: ['ver: tarjeta', por('fin_tarjetas')], consumo_id: ['ver: consumo', por('fin_consumos')], alquiler_id: ['ver: alquiler', por('fin_alquileres')] };
    const hojas = HOJAS.map(([nombre], i) => {
      const columnas = Object.keys(datos[i][0] || {}), ver = columnas.filter((c) => VER[c]);
      return { nombre, filas: [
        columnas.length ? [...columnas, ...ver.map((c) => VER[c][0])] : ['Sin datos'],
        ...datos[i].map((f) => [...columnas.map((c) => f[c]), ...ver.map((c) => VER[c][1].get(f[c]))]),
      ] };
    });
    const url = URL.createObjectURL(new Blob([Excel.crear(hojas)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    h('a', { href: url, download: `4h0rr05-${C.hoy()}.xlsx` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function pedirExcel(e) {
    const b = e.currentTarget;
    b.disabled = true;
    try { await bajarExcel(); avisar('Excel descargado'); } catch (err) { console.error(err); avisar('No se pudo armar el Excel. Probá de nuevo.'); }
    b.disabled = false;
  }

  // ---------- ajustes: avisos ----------
  const registroAvisos = () => navigator.serviceWorker.getRegistration('./');
  async function suscripcion() {
    const r = await registroAvisos(), s = r && await r.pushManager.getSubscription();
    if (!s) return null;
    // Si el servidor la dio de baja, para la página no está activa.
    const filas = await ok(db.from('fin_suscripciones').select('endpoint').eq('endpoint', s.endpoint));
    return filas.length ? s : null;
  }
  const pedirAvisos = async (body) => {
    const { data, error } = await db.functions.invoke('fin-avisos', { body });
    if (error) throw error;
    return data;
  };
  async function activarAvisos() {
    if (await Notification.requestPermission() !== 'granted') return;
    await navigator.serviceWorker.register('sw.js');
    const r = await navigator.serviceWorker.ready;
    const vieja = await r.pushManager.getSubscription();
    if (vieja) await vieja.unsubscribe();
    const { clave } = await pedirAvisos({ clave: true });
    const s = (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave })).toJSON();
    await ok(db.from('fin_suscripciones').upsert({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }));
    avisar('Avisos activados en este dispositivo');
  }
  async function quitarAvisos() {
    const s = await suscripcion();
    if (!s) return;
    await ok(db.from('fin_suscripciones').delete().eq('endpoint', s.endpoint));
    await s.unsubscribe();
    avisar('Avisos desactivados en este dispositivo');
  }
  // Se completa sola: leer el estado tarda y Ajustes no tiene que esperarlo.
  function seccionAvisos() {
    const caja = h('div', { class: 'avisos' }, h('p', { class: 'suave' }, 'Revisando…'));
    const boton = (texto, hacer) => h('button', { type: 'button', class: 'boton', onclick: async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try { await hacer(); } catch (err) { console.error(err); avisar('No se pudo. Probá de nuevo.'); }
      await ver();
    } }, texto);
    async function ver() {
      if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
        caja.replaceChildren(h('p', {}, 'Este navegador no recibe avisos. En iPhone, primero agregá la app a la pantalla de inicio y abrila desde ahí.'));
        return;
      }
      if (Notification.permission === 'denied') {
        caja.replaceChildren(h('p', {}, 'Los avisos están bloqueados. Permití las notificaciones de esta página en el navegador o en los ajustes del celular, y volvé a entrar.'));
        return;
      }
      let activa;
      try { activa = await suscripcion(); } catch (e) { console.error(e); caja.replaceChildren(h('p', {}, 'No se pudo leer el estado de los avisos.')); return; }
      caja.replaceChildren(h('p', { class: 'chico suave' }, 'A las 9 del día hábil anterior y del mismo día te avisa lo que vence y sigue sin pagar, y el último día del mes te recuerda actualizar los saldos. No muestra montos. El día de vencimiento se carga al tocar el nombre de cada tarjeta o gasto.'),
        activa ? h('div', { class: 'fila-botones' }, boton('Mandar uno de prueba', async () => {
          const { ok: llego } = await pedirAvisos({ prueba: activa.endpoint });
          avisar(llego ? 'Aviso de prueba enviado' : 'No se pudo mandar el aviso');
        }), boton('Desactivar', quitarAvisos)) : boton('Activar avisos', activarAvisos));
    }
    ver();
    return caja;
  }

  // ---------- ajustes: huellas ----------
  async function activarHuella() {
    const { error } = await Huella.activar(db);
    if (error) {
      console.error(error);
      avisar(error.code === 'webauthn_credential_exists' || error.name === 'InvalidStateError'
        ? 'Este dispositivo ya tiene la huella activada.' : 'No se pudo activar la huella. Probá de nuevo.');
      return false;
    }
    avisar('Listo: la próxima vez entrás con la huella');
    return true;
  }
  async function abrirAjustes() {
    const { data, error } = await db.auth.passkey.list();
    const lista = (data || []).map((p) => h('div', { class: 'cabeza' },
      h('span', {}, p.friendly_name || 'Dispositivo', h('br'), h('span', { class: 'chico suave' }, 'Desde ' + dia(p.created_at.slice(0, 10)))),
      h('button', {
        type: 'button', class: 'boton peligro', onclick: async (e) => {
          const b = e.currentTarget;
          if (b.dataset.seguro) {
            const { error: err } = await db.auth.passkey.delete({ passkeyId: p.id });
            if (err) avisar('No se pudo quitar.'); else { D.close(); abrirAjustes(); }
          } else { b.dataset.seguro = '1'; b.textContent = 'Confirmar'; }
        },
      }, 'Quitar')));
    const tema = inOpciones([['auto', 'Automático, como el dispositivo'], ['claro', 'Claro'], ['oscuro', 'Oscuro']], Tema.elegido());
    tema.addEventListener('change', () => Tema.elegir(tema.value));
    const diseno = inOpciones([['nuevo', 'Nuevo'], ['anterior', 'Anterior']], 'nuevo');
    diseno.addEventListener('change', async () => { await cola; Diseno.elegir(diseno.value); });
    dialogo('Ajustes', [
      campo('Diseño, en este dispositivo', diseno),
      campo('Modo claro u oscuro, en este dispositivo', tema),
      h('h3', {}, 'Sueldo'), seccionSueldo(),
      h('h3', {}, 'Alquileres'), seccionAlquileres(),
      h('h3', {}, 'Avisos en este dispositivo'), seccionAvisos(),
      h('h3', {}, 'Copia de tus datos'),
      h('p', { class: 'chico suave' }, 'Baja un Excel con todo lo que cargaste. Tiene tus montos: guardalo en un lugar privado.'),
      h('button', { type: 'button', class: 'boton', onclick: pedirExcel }, 'Bajar Excel'),
      h('h3', {}, 'Huellas activadas'),
      error ? h('p', {}, 'No se pudo leer la lista de dispositivos.') : lista.length ? lista : h('p', {}, 'Todavía no activaste ninguna.'),
      h('button', { type: 'button', class: 'boton', onclick: async () => { if (await activarHuella()) { D.close(); abrirAjustes(); } } }, 'Activar en este dispositivo'),
      h('p', { class: 'chico suave' }, 'La sesión queda abierta hasta 1 hora después del último uso, aunque cierres la app. Para cerrarla antes, tocá Salir.'),
      h('button', { type: 'button', class: 'plegado entrada-madre', onclick: abrirMadre }, h('span', {}, 'Finanzas de mi vieja'), icono('der')),
    ].flat(), {});
  }

  // ---------- finanzas de mi vieja ----------
  // Sección aparte, con su propia tabla: no suma en ningún total de las demás pestañas.
  const leerMadre = async () => { M = await todo('fin_madre', 'id'); };
  const tablaMadre = () => db.from('fin_madre');
  async function abrirMadre(e) {
    const b = e.currentTarget;
    b.disabled = true;
    try { await leerMadre(); } catch (err) { console.error(err); avisar('No se pudo abrir. Probá de nuevo.'); b.disabled = false; return; }
    if (!S) return;
    D.close();
    enMadre = true;
    vistaMadre = 'mes';
    pintar();
    window.scrollTo(0, 0);
  }
  async function guardarMadre(cambios, mensaje) {
    let bien = true;
    try { await cambios(); if (mensaje) avisar(mensaje); }
    catch (e) { console.error(e); bien = false; avisar('No se pudo guardar. Revisá la conexión y probá de nuevo.'); }
    try { await leerMadre(); } catch (e) { console.error(e); if (bien) avisar('Se guardó, pero no se pudo volver a leer.'); }
    pintar();
    return bien;
  }
  const cambiarMadre = (x, cambio, mensaje) => guardarMadre(() => ok(tablaMadre().update(cambio).eq('id', x.id)), mensaje);
  const TIPOS_MADRE = { cuenta: 'cuenta', ingreso: 'ingreso', gasto: 'gasto' };
  function editarMadre(x, tipo) {
    const hermanos = M.filter((y) => y.tipo === tipo).sort(porOrden), i = x ? hermanos.findIndex((y) => y.id === x.id) : -1;
    const nombre = inTexto(x && x.nombre), monto = inMonto(x && x.monto), normal = inMonto(x && x.normal);
    const aprox = inTilde(x && x.aprox), activo = inTilde(x ? x.activo : true);
    const esCuenta = tipo === 'cuenta';
    // Mientras los dos montos son iguales, cambiar el normal cambia también el de este mes.
    let juntos = !x || (x.monto === x.normal && !x.hecho);
    normal.addEventListener('input', () => { if (juntos) monto.value = normal.value; });
    monto.addEventListener('input', () => { juntos = false; });
    const mover = async (d) => {
      const orden = [...hermanos];
      orden.splice(i + d, 0, orden.splice(i, 1)[0]);
      const cambian = orden.map((y, k) => ({ ...y, orden: k + 1 })).filter((y) => y.orden !== hermanos.find((z) => z.id === y.id).orden);
      if (await guardarMadre(() => ok(tablaMadre().upsert(cambian)))) D.close();
    };
    dialogo(x ? x.nombre : 'Agregar ' + TIPOS_MADRE[tipo], [
      campo('Nombre', nombre),
      esCuenta ? campo('Saldo', monto) : [campo('Monto en un mes normal', normal), campo('Monto de este mes', monto), tilde('Es un monto aproximado', aprox)],
      tipo === 'ingreso' && tilde('Se cobra. Sin esta tilde queda en la lista, pero no suma.', activo),
      x && h('div', { class: 'acciones' },
        h('button', { type: 'button', class: 'boton', disabled: i <= 0, onclick: () => mover(-1) }, 'Subir'),
        h('button', { type: 'button', class: 'boton', disabled: i >= hermanos.length - 1, onclick: () => mover(1) }, 'Bajar')),
    ], {
      guardar: () => {
        const fila = { nombre: leerNombre(nombre) };
        if (esCuenta) Object.assign(fila, { monto: leer(monto, { vacio: 0 }) });
        else Object.assign(fila, { monto: leer(monto, { min: 0 }), normal: leer(normal, { min: 0 }), aprox: aprox.checked, activo: activo.checked });
        if (esCuenta && (!x || fila.monto !== x.monto)) fila.actualizado = new Date().toISOString();
        return guardarMadre(() => ok(x ? tablaMadre().update(fila).eq('id', x.id) : tablaMadre().insert({ ...fila, tipo, mes: mesMadre(), orden: proximoOrden(hermanos) })), 'Guardado');
      },
      borrar: x && { confirmar: 'Confirmar borrado', hacer: () => guardarMadre(() => ok(tablaMadre().delete().eq('id', x.id))) },
    });
  }
  const mesMadre = () => Madre.mesActual(M, C.mesDe(C.hoy()));
  // El siguiente, o el del calendario si se saltearon meses.
  const proximoMadre = () => { const a = C.masMeses(mesMadre(), 1), b = C.mesDe(C.hoy()); return a > b ? a : b; };
  const soloMes = (m) => fechaMes(m, { month: 'long' });
  function empezarMesMadre() {
    const nuevo = proximoMadre();
    dialogo(`Empezar ${mesLargo(nuevo)}`, [
      h('p', {}, 'Se desmarca todo lo que ya entró y lo pagado, y cada monto vuelve al del mes normal. Los saldos de las cuentas no cambian.'),
      h('p', { class: 'chico suave' }, `No se guarda cómo terminó ${soloMes(mesMadre())}. Después podés cambiar cualquier monto.`),
    ], { textoGuardar: 'Empezar', guardar: () => guardarMadre(() => ok(tablaMadre().upsert(Madre.mesNuevo(M, nuevo))), `Empezó ${soloMes(nuevo)}`) });
  }
  async function compartirMadre() {
    const cual = vistaMadre, hoy = C.hoy();
    const fecha = fechaMes(hoy, { day: 'numeric', month: 'long', year: 'numeric' });
    const lienzo = await Madre.imagen(M, cual, fecha, soloMes(mesMadre()));
    const blob = await new Promise((r) => { lienzo.toBlob(r, 'image/png'); });
    if (!blob || !enMadre) return;
    const nombre = (cual === 'normal' ? 'mes-normal' : 'cuentas-' + hoy) + '.png';
    const archivo = new File([blob], nombre, { type: 'image/png' });
    const puede = !!navigator.canShare && navigator.canShare({ files: [archivo] });
    const copia = !!(navigator.clipboard && window.ClipboardItem);
    lienzo.setAttribute('role', 'img');
    lienzo.setAttribute('aria-label', 'Vista previa de la imagen');
    const boton = (texto, onclick, clase = '') => h('button', { type: 'button', class: 'boton ' + clase, onclick }, texto);
    dialogo('Compartir', [
      h('div', { class: 'previa', tabindex: '0' }, lienzo),
      h('div', { class: 'fila-botones' },
        puede && boton('Compartir', async () => {
          try { await navigator.share({ files: [archivo] }); D.close(); }
          catch (e) { if (e.name !== 'AbortError') { console.error(e); avisar('No se pudo compartir. Probá con Copiar o Bajar.'); } }
        }, 'principal'),
        copia && boton('Copiar', async () => {
          try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); avisar('Imagen copiada: pegala en el chat'); D.close(); }
          catch (e) { console.error(e); avisar('No se pudo copiar. Probá con Bajar.'); }
        }, puede ? '' : 'principal'),
        boton('Bajar', () => {
          const url = URL.createObjectURL(blob);
          h('a', { href: url, download: nombre }).click();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        })),
    ], {});
  }
  const pedirCompartir = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try { await compartirMadre(); } catch (err) { console.error(err); avisar('No se pudo armar la imagen.'); }
    b.disabled = false;
  };
  function vistaDeMadre() {
    const t = Madre.totales(M), normal = vistaMadre === 'normal';
    const elegir = (cual) => () => { vistaMadre = cual; pintar(); window.scrollTo(0, 0); };
    const acciones = [
      h('div', { class: 'modo', role: 'group', 'aria-label': 'Qué ver' },
        [['mes', 'Este mes'], ['normal', 'Mes normal']].map(([k, texto]) => h('button', { type: 'button', 'aria-pressed': String(vistaMadre === k), onclick: elegir(k) }, texto))),
      h('button', { type: 'button', class: 'boton solo-pc', onclick: pedirCompartir }, icono('compartir'), 'Compartir imagen'),
    ];
    const titulo = (clase, texto, total) => h('div', { class: 'titulo' }, h('h2', { class: 'con-marca ' + clase }, texto), h('strong', { class: 'num' }, num(total)));
    const sumar = (tipo, texto) => botonMas(texto, 'Agregar ' + TIPOS_MADRE[tipo], () => editarMadre(null, tipo));
    const nota = (x) => (!x.activo ? 'No se cobra por ahora' : !normal && x.hecho ? (x.tipo === 'ingreso' ? 'Ya entró' : 'Pagado') : x.aprox ? 'Aproximado' : null);
    const nombre = (x) => h('button', { type: 'button', class: 'nombre' + (x.activo ? '' : ' suave'), onclick: () => editarMadre(x, x.tipo) }, x.nombre, nota(x) && h('small', {}, nota(x)));
    const valor = (x, n) => h('button', { type: 'button', class: 'valor' + (!x.activo ? ' pausado' : !normal && x.hecho ? ' hecho' : n ? '' : ' vacio'), 'aria-label': `Monto de ${x.nombre}`, onclick: () => editarMadre(x, x.tipo) }, n == null ? '–' : num(n));
    if (normal) {
      const fila = (x) => h('div', { class: 'fila corta' }, nombre(x), valor(x, x.normal));
      const mayor = Math.max(t.ingresa, t.gasta) || 1;
      const comparar = (texto, n, clase) => h('div', {}, h('p', { class: 'cabeza' }, h('span', {}, texto), h('strong', { class: 'num' }, num(n))), barra(n / mayor, clase));
      const lista = (xs, clave) => [xs.filter((x) => x.normal).map(fila), plegados('madre-normal-' + clave, 'sin monto', xs.filter((x) => !x.normal), fila)];
      return [
        portada({ clave: 'madre-normal', titulo: t.sobra < 0 ? 'Le falta en un mes normal' : 'Le sobra en un mes normal', valor: Math.abs(t.sobra),
          detalle: t.sinCobrar.length > 0 && `Si cobrara todo ${t.sobraConTodo < 0 ? 'le faltarían' : 'serían'} ${pesos(Math.abs(t.sobraConTodo))}`, acciones }),
        h('div', { class: 'comparar angosto' }, comparar('Le ingresa', t.ingresa, 'entra'), comparar('Gasta', t.gasta, 'gasta')),
        h('section', { class: 'columnas' },
          h('div', {}, titulo('entra', 'Ingresos', t.ingresa), lista([...t.cobra, ...t.sinCobrar], 'ingresos'), sumar('ingreso', 'Ingreso')),
          h('div', {}, titulo('gasta', 'Gastos', t.gasta), lista(t.gastos, 'gastos'), sumar('gasto', 'Gasto'))),
      ];
    }
    const cuenta = (x) => h('div', { class: 'cuenta' }, nombre(x), entradaDirecta(x.monto, `Saldo de ${x.nombre}`, (n) => cambiarMadre(x, { monto: n, actualizado: new Date().toISOString() }, 'Guardado')));
    const fila = (x) => h('div', { class: 'fila' },
      h('button', { type: 'button', class: 'marcar c-azul' + (x.hecho && x.activo ? ' si' : '') + (x.activo ? '' : ' pausado'), disabled: !x.activo, 'aria-pressed': String(x.hecho && x.activo),
        'aria-label': `${x.tipo === 'ingreso' ? 'Ya entró' : 'Pagado'}: ${x.nombre}`, onclick: (e) => { e.currentTarget.disabled = true; cambiarMadre(x, { hecho: !x.hecho }); } },
      h('span', {}, x.hecho && x.activo && icono('ok'))),
      nombre(x), valor(x, x.monto));
    const lista = (xs, clave) => [xs.filter((x) => x.monto).map(fila), plegados('madre-mes-' + clave, 'sin monto', xs.filter((x) => !x.monto), fila)];
    const actual = mesMadre(), calendario = C.mesDe(C.hoy()), atrasado = actual < calendario;
    const empezar = actual <= calendario && h('button', { type: 'button', class: 'boton mes-nuevo' + (atrasado ? ' principal' : ''), onclick: empezarMesMadre }, `Empezar ${soloMes(proximoMadre())}`);
    const ultimo = t.cuentas.map((x) => x.actualizado).sort().at(-1);
    const cuando = ultimo && new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(ultimo));
    return [
      portada({ rotulo: mesLargo(actual), clave: 'madre', titulo: 'Tiene en cuentas', valor: t.tiene, detalle: cuando && (cuando === C.hoy() ? 'Actualizado hoy' : `Actualizado el ${dia(cuando)}`), acciones }),
      atrasado && empezar,
      h('section', { class: 'columnas tres' },
        h('div', {}, titulo('tiene', 'Cuentas', t.tiene), t.cuentas.filter((x) => x.monto).map(cuenta),
          plegados('madre-cero', 'en cero', t.cuentas.filter((x) => !x.monto), cuenta), sumar('cuenta', 'Cuenta')),
        h('div', {}, titulo('entra', 'Le falta ingresar', t.entra), lista(t.ingresos, 'ingresos')),
        h('div', {}, titulo('gasta', 'Le falta pagar', t.paga), lista(t.gastos, 'gastos'))),
      !atrasado && empezar,
      h('p', { class: 'saldo-fijo' }, h('span', {}, `Le queda a fin de ${soloMes(actual)}`), h('strong', { class: 'num' }, pesos(t.queda))),
    ];
  }

  // ---------- pintado e ingreso ----------
  const SOLAPAS = { pesos: ['Pesos', vistaPesos], dolares: ['Dólares', vistaDolares], gastos: ['Gastos', vistaGastos], tarjetas: ['Tarjetas', vistaTarjetas], resumen: ['Resumen', vistaResumen] };
  // Las planillas de gastos y tarjetas ocupan justo lo que queda de pantalla, así su última fila se ve siempre.
  function ajustarPlanilla() {
    const marco = document.querySelector('.tabla-marco:has(tfoot)');
    if (!marco) return;
    const barra = $('solapas'), abajo = getComputedStyle(barra).position === 'fixed' ? barra.offsetHeight : 0;
    marco.style.maxHeight = Math.max(280, window.innerHeight - abajo - 12 - marco.getBoundingClientRect().top - window.scrollY) + 'px';
  }
  window.addEventListener('resize', ajustarPlanilla);
  document.fonts.ready.then(ajustarPlanilla); // la letra puede llegar después y mover lo de arriba
  // Si se está escribiendo en un monto, se espera a que termine para no pisarlo.
  let pintarDespues = false;
  $('vista').addEventListener('focusout', () => { if (pintarDespues) setTimeout(pintar); });
  function pintar() {
    if (!S) return;
    const activo = document.activeElement;
    pintarDespues = !!activo && activo.matches('#vista input.monto') && activo.value !== activo.defaultValue;
    if (editor) pintarDespues = true;
    if (pintarDespues) return;
    const conPlanilla = enPlanilla(activo);
    planilla = null;
    const marco = document.querySelector('.tabla-marco');
    const pos = marco && [marco.scrollLeft, marco.scrollTop];
    const foco = document.activeElement && document.activeElement.getAttribute('aria-label');
    $('solapas').replaceChildren(...Object.entries(SOLAPAS).map(([k, [t]]) => h('button', {
      type: 'button', 'aria-current': k === solapa && !enMadre ? 'page' : null,
      onclick: () => irA(k),
    }, icono(k), h('span', {}, t))));
    document.body.classList.toggle('madre', enMadre);
    $('volver').hidden = $('compartir').hidden = !enMadre;
    $('titulo').textContent = enMadre ? 'Finanzas de mi vieja' : SOLAPAS[solapa][0];
    $('vista').replaceChildren(...(enMadre ? vistaDeMadre() : SOLAPAS[solapa][1]()).flat(Infinity).filter(Boolean));
    const nuevo = document.querySelector('.tabla-marco');
    ajustarPlanilla();
    if (nuevo && pos) nuevo.scrollTo(...pos);
    if (foco) { const e = [...$('vista').querySelectorAll('[aria-label]')].find((x) => x.getAttribute('aria-label') === foco); if (e) e.focus({ preventScroll: true }); }
    marcarSeleccion(conPlanilla);
  }

  function irA(k) { solapa = k; enMadre = false; pintar(); window.scrollTo(0, 0); }
  // En el celular se pasa de pestaña deslizando el dedo. Lo que ya se mueve de costado, como las planillas
  // y los gráficos, se queda con el gesto.
  const angosta = matchMedia('(max-width: 899px)');
  function seMueveDeCostado(e) {
    for (; e && e !== $('app'); e = e.parentElement) {
      if (e.matches('.grafico, input:focus')) return true;
      if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
    }
    return false;
  }
  let toque = null;
  $('app').addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    toque = angosta.matches && !enMadre && e.touches.length === 1 && !seMueveDeCostado(e.target) ? { x: t.clientX, y: t.clientY, hora: e.timeStamp } : null;
  }, { passive: true });
  $('app').addEventListener('touchcancel', () => { toque = null; });
  $('app').addEventListener('touchend', (e) => {
    if (!toque || !S) return;
    const t = e.changedTouches[0], dx = t.clientX - toque.x, dy = t.clientY - toque.y, demora = e.timeStamp - toque.hora;
    toque = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy) || demora > 800) return;
    const claves = Object.keys(SOLAPAS), k = claves[claves.indexOf(solapa) + (dx < 0 ? 1 : -1)];
    if (!k) return;
    if (document.activeElement) document.activeElement.blur(); // guarda lo que se estaba escribiendo
    irA(k);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('vista').animate([{ transform: `translateX(${dx < 0 ? 32 : -32}px)`, opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
    }
  });

  function mostrarIngreso(error) {
    cerrarMenu();
    alCerrar = null;
    S = M = null;
    enMadre = false;
    document.body.classList.remove('madre');
    pila.length = 0;
    sel = editor = planilla = null;
    if (D.open) D.close();
    D.replaceChildren();
    $('vista').replaceChildren();
    $('app').hidden = true;
    $('ingreso').hidden = false;
    $('ingreso-error').textContent = error || '';
  }
  async function salir(motivo) {
    mostrarIngreso(motivo);
    try { await db.auth.signOut({ scope: 'local' }); } catch (e) { console.error(e); }
    Sesion.borrar();
  }
  // Al empezar un mes, la proyección por IPC se alarga para seguir cubriendo la planilla.
  async function extenderProyecciones() {
    const hasta = S.config.proyectado_hasta, nuevo = C.masMeses(C.mesDe(C.hoy()), MESES - 1);
    if (!hasta || hasta >= nuevo) return;
    const filas = C.extender(S.montos, S.config.ipc_mensual, hasta, nuevo);
    if (filas.length) await ok(db.from('fin_montos').upsert(completos(filas), { ignoreDuplicates: true }));
    await ok(db.from('fin_config').update({ proyectado_hasta: nuevo }).eq('id', true));
    await cargar();
  }
  // Cotización, tasas, IPC y feriados. Se consultan al entrar y al volver a la app.
  let ultimaConsulta = 0;
  function traerPublicado() {
    ultimaConsulta = Date.now();
    return traerCotizacion().then(traerTasas).then(traerIndices);
  }
  async function entrar({ conClave } = {}) {
    bna = tasas = null;
    const { data: dueno, error } = await db.rpc('fin_es_dueno');
    if (error) { console.error(error); mostrarIngreso('No se pudo conectar. Probá de nuevo.'); return; }
    if (dueno !== true) { await salir('Esta cuenta no tiene acceso.'); return; }
    try { await cargar(); } catch (e) { console.error(e); mostrarIngreso('No se pudieron leer los datos. Probá de nuevo.'); return; }
    try { await extenderProyecciones(); } catch (e) { console.error(e); } // se reintenta al volver a entrar
    Sesion.usar();
    $('ingreso').hidden = true;
    $('app').hidden = false;
    $('form-clave').reset();
    pintar();
    traerPublicado();
    if (conClave && window.PublicKeyCredential) {
      dialogo('Activar la huella', [h('p', {}, 'Así la próxima vez entrás en este dispositivo sin escribir la contraseña.')],
        { textoGuardar: 'Activar', guardar: activarHuella });
    }
  }

  // La huella se pide sola al abrir, si en este dispositivo ya se usó. El botón queda por si se cancela.
  // Pedir la clave guardada, y no cualquiera, evita que el sistema pregunte con cuál entrar.
  let pedido, directa = true;
  async function entrarConHuella({ sola } = {}) {
    if (pedido) pedido.abort();
    const este = pedido = new AbortController();
    const id = directa && Huella.leer();
    $('ingreso-error').textContent = '';
    const { error, sistema } = await Huella.pedir(db, id, este.signal);
    if (pedido !== este) return; // se empezó otro intento o se entró con contraseña
    pedido = null;
    if (!error) { directa = true; await entrar(); return; }
    console.warn(error);
    if (id) directa = false; // el próximo intento deja elegir cualquier clave
    if (id && !sistema && error.status >= 400 && error.status < 500) Huella.borrar(); // la clave ya no existe
    if (sola && sistema) return;
    $('ingreso-error').textContent = error.code === 'passkey_disabled'
      ? 'Falta habilitar el ingreso con huella en Supabase.'
      : 'No se pudo entrar con la huella. Si es la primera vez en este dispositivo, entrá con contraseña y activala.';
  }
  function huellaSola() {
    if (S || pedido || !Huella.leer()) return;
    if (document.visibilityState === 'visible') entrarConHuella({ sola: true });
    else document.addEventListener('visibilitychange', huellaSola, { once: true });
  }
  $('huella').addEventListener('click', () => entrarConHuella());
  $('form-clave').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), b = e.target.querySelector('button');
    $('ingreso-error').textContent = '';
    b.disabled = true;
    if (pedido) { pedido.abort(); pedido = null; }
    const { error } = await db.auth.signInWithPassword({ email: f.get('email').trim(), password: f.get('clave') });
    if (error) {
      $('ingreso-error').textContent = error.code === 'invalid_credentials' ? 'El email o la contraseña no coinciden.' : 'No se pudo entrar. Probá de nuevo.';
    } else await entrar({ conClave: true });
    b.disabled = false;
  });
  // Chrome y Edge avisan cuando la página se puede instalar y todavía no lo está.
  let instalador;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalador = e; $('instalar').hidden = false; });
  addEventListener('appinstalled', () => { $('instalar').hidden = true; });
  $('instalar').addEventListener('click', () => { $('instalar').hidden = true; instalador.prompt(); });

  $('salir').addEventListener('click', () => salir());
  $('ajustes').addEventListener('click', abrirAjustes);
  $('bajar').addEventListener('click', pedirExcel);
  $('volver').addEventListener('click', () => irA(solapa));
  $('compartir').addEventListener('click', pedirCompartir);
  $('volver').prepend(icono('izq'));
  ['compartir', 'bajar', 'ajustes', 'salir'].forEach((id) => $(id).prepend(icono(id)));

  // Cierre por falta de uso. Se mira también al volver, porque en segundo plano los relojes se frenan.
  let ultimaLectura = Date.now();
  const vencida = () => S && Sesion.vencida();
  ['pointerdown', 'keydown', 'scroll'].forEach((ev) => addEventListener(ev, () => { if (S && !vencida()) Sesion.usar(); }, { passive: true, capture: true }));
  const revisar = async () => { if (vencida()) { await salir('Se cerró por falta de uso.'); huellaSola(); } };
  setInterval(revisar, 15000);
  // Si se cerró desde otra pestaña, se cierra también acá.
  db.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_OUT' && S) mostrarIngreso(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    revisar();
    // Al volver después de un rato, trae lo que se haya cambiado en el otro dispositivo y lo publicado.
    if (S && !D.open && Date.now() - ultimaLectura > 60000) {
      ultimaLectura = Date.now();
      try { await Promise.all([cargar(), enMadre && leerMadre()]); pintar(); } catch (e) { console.error(e); return; }
      if (S && Date.now() - ultimaConsulta > 5 * 60000) traerPublicado(); // el servidor guarda la cotización ese tiempo
    }
  });

  (async () => {
    const { data: { session } } = await db.auth.getSession();
    if (session) await entrar(); else { mostrarIngreso(); huellaSola(); }
  })();
})();
