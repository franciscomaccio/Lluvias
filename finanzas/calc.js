// Cuentas de la página, sin DOM ni red. Los meses son textos 'AAAA-MM-01' y las fechas 'AAAA-MM-DD'.
(function (raiz) {
  'use strict';
  const DIA = 86400000;
  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const suma = (xs) => xs.reduce((a, x) => a + x, 0);
  const utc = (f) => Date.parse(f + 'T00:00:00Z');
  const dias = (a, b) => Math.round((utc(b) - utc(a)) / DIA);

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

  // Plan de FIMA: interés simple TNA/365 por tramo; al final de cada tramo se suma el
  // rendimiento y se resta el retiro. "restante" es lo que falta acreditar desde hoy.
  function fima(plan, movs, hoyF) {
    const orden = movs.filter((m) => m.fecha >= plan.desde && m.fecha <= plan.hasta)
      .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.id - b.id));
    let saldo = plan.monto_inicial, desde = plan.desde, total = 0, restante = 0;
    const filas = [];
    const tramo = (hasta, mov) => {
      const d = dias(desde, hasta), pct = plan.tna / 100 / 365 * d, rend = saldo * pct;
      const faltan = d === 0 ? 0 : Math.max(0, dias(hoyF > desde ? hoyF : desde, hasta));
      const fila = { inicial: saldo, desde, hasta, dias: d, pct, rend, retiro: mov ? mov.retiro : 0, mov };
      total += rend;
      if (d) restante += rend * Math.min(faltan, d) / d;
      saldo = saldo + rend - fila.retiro;
      filas.push(fila);
      desde = hasta;
    };
    orden.forEach((m) => tramo(m.fecha, m));
    tramo(plan.hasta, null);
    return { filas, total, restante, final: saldo };
  }

  function rendimientoFima(S, mes, hoyF) {
    const plan = S.fima.find((p) => p.mes === mes);
    if (!plan) return 0;
    const f = fima(plan, S.movs.filter((m) => m.mes === mes), hoyF);
    return r2(S.config.fima_modo === 'mes' ? f.total : f.restante);
  }

  const valorCuenta = (S, c, hoyF) =>
    (c.resta ? -1 : 1) * (c.monto + (c.suma_fima ? rendimientoFima(S, mesDe(hoyF), hoyF) : 0));

  function totales(S, hoyF) {
    const { cotiz_usd: usd, cotiz_eur: eur } = S.config;
    const de = (s) => S.cuentas.filter((c) => c.seccion === s);
    const pesos = suma(de('pesos').map((c) => valorCuenta(S, c, hoyF)));
    const pesosTeorico = suma(de('pesos').filter((c) => c.en_teorico).map((c) => valorCuenta(S, c, hoyF)));
    const liquidoUsd = suma(de('usd_liquido').map((c) => c.monto));
    const euros = suma(de('usd_liquido').map((c) => c.monto_eur));
    const invertido = suma(de('usd_invertido').map((c) => c.monto));
    const enUsd = (p) => (usd > 0 ? p / usd : 0);
    const liquido = liquidoUsd + enUsd(euros * eur);
    const total = liquido + invertido;
    const poder = enUsd(pesosTeorico);
    return {
      pesos, pesosTeorico, liquidoUsd, euros, liquido, invertido, total, poder,
      totalPesos: total * usd, teorico: total + poder,
      teoricoPesos: total * usd + pesosTeorico,
      pctInvertido: total ? invertido / total : 0,
    };
  }

  function tarjetaMes(S, t, mes) {
    const ids = new Set(S.consumos.filter((c) => c.tarjeta_id === t.id).map((c) => c.id));
    const sub = suma(S.consumoMontos.filter((m) => m.mes === mes && ids.has(m.consumo_id)).map((m) => m.monto));
    return { sub, total: sub * (1 + t.recargo / 100), paga: S.pagos.some((p) => p.tarjeta_id === t.id && p.mes === mes) };
  }

  // En el mes actual el disponible son los pesos de la primera pantalla, así que lo ya
  // pagado o cobrado no se cuenta. En los meses pasados se muestra todo, sin saldo.
  function flujo(S, meses, hoyF) {
    const actual = mesDe(hoyF), out = {};
    let anterior = 0;
    const tipo = new Map(S.items.map((i) => [i.id, i.tipo]));
    const calc = (mes) => {
      const cuenta = (hecho) => mes !== actual || !hecho;
      const ms = S.montos.filter((m) => m.mes === mes && cuenta(m.hecho));
      const tarjetas = suma(S.tarjetas.map((t) => tarjetaMes(S, t, mes)).filter((t) => cuenta(t.paga)).map((t) => t.total));
      const gastos = tarjetas + suma(ms.filter((m) => tipo.get(m.item_id) === 'gasto').map((m) => m.monto));
      const ingresos = suma(ms.filter((m) => tipo.get(m.item_id) === 'ingreso').map((m) => m.monto));
      return { tarjetas, gastos, ingresos };
    };
    const ultimo = meses.reduce((a, b) => (a > b ? a : b), actual);
    for (let m = actual; m <= ultimo; m = masMeses(m, 1)) {
      const f = calc(m);
      f.disponible = m === actual ? totales(S, hoyF).pesos : null;
      f.anterior = m === actual ? null : anterior;
      f.neto = (f.disponible || 0) + f.ingresos - f.gastos;
      f.saldo = anterior + f.neto;
      anterior = f.saldo;
      out[m] = f;
    }
    meses.filter((m) => m < actual).forEach((m) => {
      const f = calc(m);
      out[m] = { ...f, disponible: null, anterior: null, neto: f.ingresos - f.gastos, saldo: null };
    });
    return out;
  }

  const api = { hoy, mesDe, masMeses, difMeses, finDeMes, dias, leerNumero, proyectar, fima, rendimientoFima, valorCuenta, totales, tarjetaMes, flujo, r2 };
  if (typeof module !== 'undefined') module.exports = api; else raiz.Calc = api;
})(typeof window === 'undefined' ? globalThis : window);
