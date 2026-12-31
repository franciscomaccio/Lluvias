// Cuentas de la página, sin DOM ni red. Los meses son textos 'AAAA-MM-01' y las fechas 'AAAA-MM-DD'.
(function (raiz) {
  'use strict';
  const DIA = 86400000;
  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const suma = (xs) => xs.reduce((a, x) => a + x, 0);
  const utc = (f) => Date.parse(f + 'T00:00:00Z');
  const dias = (a, b) => Math.round((utc(b) - utc(a)) / DIA);

  // Feriados nacionales por ley. Los días puente, que se fijan por decreto cada año, no están.
  const feriadosDe = new Map();
  function feriados(anio) {
    if (feriadosDe.has(anio)) return feriadosDe.get(anio);
    const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100;
    const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
    const m = Math.floor((a + 11 * d + 22 * e) / 451), n = d + e - 7 * m + 114;
    const pascua = Date.UTC(anio, Math.floor(n / 31) - 1, (n % 31) + 1);
    const texto = (t) => new Date(t).toISOString().slice(0, 10);
    const dias = new Set(['01-01', '03-24', '04-02', '05-01', '05-25', '06-20', '07-09', '12-08', '12-25'].map((x) => `${anio}-${x}`));
    [-48, -47, -2].forEach((x) => dias.add(texto(pascua + x * DIA))); // carnaval y Viernes Santo
    // Trasladables: martes y miércoles pasan al lunes anterior; jueves y viernes, al siguiente.
    ['06-17', '08-17', '10-12', '11-20'].forEach((x) => {
      const t = utc(`${anio}-${x}`), s = new Date(t).getUTCDay();
      dias.add(texto(t + ({ 2: -1, 3: -2, 4: 4, 5: 3 }[s] || 0) * DIA));
    });
    feriadosDe.set(anio, dias);
    return dias;
  }
  const masDias = (f, n) => new Date(utc(f) + n * DIA).toISOString().slice(0, 10);
  function esHabil(f) {
    const s = new Date(utc(f)).getUTCDay();
    return s > 0 && s < 6 && !feriados(Number(f.slice(0, 4))).has(f);
  }

  // La misma cuenta que hacen los avisos (supabase/functions/fin-avisos/habiles.ts).
  function habilDesde(S, f, paso) {
    while (!esHabil(f) || S.feriados.some((x) => x.fecha === f)) f = masDias(f, paso);
    return f;
  }
  // El día del mes, o el hábil siguiente. El 31 es el último en los meses más cortos.
  function vencimiento(S, dia, mes) {
    const f = mes.slice(0, 8) + String(dia).padStart(2, '0'), fin = finDeMes(mes);
    return habilDesde(S, f < fin ? f : fin, 1);
  }
  const habilAnterior = (S, f) => habilDesde(S, masDias(f, -1), -1);

  const hoy = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Cordoba', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const mesDe = (fecha) => fecha.slice(0, 7) + '-01';
  function masMeses(mes, n) {
    const [a, m] = mes.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
  }
  function difMeses(a, b) {
    const [aa, am] = a.split('-').map(Number), [ba, bm] = b.split('-').map(Number);
    return (ba - aa) * 12 + bm - am;
  }
  const finDeMes = (mes) => new Date(utc(masMeses(mes, 1)) - DIA).toISOString().slice(0, 10);

  // "1.234,56", "1234,56", "1.234" y "1234.56" valen. Devuelve NaN si no es un número; '' es null.
  function leerNumero(texto) {
    let t = String(texto).replace(/[\s$]/g, '').replace(/^u\$?s/i, '').replace('−', '-');
    if (t === '') return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
  }

  const proyectar = (monto, ipc, n) => r2(monto * Math.pow(1 + ipc / 100, n));

  // Todos los días rinden, pero el saldo solo cambia en algunos. En un día hábil incluye hasta ese
  // día. En uno no hábil, la cuenta que adelanta ya incluye hasta el próximo hábil; las demás
  // siguen en el último hábil y suman el tramo entero en el próximo.
  function acreditadoHasta(S, hoyF, adelanta) {
    return habilBanco(S, hoyF, adelanta ? 1 : -1);
  }
  // El 31 de diciembre los bancos y los fondos suelen no operar, aunque no sea feriado.
  function habilBanco(S, f, paso) {
    while ((f = habilDesde(S, f, paso)).slice(5) === '12-31') f = masDias(f, paso);
    return f;
  }
  // Hasta qué mes se cuenta el rendimiento: desde el último día hábil, cuando se cobra el sueldo,
  // ya es el siguiente.
  function mesRendimiento(S, hoyF) {
    const mes = mesDe(hoyF);
    return hoyF >= habilBanco(S, finDeMes(mes), -1) ? masMeses(mes, 1) : mes;
  }
  const diasPorRendir = (S, hoyF, adelanta, mes = mesRendimiento(S, hoyF)) => Math.max(0, dias(acreditadoHasta(S, hoyF, adelanta), finDeMes(mes)));

  // Los gastos anotados y sin pagar desde hoy hasta el fin de un mes, con la fecha en que saldrían.
  // Los que no tienen vencimiento se reparten en partes iguales entre los días que quedan de su mes.
  function pagosPendientes(S, hoyF, hasta) {
    const actual = mesDe(hoyF), pagos = [];
    for (let mes = actual; mes <= hasta; mes = masMeses(mes, 1)) {
      const c = calendarioPagos(S, mes);
      c.pagos.filter((x) => !x.pagado && x.mes >= actual).forEach((x) => pagos.push({ fecha: x.fecha, monto: x.monto }));
      c.sinFecha.filter((x) => !x.pagado).forEach((x) => {
        const m = x.item && !x.detalle && S.montos.find((y) => y.item_id === x.item.id && y.mes === mes);
        const monto = m ? queda(x.item, m, actual) : x.monto, desde = mes > hoyF ? mes : hoyF, n = dias(desde, finDeMes(mes)) + 1;
        for (let i = 0; i < n; i++) pagos.push({ fecha: masDias(desde, i), monto: monto / n });
      });
    }
    return pagos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  }

  // Lo que falta que rinda cada cuenta hasta el fin de ese mes, con interés simple de TNA / 365.
  // Cada gasto pendiente deja de rendir desde que se paga, y sale de la cuenta con más saldo; si no
  // alcanza, sigue por la próxima.
  function rendimientos(S, hoyF, mes = mesRendimiento(S, hoyF)) {
    const fin = finDeMes(mes);
    const filas = S.cuentas.filter((c) => c.seccion === 'pesos' && c.tna != null).map((c) => {
      const n = diasPorRendir(S, hoyF, c.adelanta, mes), saldo = Math.max(0, c.monto);
      return { cuenta: c, dias: n, bruto: r2(saldo * c.tna / 36500 * n), resta: 0, saldo };
    });
    const orden = [...filas].sort((a, b) => b.saldo - a.saldo);
    pagosPendientes(S, hoyF, mes).forEach((p) => {
      let falta = p.monto;
      orden.forEach((f) => {
        const sale = Math.min(falta, f.saldo);
        f.saldo -= sale;
        falta -= sale;
        f.resta += sale * f.cuenta.tna / 36500 * Math.min(f.dias, Math.max(0, dias(p.fecha, fin)));
      });
    });
    return filas.map((f) => ({ cuenta: f.cuenta, dias: f.dias, bruto: f.bruto, monto: r2(f.bruto - f.resta) }));
  }
  const rendimientoEsperado = (S, hoyF, mes) => r2(suma(rendimientos(S, hoyF, mes).map((x) => x.monto)));
  // TNA de un fondo por el cambio de su cuotaparte entre los dos últimos datos publicados.
  // Devuelve null si faltan datos, son viejos o el resultado no es creíble.
  function tasaFondo(ultimos, previos, fondo, hoyF) {
    const u = ultimos.find((x) => x.fondo === fondo), p = previos.find((x) => x.fondo === fondo);
    if (!u || !p || !(u.vcp > 0) || !(p.vcp > 0) || !(p.fecha < u.fecha) || u.fecha > hoyF || dias(u.fecha, hoyF) > 12) return null;
    const tna = (u.vcp / p.vcp - 1) * 36500 / dias(p.fecha, u.fecha);
    return tna > 0 && tna < 200 ? { tna: r2(tna), fecha: u.fecha } : null;
  }

  const valorCuenta = (S, c, hoyF, mes) =>
    (c.resta ? -1 : 1) * (c.monto + (c.suma_fima ? rendimientoEsperado(S, hoyF, mes) : 0));

  // Lo de los meses que vienen que ya se cobró o se pagó: está en los pesos de hoy, pero no es de este mes.
  function adelantos(S, actual) {
    const items = new Map(S.items.map((i) => [i.id, i]));
    return [...S.montos.filter((m) => m.hecho && m.mes > actual && m.monto && items.has(m.item_id)).map((m) => ({ mes: m.mes, monto: items.get(m.item_id).tipo === 'ingreso' ? m.monto : -m.monto })),
      ...S.pagos.filter((p) => p.mes > actual).map((p) => ({ mes: p.mes, monto: -suma(S.tarjetas.filter((t) => t.id === p.tarjeta_id).map((t) => tarjetaMes(S, t, p.mes).total)) })).filter((x) => x.monto)];
  }

  function totales(S, hoyF) {
    // De dólares o euros a pesos se cambia al valor de compra del banco; de pesos a dólares, al de
    // venta. Si todavía no hay valor de compra, se usa el de venta.
    const { cotiz_usd: usd, cotiz_eur: eur } = S.config;
    const usdCompra = S.config.cotiz_usd_compra || usd, eurCompra = S.config.cotiz_eur_compra || eur;
    const de = (s) => S.cuentas.filter((c) => c.seccion === s);
    const pesos = suma(de('pesos').map((c) => valorCuenta(S, c, hoyF)));
    // Para el cierre del mes, sin lo que va a rendir el siguiente ni lo ya cobrado para después.
    const pesosCierre = suma(de('pesos').map((c) => valorCuenta(S, c, hoyF, mesDe(hoyF)))) - suma(adelantos(S, mesDe(hoyF)).map((x) => x.monto));
    const pesosTeorico = suma(de('pesos').filter((c) => c.en_teorico).map((c) => valorCuenta(S, c, hoyF)));
    const liquidoUsd = suma(de('usd_liquido').map((c) => c.monto));
    const euros = suma(de('usd_liquido').map((c) => c.monto_eur));
    const invertido = suma(de('usd_invertido').map((c) => c.monto));
    const enUsd = (p) => (usd > 0 ? p / usd : 0);
    const eurosPesos = euros * eurCompra;
    const liquido = liquidoUsd + enUsd(eurosPesos), liquidoPesos = liquidoUsd * usdCompra + eurosPesos;
    const total = liquido + invertido;
    const totalPesos = liquidoPesos + invertido * usdCompra;
    const poder = enUsd(pesosTeorico);
    return {
      pesos, pesosCierre, pesosTeorico, liquidoUsd, euros, liquido, liquidoPesos, invertido, total, poder,
      totalPesos, teorico: total + poder,
      teoricoPesos: totalPesos + pesosTeorico,
      pctInvertido: total ? invertido / total : 0,
    };
  }

  function tarjetaMes(S, t, mes) {
    const ids = new Set(S.consumos.filter((c) => c.tarjeta_id === t.id).map((c) => c.id));
    const sub = suma(S.consumoMontos.filter((m) => m.mes === mes && ids.has(m.consumo_id)).map((m) => m.monto));
    return { sub, total: sub * (1 + t.recargo / 100), paga: S.pagos.some((p) => p.tarjeta_id === t.id && p.mes === mes) };
  }

  // Lo que cuenta de un monto. Los gastos que se pagan de a poco descuentan lo ya gastado,
  // solo en el mes en curso: los demás meses muestran el monto completo.
  const queda = (item, m, actual) => (item && item.de_a_poco && m.mes === actual ? Math.max(0, r2(m.monto - (m.gastado || 0))) : m.monto);

  // Lo gastado en un mes: lo marcado como pagado, lo ya gastado de los que se pagan de a poco
  // y los resúmenes de tarjeta pagados. Se registra desde enero de 2027.
  const DESDE_GASTOS = '2027-01-01';
  function gastosMes(S, mes) {
    const tarjetas = [...S.tarjetas].sort((a, b) => a.orden - b.orden).map((t) => {
      const r = tarjetaMes(S, t, mes), total = r2(r.total);
      return { clave: 't' + t.id, nombre: t.nombre, color: t.color, previsto: total, gastado: r.paga ? total : 0, de_a_poco: false };
    });
    const items = S.items.filter((i) => i.tipo === 'gasto').sort((a, b) => a.orden - b.orden).map((i) => {
      const m = S.montos.find((x) => x.item_id === i.id && x.mes === mes) || { monto: 0 };
      const parte = i.de_a_poco ? m.gastado || 0 : 0;
      return { clave: 'i' + i.id, nombre: i.nombre, color: i.color, previsto: m.monto, gastado: m.hecho ? Math.max(m.monto, parte) : parte, de_a_poco: !!i.de_a_poco };
    });
    return [...tarjetas, ...items].filter((f) => f.previsto || f.gastado).map((f, orden) => ({ mes, ...f, orden }));
  }
  // El mes en curso sale de la planilla; los cerrados, de lo que quedó guardado.
  function gastosDe(S, mes, actual) {
    if (mes < DESDE_GASTOS) return null;
    const guardados = S.gastosMes.filter((g) => g.mes === mes).sort((a, b) => a.orden - b.orden);
    return mes !== actual && guardados.length ? guardados : gastosMes(S, mes);
  }

  // En el mes actual el disponible son los pesos de la primera pantalla, así que lo ya
  // pagado o cobrado no se cuenta. Los demás meses cuentan todo; si algo de un mes que viene ya se
  // cobró, como el sueldo, está en los pesos de hoy y se aparta de este mes (`adelanto`) para no
  // contarlo dos veces. Los meses pasados no tienen saldo.
  function flujo(S, meses, hoyF) {
    const actual = mesDe(hoyF), out = {};
    let anterior = 0;
    const items = new Map(S.items.map((i) => [i.id, i]));
    const deTipo = (ms, tipo) => suma(ms.filter((m) => (items.get(m.item_id) || {}).tipo === tipo).map((m) => queda(items.get(m.item_id), m, actual)));
    const calc = (mes) => {
      const cuenta = (hecho) => mes !== actual || !hecho;
      const ms = S.montos.filter((m) => m.mes === mes && cuenta(m.hecho));
      const tarjetas = suma(S.tarjetas.map((t) => tarjetaMes(S, t, mes)).filter((t) => cuenta(t.paga)).map((t) => t.total));
      const gastos = tarjetas + deTipo(ms, 'gasto');
      const ingresos = deTipo(ms, 'ingreso');
      // Todo lo del mes, aunque ya esté cobrado y sumado en los pesos de hoy.
      const ingresosTotal = suma(S.montos.filter((m) => m.mes === mes && (items.get(m.item_id) || {}).tipo === 'ingreso').map((m) => m.monto));
      const gastosTotal = suma(S.tarjetas.map((t) => tarjetaMes(S, t, mes).total))
        + suma(S.montos.filter((m) => m.mes === mes && (items.get(m.item_id) || {}).tipo === 'gasto').map((m) => m.monto));
      return { tarjetas, gastos, ingresos, ingresosTotal, gastosTotal };
    };
    const aparte = adelantos(S, actual), ultimo = meses.reduce((a, b) => (a > b ? a : b), actual);
    for (let m = actual; m <= ultimo; m = masMeses(m, 1)) {
      const f = calc(m);
      f.disponible = m === actual ? totales(S, hoyF).pesos : null;
      f.anterior = m === actual ? null : anterior;
      f.adelanto = m === actual && aparte.length ? { monto: suma(aparte.map((x) => x.monto)), meses: [...new Set(aparte.map((x) => x.mes))], pagos: aparte.some((x) => x.monto < 0) } : null;
      f.neto = (f.disponible || 0) - (f.adelanto ? f.adelanto.monto : 0) + f.ingresos - f.gastos;
      // En el mes en curso, todo lo del mes, para compararlo con los demás.
      f.diferencia = m !== actual ? f.neto : f.ingresosTotal ? f.ingresosTotal - f.gastosTotal : null;
      f.saldo = anterior + f.neto;
      anterior = f.saldo;
      out[m] = f;
    }
    meses.filter((m) => m < actual).forEach((m) => {
      const f = calc(m);
      const neto = f.ingresos - f.gastos;
      out[m] = { ...f, disponible: null, anterior: null, adelanto: null, neto, diferencia: neto, saldo: null };
    });
    return out;
  }

  // Cómo viene un mes, con todo lo cargado: 'falta' si los gastos superan los ingresos y 'justo'
  // si sobra menos del 10 % de los ingresos. Sin ingresos cargados no hay con qué comparar.
  function alertaMes(f) {
    if (!f.ingresosTotal) return null;
    const sobra = r2(f.ingresosTotal - f.gastosTotal);
    return sobra < 0 ? 'falta' : sobra < f.ingresosTotal * 0.1 ? 'justo' : null;
  }

  // Resumen mes a mes, del primer registro al mes actual. El mes actual sale de los saldos
  // de hoy; los anteriores, de su cierre. Si un mes no tiene cierre en dólares, el líquido se
  // estima con lo comprado y lo usado, y lo invertido queda sin dato.
  function resumen(S, hoyF) {
    const actual = mesDe(hoyF), t = totales(S, hoyF);
    const cierres = new Map(S.cierres.map((c) => [c.mes, c]));
    const desde = [...S.cierres, ...S.ahorros].map((x) => x.mes).reduce((a, b) => (a < b ? a : b), actual);
    const filas = [];
    for (let mes = desde; mes <= actual; mes = masMeses(mes, 1)) {
      const previa = filas[filas.length - 1], enCurso = mes === actual;
      const c = cierres.get(mes) || {};
      const de = (tipo) => suma(S.ahorros.filter((a) => a.mes === mes && a.tipo === tipo).map((a) => a.monto));
      const compra = de('compra'), uso = de('uso'), inversion = de('inversion') - de('rescate');
      const cotizacion = (enCurso && S.config.cotiz_usd) || c.cotizacion || null;
      const real = enCurso ? t.liquido : c.liquido_usd;
      const estimado = real == null;
      const liquido = !estimado ? real : previa && previa.liquido != null ? previa.liquido + compra - uso : null;
      const invertido = (enCurso ? t.invertido : c.invertido_usd) ?? null;
      const total = !estimado && invertido != null ? liquido + invertido : null;
      const gastos = gastosDe(S, mes, actual);
      const pesos = (enCurso ? t.pesosCierre : c.pesos) ?? null;
      const pesosUsd = pesos != null && cotizacion ? pesos / cotizacion : null; // los dólares que se podrían comprar
      const dif = (a, b) => (a != null && b != null ? a - b : null);
      const cambioInvertido = previa ? dif(invertido, previa.invertido) : null;
      const inversionUsd = inversion === 0 ? 0 : cotizacion ? inversion / cotizacion : null;
      filas.push({
        mes, enCurso, compra, uso, inversion, inversionUsd, cotizacion, liquido, estimado, invertido, total,
        gastado: gastos && suma(gastos.map((g) => g.gastado)),
        pesos, pesosUsd, conPesos: total != null && pesosUsd != null ? total + pesosUsd : null, comentario: c.comentario || '',
        cambioLiquido: estimado ? compra - uso : previa && !previa.estimado ? dif(liquido, previa.liquido) : null,
        cambioInvertido, cambioTotal: previa ? dif(total, previa.total) : null,
        resultado: dif(cambioInvertido, inversionUsd), // lo que ganó o perdió lo invertido
      });
    }
    // Ritmo: promedio de lo que cambió el total en los últimos 12 meses ya cerrados.
    const cambios = filas.filter((f) => !f.enCurso && f.cambioTotal != null).slice(-12).map((f) => f.cambioTotal);
    return { filas, ritmo: cambios.length ? suma(cambios) / cambios.length : null, meses: cambios.length };
  }

  // Cómo seguiría el ahorro si lo que queda cada mes en Gastos se pasara a dólares. Lo del mes en
  // curso va al dólar de hoy; lo de los siguientes, a un dólar que sube como el IPC de las
  // proyecciones, igual que los montos. Después del último mes seguido con ingresos y gastos
  // cargados se estima: cada mes repite, en dólares, lo que quedó en el mismo mes del último año
  // cargado, así vuelven los aguinaldos y el bono. El alquiler se saca si su contrato ya terminó.
  function proyeccionGastos(S, hoyF, n) {
    const actual = mesDe(hoyF), { cotiz_usd: dolar, ipc_mensual: ipc } = S.config, filas = [];
    if (!(dolar > 0)) return filas;
    const F = flujo(S, [masMeses(actual, n)], hoyF);
    let total = totales(S, hoyF).total + F[actual].saldo / dolar;
    for (let i = 1; i <= n; i++) {
      const mes = masMeses(actual, i), f = F[mes];
      if (!f.ingresosTotal || !f.gastosTotal) break;
      const queda = f.neto / (dolar * Math.pow(1 + ipc / 100, i));
      total += queda;
      filas.push({ mes, queda, total, estimado: false });
    }
    const cargados = filas.length, alquilados = [...new Set(S.alquileres.map((a) => a.item_id).filter((id) => id != null))];
    if (cargados < 12) return filas;
    for (let i = cargados + 1; i <= n; i++) {
      const mes = masMeses(actual, i), k = cargados - 11 + ((i - cargados - 1) % 12), modelo = masMeses(actual, k); // el mismo mes del último año
      const terminados = alquilados.filter((id) => alquilerMes(S, id, modelo) && !alquilerMes(S, id, mes));
      const alquiler = suma(S.montos.filter((m) => m.mes === modelo && terminados.includes(m.item_id)).map((m) => m.monto));
      const queda = filas[k - 1].queda - alquiler / (dolar * Math.pow(1 + ipc / 100, k));
      total += queda;
      filas.push({ mes, queda, total, estimado: true });
    }
    return filas;
  }

  // Cuándo se llega a la meta con este ritmo, y cuánto por mes haría falta para llegar en otros
  // meses: el elegido o, si no hay, un año y medio año antes.
  function metaAhorro({ meta, metaMes, total, ritmo, actual }) {
    const falta = r2(meta - total);
    if (falta <= 0) return { falta: 0, meses: 0, llega: actual, opciones: [] };
    const meses = ritmo > 0 ? Math.ceil(falta / ritmo) : null;
    const plazos = metaMes ? [difMeses(actual, metaMes)] : meses ? [meses - 12, meses - 6] : [12, 24];
    return {
      falta, meses, llega: meses && meses <= 1200 ? masMeses(actual, meses) : null,
      opciones: plazos.filter((n) => n > 0).map((n) => ({ mes: masMeses(actual, n), porMes: falta / n, extra: falta / n - (ritmo || 0) })),
    };
  }

  // Texto copiado de una planilla: filas por renglón, columnas por tabulación. null es celda vacía.
  function leerPegado(texto) {
    return texto.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((r) => r.split('\t').map((celda) => {
      const t = celda.trim();
      if (t === '' || t === '–' || t === '-') return null;
      // "1,234.56" y "50,000" son de otro formato: mejor no adivinar.
      const n = /,.*\.|,\d{3}$/.test(t) ? NaN : leerNumero(t);
      if (n == null || !Number.isFinite(n) || Math.abs(n) >= 1e13) throw new Error(`"${t.slice(0, 30)}" no es un monto`);
      return r2(n);
    }));
  }

  // Qué guardar al escribir montos en la planilla de gastos. Lo escrito queda fijo; lo que
  // estaba proyectado desde esa celda se recalcula, o se vacía si la celda se vacía.
  // En los gastos que se pagan de a poco, bajar el mes en curso (o vaciarlo) es haber gastado:
  // el monto del mes y su proyección no cambian. Escribir más que ese monto sí lo cambia.
  function cambiosPlanilla(montos, ipc, cambios, items = [], actual = null) {
    const deAPoco = new Set(items.filter((i) => i.de_a_poco).map((i) => i.id));
    const clave = (x) => x.item_id + '|' + x.mes;
    const antes = new Map(montos.map((m) => [clave(m), m])), tocadas = new Map(cambios.map((x) => [clave(x), x]));
    const cambia = (x) => { const a = antes.get(clave(x)); return x.monto == null ? !!a : !a || a.monto !== x.monto; };
    const filas = [], borrar = [];
    for (const x of tocadas.values()) {
      const { item_id, mes, monto } = x, a = antes.get(clave(x));
      const gastado = (a && a.gastado) || 0;
      if (a && mes === actual && deAPoco.has(item_id) && (monto || 0) <= a.monto) {
        const nuevo = r2(a.monto - (monto || 0));
        if ((monto || 0) !== Math.max(0, r2(a.monto - gastado))) filas.push({ item_id, mes, monto: a.monto, base_mes: a.base_mes, hecho: a.hecho, gastado: nuevo });
        continue;
      }
      if (!cambia(x)) {
        const base = a && a.base_mes && tocadas.get(clave({ item_id, mes: a.base_mes }));
        if (base && cambia(base)) filas.push({ item_id, mes, monto, base_mes: null, hecho: a.hecho, gastado });
        continue;
      }
      if (monto == null) borrar.push({ item_id, mes });
      else filas.push({ item_id, mes, monto, base_mes: null, hecho: !!a && a.hecho, gastado: mes === actual && deAPoco.has(item_id) ? 0 : gastado });
      for (const h of montos) {
        if (h.item_id !== item_id || h.base_mes !== mes || tocadas.has(clave(h))) continue;
        if (h.hecho) { if (monto == null) filas.push({ item_id, mes: h.mes, monto: h.monto, base_mes: null, hecho: true, gastado: h.gastado || 0 }); }
        else if (monto == null) borrar.push({ item_id, mes: h.mes });
        else filas.push({ item_id, mes: h.mes, monto: proyectar(monto, ipc, difMeses(mes, h.mes)), base_mes: mes, hecho: false, gastado: h.gastado || 0 });
      }
    }
    return { filas, borrar };
  }

  // Proyecta un monto por los n meses siguientes. Los meses cargados a mano o ya pagados no se pisan.
  function proyeccion(montos, ipc, base, n) {
    const suyos = new Map(montos.filter((m) => m.item_id === base.item_id).map((m) => [m.mes, m]));
    const filas = [{ ...base, base_mes: null }];
    let salteados = 0;
    for (let i = 1; i <= n; i++) {
      const mes = masMeses(base.mes, i), x = suyos.get(mes);
      if (x && (!x.base_mes || x.hecho)) { salteados++; continue; }
      filas.push({ item_id: base.item_id, mes, monto: proyectar(base.monto, ipc, i), base_mes: base.mes, hecho: false, gastado: (x && x.gastado) || 0 });
    }
    return { filas, salteados };
  }

  // Al avanzar el mes, sigue las proyecciones que llegaban al final (hasta) por los meses nuevos.
  // Las que terminan antes se cortaron a propósito y quedan como están.
  function extender(montos, ipc, hasta, nuevoHasta) {
    const porItem = new Map(), filas = [];
    montos.forEach((m) => porItem.set(m.item_id, [...(porItem.get(m.item_id) || []), m]));
    porItem.forEach((suyos, item_id) => {
      const ultimo = suyos.filter((m) => m.base_mes).sort((a, b) => (a.mes < b.mes ? 1 : -1))[0];
      if (!ultimo || ultimo.mes < hasta) return;
      const base = suyos.find((m) => m.mes === ultimo.base_mes) || ultimo;
      const cargados = new Set(suyos.map((m) => m.mes));
      for (let m = masMeses(hasta, 1); m <= nuevoHasta; m = masMeses(m, 1)) {
        if (!cargados.has(m)) filas.push({ item_id, mes: m, monto: proyectar(base.monto, ipc, difMeses(base.mes, m)), base_mes: ultimo.base_mes, hecho: false });
      }
    });
    return filas;
  }

  // ---------- ingresos en dólares ----------
  // Se pasan a pesos con la cotización más cara del BNA (la de venta), no con la de compra.
  const cotizIngreso = (config) => Math.max(config.cotiz_usd || 0, config.cotiz_usd_compra || 0);
  // Los que hay que actualizar por la cotización: ni cobrados ni de meses cerrados.
  function montosEnDolares(S, actual) {
    const cotiz = cotizIngreso(S.config);
    if (!cotiz) return [];
    return S.montos.filter((m) => m.monto_usd != null && !m.hecho && m.mes >= actual)
      .map((m) => ({ ...m, monto: r2(m.monto_usd * cotiz) })).filter((m) => m.monto !== S.montos.find((x) => x.item_id === m.item_id && x.mes === m.mes).monto);
  }

  // ---------- gastos por día trabajado ----------
  const porDiaDe = (S, itemId) => S.porDia.find((p) => p.item_id === itemId);
  // Valor de la hora en un mes: el último puesto a mano, más el IPC de cada mes que pasó. Para
  // enero se usa el IPC de noviembre. Si todavía no salió, se estima con el de las proyecciones.
  function valorHora(S, itemId, mes) {
    const ancla = S.porDiaValores.filter((v) => v.item_id === itemId && v.mes <= mes).sort((a, b) => (a.mes < b.mes ? 1 : -1))[0];
    if (!ancla) return null;
    const publicados = new Map(S.ipc.map((x) => [x.mes, x.valor]));
    let valor = ancla.valor, ultimo = null, estimados = 0;
    for (let m = ancla.mes; m < mes;) {
      m = masMeses(m, 1);
      const de = masMeses(m, -2), real = publicados.get(de), ipc = real == null ? S.config.ipc_mensual : real;
      ultimo = { previo: valor, mes: de, ipc, estimado: real == null };
      if (real == null) estimados++;
      valor = r2(valor * (1 + ipc / 100));
    }
    return { valor, ancla, ultimo, estimados };
  }
  function porDia(S, p, mes) {
    const hora = valorHora(S, p.item_id, mes);
    if (!hora) return null;
    const suyos = S.porDiaPagos.filter((x) => x.item_id === p.item_id && mesDe(x.fecha) === mes);
    const deDia = new Map(suyos.filter((x) => x.clase === 'dia').map((x) => [x.fecha, x]));
    const extra = new Set(S.feriados.map((x) => x.fecha)), dias = [], sinTrabajo = [], fin = finDeMes(mes);
    for (let f = mes; f <= fin; f = masDias(f, 1)) {
      const x = deDia.get(f), toca = p.dias.includes(new Date(utc(f)).getUTCDay());
      const feriado = feriados(Number(f.slice(0, 4))).has(f) || extra.has(f), comun = toca && !feriado;
      if (toca && feriado && !x) sinTrabajo.push(f);
      if (!comun && !x) continue;
      const horas = x && x.horas != null ? x.horas : p.horas, pagado = x ? x.pagado : null;
      dias.push({ fecha: f, comun, horas, pagado, monto: pagado != null ? pagado : r2(horas * hora.valor) });
    }
    const jornales = r2(suma(dias.map((d) => d.monto)));
    const pagoDe = (clase) => { const x = suyos.find((y) => y.clase === clase); return x ? x.pagado : null; };
    const ag = pagoDe('aguinaldo'), otros = pagoDe('otro') || 0;
    const lleva = p.aguinaldo && /-(06|12)-/.test(mes);
    const aguinaldo = lleva ? { pagado: ag, monto: ag != null ? ag : r2(jornales / 2) } : null;
    const total = r2(jornales + (aguinaldo ? aguinaldo.monto : 0));
    const pagado = r2(suma(dias.map((d) => d.pagado || 0)) + (aguinaldo && ag ? ag : 0) + otros);
    return { hora, dias, sinTrabajo, jornales, aguinaldo, otros, total, pagado, queda: Math.max(0, r2(total - pagado)) };
  }
  // Lo que hay que corregir en los montos para que coincidan con el cálculo, en los meses dados.
  function montosPorDia(S, meses) {
    const filas = [];
    S.porDia.forEach((p) => meses.forEach((mes) => {
      const c = porDia(S, p, mes);
      if (!c) return;
      const m = S.montos.find((x) => x.item_id === p.item_id && x.mes === mes);
      const fila = { item_id: p.item_id, mes, monto: c.total, base_mes: null, hecho: false, gastado: c.pagado };
      if (!m || Object.keys(fila).some((k) => m[k] !== fila[k])) filas.push(fila);
    }));
    return filas;
  }
  // ---------- calendario de pagos ----------
  // Los pagos con fecha de un mes: los vencimientos que caen ahí, aunque sean del mes anterior y
  // hayan pasado por no ser hábiles, y los días trabajados. En sinFecha queda lo que tiene monto
  // y no tiene día, y en despues lo que es del mes y vence en el siguiente.
  function calendarioPagos(S, mes) {
    const previo = masMeses(mes, -1), pagos = [], sinFecha = [], despues = [];
    [previo, mes].forEach((m) => {
      const poner = (x) => {
        if (x.fecha && mesDe(x.fecha) === mes) pagos.push(x);
        else if (m === mes) (x.fecha ? despues : sinFecha).push(x);
      };
      const fecha = (x) => (x.vence_dia ? vencimiento(S, x.vence_dia, m) : null);
      [...S.tarjetas].sort((a, b) => a.orden - b.orden).forEach((t) => {
        const r = tarjetaMes(S, t, m);
        if (r.total > 0) poner({ tarjeta: t, mes: m, fecha: fecha(t), monto: r2(r.total), pagado: r.paga });
      });
      S.items.filter((i) => i.tipo === 'gasto').sort((a, b) => a.orden - b.orden).forEach((item) => {
        const x = S.montos.find((y) => y.item_id === item.id && y.mes === m), p = porDiaDe(S, item.id), c = p && porDia(S, p, m);
        if (c) {
          c.dias.filter((d) => d.monto > 0).forEach((d) => poner({ item, mes: m, fecha: d.fecha, monto: d.monto, pagado: d.pagado != null }));
          if (c.aguinaldo && c.aguinaldo.monto > 0) poner({ item, mes: m, fecha: null, detalle: 'Aguinaldo', monto: c.aguinaldo.monto, pagado: c.aguinaldo.pagado != null });
        } else if (x && x.monto > 0) poner({ item, mes: m, fecha: item.de_a_poco ? null : fecha(item), monto: x.monto, pagado: !!x.hecho });
      });
    });
    pagos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
    return { pagos, sinFecha, despues };
  }

  // ---------- alquileres ----------
  // Un contrato en tramos de monto fijo. Cada ajuste acumula el IPC de tantos meses como dura el
  // tramo, hasta dos meses antes: el de septiembre usa mayo, junio y julio. Lo que no se publicó
  // se estima con el IPC de las proyecciones. Un monto real cargado reemplaza al calculado.
  function tramosAlquiler(S, a) {
    const publicados = new Map(S.ipc.map((x) => [x.mes, x.valor])), cada = a.ajuste_cada || a.meses, tramos = [];
    for (let k = 0; k < a.meses; k += cada) {
      const desde = masMeses(a.inicio, k), hasta = masMeses(a.inicio, Math.min(k + cada, a.meses) - 1), previo = tramos[tramos.length - 1];
      const t = { desde, hasta, meses: difMeses(desde, hasta) + 1, ipcs: [], calculado: a.monto, real: null, estimado: false };
      if (previo) {
        let factor = 1;
        for (let i = cada + 1; i >= 2; i--) {
          const mes = masMeses(desde, -i), valor = publicados.get(mes);
          t.ipcs.push({ mes, valor: valor == null ? S.config.ipc_mensual : valor, estimado: valor == null });
          factor *= 1 + t.ipcs[t.ipcs.length - 1].valor / 100;
        }
        t.calculado = r2(previo.bruto * factor);
        const v = S.alquilerValores.find((x) => x.alquiler_id === a.id && x.mes === desde);
        t.real = v ? v.monto : null;
        t.estimado = t.real == null && (previo.estimado || t.ipcs.some((x) => x.estimado));
      }
      t.bruto = t.real == null ? t.calculado : t.real;
      t.suba = previo ? (t.bruto / previo.bruto - 1) * 100 : null;
      t.comision = r2(t.bruto * a.comision / 100);
      t.neto = r2(t.bruto - t.comision);
      tramos.push(t);
    }
    return tramos;
  }
  // Los contratos que forman un ingreso en un mes, y su neto. null si ninguno está vigente.
  function alquilerMes(S, itemId, mes) {
    const partes = S.alquileres.filter((a) => a.item_id === itemId)
      .map((a) => ({ alquiler: a, tramo: tramosAlquiler(S, a).find((t) => mes >= t.desde && mes <= t.hasta) })).filter((x) => x.tramo);
    return partes.length ? { partes, neto: r2(suma(partes.map((x) => x.tramo.neto))), estimado: partes.some((x) => x.tramo.estimado) } : null;
  }
  // Lo que hay que corregir en Gastos. Lo cobrado no cambia, y el mes en curso solo se actualiza
  // si ya estaba en la planilla: si no, es que se cobró y está en los pesos de hoy.
  function montosAlquiler(S, meses, actual) {
    const filas = [];
    new Set(S.alquileres.filter((a) => a.item_id != null).map((a) => a.item_id)).forEach((item_id) => meses.forEach((mes) => {
      const x = alquilerMes(S, item_id, mes), m = S.montos.find((y) => y.item_id === item_id && y.mes === mes);
      if (!x || (m ? m.hecho : mes <= actual)) return;
      if (!m || m.monto !== x.neto || m.base_mes || m.monto_usd != null) filas.push({ item_id, mes, monto: x.neto, monto_usd: null, base_mes: null, hecho: false, gastado: 0 });
    }));
    return filas;
  }

  // ---------- sueldo ----------
  // Ganancias, valores por mes de ARCA para julio a diciembre de 2026 (artículos 30 y 94). Las
  // tablas acumuladas de cada mes son la suma de estos valores. Cambian en enero y julio con el IPC
  // del semestre anterior, así que los semestres que siguen se calculan.
  const GANANCIAS = {
    desde: '2026-07-01', subaAnterior: 1.16845926463622,
    soltero: 501639.28 + 2407868.55, conyuge: 472443.59, hijo: 238255.03,
    escala: [[194746.14, 5], [194746.14, 9], [194746.14, 12], [292119.21, 15], [876357.63, 19], [876357.63, 23], [1314536.45, 27], [1971804.67, 31], [Infinity, 35]], // ancho de cada tramo y su %
  };
  // Sueldo máximo sobre el que se descuentan los aportes, por mes trabajado (ANSES, resoluciones
  // 304 y 327/2026). Sube todos los meses con el IPC de dos meses antes. Al cobrar rige el del mes
  // anterior: así cierran los aportes de un recibo real de diciembre de 2026.
  const TOPES_APORTES = [{ mes: '2026-11-01', valor: 4861685.38 }, { mes: '2026-12-01', valor: 4967183.95 }];
  const PRIMER_ANIO_GANANCIAS = 2026;

  const ipcDe = (S) => { const m = new Map(S.ipc.map((x) => [x.mes, x.valor])); return (mes) => ({ valor: m.has(mes) ? m.get(mes) : S.config.ipc_mensual, estimado: !m.has(mes) }); };
  const factorIpc = (ipc, desde, n) => { let f = 1; for (let i = 0; i < n; i++) f *= 1 + ipc(masMeses(desde, i)).valor / 100; return f; };

  // El aumento que se cobra en un mes. El real, si está cargado. Si no, y toca según la
  // periodicidad, el IPC de los meses anteriores: el de febrero acumula noviembre, diciembre y enero.
  function aumentoSueldo(S, mes) {
    const s = S.sueldo[0], real = S.sueldoAumentos.find((x) => x.mes === mes), ultimo = S.sueldoAumentos.reduce((u, x) => (x.mes > u ? x.mes : u), '');
    const toca = mes > s.aumento_mes && difMeses(s.aumento_mes, mes) % s.aumento_cada === 0, ipc = ipcDe(S);
    const ipcs = toca || real ? Array.from({ length: s.aumento_cada }, (_, i) => masMeses(mes, i - s.aumento_cada)).map((m) => ({ mes: m, ...ipc(m) })) : [];
    const calculado = (ipcs.reduce((f, x) => f * (1 + x.valor / 100), 1) - 1) * 100;
    if (real) return { porcentaje: real.porcentaje, real: real.porcentaje, calculado, ipcs, estimado: false };
    return toca && mes > ultimo ? { porcentaje: calculado, real: null, calculado, ipcs, estimado: true } : null;
  }
  function brutoSueldo(S, mes) {
    const s = S.sueldo[0], factor = (m) => { const a = aumentoSueldo(S, m); return a ? 1 + a.porcentaje / 100 : 1; };
    let b = s.bruto;
    for (let m = s.bruto_mes; m < mes;) { m = masMeses(m, 1); b *= factor(m); }
    for (let m = s.bruto_mes; m > mes; m = masMeses(m, -1)) b /= factor(m);
    return r2(b);
  }
  function semestreGanancias(ipc, mes) {
    const inicio = mes.slice(0, 5) + (mes.slice(5, 7) < '07' ? '01-01' : '07-01');
    if (inicio < GANANCIAS.desde) return 1 / GANANCIAS.subaAnterior;
    return factorIpc(ipc, GANANCIAS.desde, difMeses(GANANCIAS.desde, inicio));
  }
  function topeAportes(ipc, mesCobro) {
    const mes = masMeses(mesCobro, -1), primero = TOPES_APORTES[0], t = TOPES_APORTES.filter((x) => x.mes <= mes).pop();
    return t ? t.valor * factorIpc(ipc, masMeses(t.mes, -1), difMeses(t.mes, mes)) : primero.valor / factorIpc(ipc, masMeses(mes, -1), difMeses(mes, primero.mes));
  }
  // Días de vacaciones por antigüedad al 31 de diciembre anterior al cobro (LCT, artículo 150).
  function diasVacaciones(ingreso, anioCobro) {
    const cierre = `${anioCobro - 1}-12-31`, supera = (n) => `${Number(ingreso.slice(0, 4)) + n}${ingreso.slice(4)}` < cierre;
    if (ingreso > `${anioCobro - 1}-06-30`) return 0; // con menos de seis meses la cuenta es otra
    return supera(20) ? 35 : supera(10) ? 28 : supera(5) ? 21 : 14;
  }
  function impuestoEscala(base, tramos) {
    let resto = Math.max(0, base), t = 0;
    for (const [ancho, pc] of tramos) { const x = Math.min(resto, ancho); t += x * pc / 100; resto -= x; }
    return t;
  }
  // Los doce meses de un año, porque Ganancias se retiene sobre lo acumulado desde enero (RG 4003).
  // Cada mes suma una doceava parte por el aguinaldo, en el sueldo y en las deducciones; al cobrarlo
  // se reemplaza por el real. El plus por vacaciones se reparte en lo que queda del año.
  // La compensación de gastos y el bono van sin descuentos.
  function sueldosAnio(S, anio) {
    const s = S.sueldo[0], ipc = ipcDe(S), pc = [s.jubilacion, s.obra_social, s.ley], filas = [];
    const recibos = S.sueldoMeses.slice().sort((a, b) => (a.mes < b.mes ? -1 : 1));
    let base = 0, retenido = 0, doceavas = 0, diferido = 0;
    const anchos = GANANCIAS.escala.map(() => 0);
    for (let i = 0; i < 12; i++) {
      const mes = masMeses(`${anio}-01-01`, i), bruto = brutoSueldo(S, mes), tope = topeAportes(ipc, mes), recibo = recibos.find((x) => x.mes === mes) || {};
      const toca = s.vacaciones_mes === i + 1, dias = toca && s.vacaciones_pc == null && s.ingreso ? diasVacaciones(s.ingreso, anio) : 0;
      // Cada día de vacaciones se paga como 1/25 del sueldo y no como 1/30.
      const plus = !toca ? 0 : r2(s.vacaciones_pc != null ? bruto * s.vacaciones_pc / 100 : dias * (bruto / 25 - bruto / 30));
      const aportes = pc.map((x) => r2(Math.min(bruto + plus, tope) * x / 100)), k = semestreGanancias(ipc, mes);
      const deducciones = (GANANCIAS.soltero + (s.conyuge ? GANANCIAS.conyuge : 0) + s.hijos * GANANCIAS.hijo) * k;
      const aportesPlus = (Math.min(bruto + plus, tope) - Math.min(bruto, tope)) * suma(pc) / 100;
      diferido += (plus - aportesPlus) / (12 - i);
      const gravado = bruto - suma(aportes) + aportesPlus + diferido;
      base += gravado * 13 / 12 - deducciones * 13 / 12 - s.otras;
      doceavas += gravado / 12;
      const medio = i % 6 === 5 ? Math.max(...filas.slice(-5).map((x) => x.bruto), bruto) / 2 : 0;
      const sac = medio - Math.min(medio, tope / 2) * suma(pc) / 100;
      if (medio) { base += sac - doceavas; doceavas = 0; }
      GANANCIAS.escala.forEach(([a], j) => { anchos[j] += a * k; });
      const f = { mes, bruto, aportes, topeado: bruto + plus > tope, plus: plus ? { dias, monto: plus } : null, ganancias: null, aguinaldo: null };
      if (anio >= PRIMER_ANIO_GANANCIAS) {
        const calculada = r2(Math.min(impuestoEscala(base, GANANCIAS.escala.map(([, p], j) => [anchos[j], p])) - retenido, bruto * 0.35));
        f.gananciasReal = recibo.ganancias != null;
        f.ganancias = f.gananciasReal ? recibo.ganancias : calculada;
        retenido += f.ganancias;
        f.compensacion = (recibos.filter((x) => x.mes <= mes && x.compensacion != null).pop() || {}).compensacion || 0;
        f.neto = r2(bruto + plus - suma(aportes) - f.ganancias + f.compensacion);
        if (s.aguinaldo && medio) f.aguinaldo = { bruto: r2(medio), neto: r2(sac) };
        f.bono = recibo.bono != null ? recibo.bono : s.bono_mes === i + 1 ? r2((s.bono_neto ? f.neto : bruto) * s.bono_sueldos) : 0;
        f.total = r2(f.neto + (f.aguinaldo ? f.aguinaldo.neto : 0) + f.bono);
      }
      filas.push(f);
    }
    return filas;
  }
  // El sueldo de un mes, o null si falta el bruto.
  function sueldoMes(S, mes) {
    if (!S.sueldo.length || S.sueldo[0].bruto == null) return null;
    return sueldosAnio(S, Number(mes.slice(0, 4)))[Number(mes.slice(5, 7)) - 1];
  }
  // Lo que entra en Gastos en un mes: el sueldo del mes anterior, que se cobra el último día hábil,
  // con su plus y su bono. El aguinaldo de diciembre se paga antes y entra en diciembre, salvo que
  // se indique que llega con el sueldo.
  function cobroSueldo(S, mes) {
    const de = masMeses(mes, -1);
    if (de < `${PRIMER_ANIO_GANANCIAS}-01-01`) return null;
    const x = sueldoMes(S, de);
    if (!x) return null;
    const esDic = (m) => m.slice(5, 7) === '12', antes = S.sueldo[0].aguinaldo_dic_antes !== false;
    const conSueldo = x.aguinaldo && !(antes && esDic(de)) ? { mes: de, neto: x.aguinaldo.neto } : null;
    const propio = antes && esDic(mes) ? sueldoMes(S, mes).aguinaldo : null;
    const aguinaldo = conSueldo || (propio ? { mes, neto: propio.neto } : null);
    return { de, neto: x.neto, bono: x.bono, aguinaldo, total: r2(x.neto + x.bono + (aguinaldo ? aguinaldo.neto : 0)) };
  }
  const sueldoItem = (S, itemId, mes) => (S.sueldo.length && S.sueldo[0].item_id === itemId ? cobroSueldo(S, mes) : null);
  // Igual que con los alquileres: lo cobrado no cambia y el mes en curso no se agrega.
  function montosSueldo(S, meses, actual) {
    const item_id = S.sueldo.length ? S.sueldo[0].item_id : null, filas = [];
    if (item_id == null || S.sueldo[0].bruto == null) return filas;
    meses.forEach((mes) => {
      const m = S.montos.find((y) => y.item_id === item_id && y.mes === mes);
      if (m ? m.hecho : mes <= actual) return;
      const x = cobroSueldo(S, mes);
      if (x && (!m || m.monto !== x.total || m.base_mes || m.monto_usd != null)) filas.push({ item_id, mes, monto: x.total, monto_usd: null, base_mes: null, hecho: false, gastado: 0 });
    });
    return filas;
  }
  // Cuánto subieron el sueldo y los precios entre el primer aumento cargado y el último.
  function sueldoVsIpc(S) {
    const xs = S.sueldoAumentos.filter((x) => x.porcentaje).sort((a, b) => (a.mes < b.mes ? -1 : 1)), ipc = ipcDe(S);
    if (xs.length < 2) return null;
    const desde = xs[0].mes, hasta = xs[xs.length - 1].mes, n = difMeses(desde, hasta);
    if (Array.from({ length: n }, (_, i) => ipc(masMeses(desde, i))).some((x) => x.estimado)) return null;
    return { desde, hasta, sueldo: (xs.slice(1).reduce((f, x) => f * (1 + x.porcentaje / 100), 1) - 1) * 100, ipc: (factorIpc(ipc, desde, n) - 1) * 100 };
  }

  // Lo publicado, revisado antes de guardarlo. El IPC sale del Indec; de los feriados solo
  // interesan los que no están en la ley, porque los trasladables llegan con su fecha original.
  const leerIpc = (xs) => xs.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.fecha) && x.fecha >= '2021-01-01' && Number.isFinite(x.valor) && x.valor > -10 && x.valor < 60)
    .map((x) => ({ mes: mesDe(x.fecha), valor: r2(x.valor) }));
  const leerFeriados = (xs) => xs.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.fecha) && x.tipo !== 'trasladable' && !feriados(Number(x.fecha.slice(0, 4))).has(x.fecha))
    .map((x) => ({ fecha: x.fecha, nombre: String(x.nombre || '').slice(0, 80) }));

  const api = { adelantos, mesRendimiento, pagosPendientes, proyeccionGastos, calendarioPagos, masDias, habilDesde, vencimiento, habilAnterior, diasVacaciones, aumentoSueldo, brutoSueldo, sueldosAnio, sueldoMes, cobroSueldo, sueldoItem, montosSueldo, sueldoVsIpc, tramosAlquiler, alquilerMes, montosAlquiler, alertaMes, cotizIngreso, montosEnDolares, porDiaDe, valorHora, porDia, montosPorDia, leerIpc, leerFeriados, hoy, mesDe, masMeses, difMeses, finDeMes, dias, feriados, leerNumero, proyectar, diasPorRendir, rendimientos, rendimientoEsperado, tasaFondo, valorCuenta, totales, tarjetaMes, flujo, resumen, metaAhorro, DESDE_GASTOS, gastosMes, gastosDe, leerPegado, queda, cambiosPlanilla, proyeccion, extender, r2 };
  if (typeof module !== 'undefined') module.exports = api; else raiz.Calc = api;
})(typeof window === 'undefined' ? globalThis : window);
