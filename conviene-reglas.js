// Reglas de la tarjeta "¿Qué conviene hoy?": ropa, riego, auto, pasto, ventilar, caminar, bici,
// perro, sol y asado.
// Son cuentas propias y simples con el pronóstico por hora de Open-Meteo, corregido en la hora
// actual con lo que mide la estación. No tocan la página: reciben datos y devuelven textos.
//
// Cada hora de las próximas 24 recibe un nivel por actividad:
//   2 = buen momento, 1 = se puede, con reparos, 0 = no conviene, null = no corresponde.
(() => {
  'use strict';

  const H = 3600e3, AHEAD = 24;
  const isNum = (v) => v !== null && v !== undefined && v !== '' && !isNaN(v);
  const num = (v, d) => isNum(v) ? Number(v) : d;

  // Probabilidad de lluvia (%) desde la que se la tiene en cuenta (igual que en pronostico.js) y desde
  // la que ya se avisa.
  const POSIBLE = 40, DUDOSA = 25;

  // om: respuesta de Open-Meteo ({ hourly, utc_offset_seconds }). now: ms.
  // est: { fresh, raining, temp, hum, wind, gust } de la estación, o null.
  // Devuelve las horas desde la actual: { from, hour, day, temp, hum, wind, gust, sun, light, prob, rain }.
  function horas(om, now, est) {
    const h = om && om.hourly;
    if (!h || !h.time) return [];
    const off = (om.utc_offset_seconds || 0) * 1000;
    const out = [];
    for (let i = 0; i + 1 < h.time.length; i++) {
      const from = Date.parse(h.time[i] + ':00Z') - off;
      if (from + H <= now) continue;
      if (!isNum(h.temperature_2m[i]) || !isNum(h.precipitation_probability[i + 1])) continue;
      out.push({
        from, hour: +h.time[i].slice(11, 13), day: h.time[i].slice(0, 10),
        temp: Number(h.temperature_2m[i]), hum: num(h.relative_humidity_2m[i], 60), wind: num(h.wind_speed_10m[i], 0),
        light: !!h.is_day[i], feels: num(h.apparent_temperature && h.apparent_temperature[i], Number(h.temperature_2m[i])),
        uv: Math.round(Math.max(num(h.uv_index && h.uv_index[i], 0), num(h.uv_index && h.uv_index[i + 1], 0))),
        nubes: num(h.cloud_cover && h.cloud_cover[i], 0),
        // Lluvia, ráfagas y sol son de la hora que TERMINA en cada valor: se toma el siguiente.
        gust: num(h.wind_gusts_10m[i + 1], 0), sun: num(h.shortwave_radiation[i + 1], 0),
        prob: Number(h.precipitation_probability[i + 1]), rain: num(h.precipitation[i + 1], 0),
      });
    }
    // La hora actual, con lo que mide la estación.
    if (out.length && out[0].from <= now && est && est.fresh) {
      const c = out[0];
      c.temp = num(est.temp, c.temp); c.hum = num(est.hum, c.hum); c.wind = num(est.wind, c.wind);
      c.gust = Math.max(c.gust, num(est.gust, 0)); c.feels = num(est.feels, c.feels); c.uv = Math.round(num(est.uv, c.uv));
      if (est.raining) { c.prob = 100; c.raining = true; }
    }
    return out;
  }

  // Qué parte de la ropa mojada se seca en una hora: depende de cuánta agua le falta al aire para
  // saturarse (kPa), del viento y del sol. Calibrado a ojo: una tarde de verano, unas 2 h; un día
  // templado de invierno con sol, unas 5 h.
  function secado(c) {
    const sat = 0.6108 * Math.exp(17.27 * c.temp / (c.temp + 237.3));
    const falta = sat * (1 - Math.min(100, c.hum) / 100);
    return falta * (0.06 + 0.006 * Math.min(40, c.wind)) + c.sun * 0.00025;
  }

  // ---------- Textos de hora ----------
  function textoHora(c, hoy) {
    return (c.day === hoy ? '' : 'mañana ') + (c.hour === 1 ? 'a la 1' : 'a las ' + c.hour) + ' h';
  }
  const desdeHora = (c, hoy) => (c.day === hoy ? '' : 'mañana ') + 'desde ' + (c.hour === 1 ? 'la 1' : 'las ' + c.hour) + ' h';
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const mmTxt = (v) => v.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' mm';
  const horasTxt = (n) => n <= 1 ? '1 h' : Math.round(n) + ' h';
  // "hoy", "mañana" o "pasado" para lluvias que pueden caer más allá de las 24 h.
  function cuando(c, hs) {
    if (c.raining) return 'ahora';
    if (c === hs[0]) return 'en cualquier momento';
    const dias = Math.round((Date.parse(c.day) - Date.parse(hs[0].day)) / 864e5);
    return (dias === 0 ? 'hoy ' : dias === 1 ? 'mañana ' : 'pasado mañana ') + (c.hour === 1 ? 'a la 1' : 'a las ' + c.hour) + ' h';
  }
  const primera = (niveles, n) => niveles.findIndex(x => x === n);

  // ---------- Ropa ----------
  function ropaEn(hs, k, now) {
    if (hs[k].raining) return { lvl: 0, why: 'llueve' };
    let done = 0, n = 0, prob = 0, gust = 0, j = k;
    for (; j < hs.length && n < 12; j++) {
      const c = hs[j];
      const parte = j === 0 ? Math.min(1, (c.from + H - now) / H) : 1; // de la hora actual queda un pedazo
      if (c.prob >= POSIBLE) return { lvl: 0, why: 'lluvia', at: c };
      prob = Math.max(prob, c.prob); gust = Math.max(gust, c.gust);
      const s = secado(c) * parte;
      if (done + s >= 1) { n += parte * (1 - done) / s; done = 1; break; }
      done += s; n += parte;
    }
    if (done < 1 || n > 8) return { lvl: 0, why: hs[k].light ? 'lento' : 'noche' };
    // Una hora más de margen para descolgarla.
    const sig = hs[j + 1];
    if (sig && sig.prob >= POSIBLE) return { lvl: 1, why: 'justo', n, at: sig };
    if (gust >= 45) return { lvl: 1, why: 'viento', n, gust };
    if (prob >= DUDOSA) return { lvl: 1, why: 'dudosa', n, prob };
    if (n > 6 || !hs[k].light) return { lvl: 1, why: 'despacio', n };
    return { lvl: 2, n };
  }
  function ropa(hs, now) {
    const r = hs.slice(0, AHEAD).map((c, k) => ropaEn(hs, k, now));
    const niveles = r.map(x => x.lvl), a = r[0], hoy = hs[0].day;
    const noAhora = { llueve: 'Está lloviendo', lluvia: a.at ? 'Puede llover ' + cuando(a.at, hs) : '', lento: 'Ahora no llegaría a secarse',
      noche: 'De noche casi no se seca' }[a.why];
    const reparo = (x) => 'Tarda unas ' + horasTxt(x.n) + ({ justo: ' y después puede llover', viento: '; ajustá los broches: ráfagas de ' + Math.round(x.gust) + ' km/h',
      dudosa: ' y hay algo de chance de lluvia (' + x.prob + '%)', despacio: ': se seca despacio' }[x.why] || '');
    if (a.lvl === 2) {
      let hasta = niveles.findIndex(x => x !== 2);
      if (hasta < 0) hasta = AHEAD - 1;
      return { niveles, tono: 'si', titulo: 'Sí, ahora', motivo: 'Se seca en unas ' + horasTxt(a.n) + '. Colgala antes ' + textoHora(hs[hasta], hoy).replace(/a la/, 'de la') + '.' };
    }
    if (a.lvl === 1) return { niveles, tono: 'mas', titulo: 'Se puede', motivo: reparo(a) + '.' };
    const k = niveles.findIndex((x, i) => x === 2 && hs[i].hour >= 7); // nadie cuelga ropa al amanecer
    if (k > 0) return { niveles, tono: 'mas', titulo: cap(desdeHora(hs[k], hoy)), motivo: noAhora + '. Más adelante se seca en unas ' + horasTxt(r[k].n) + '.' };
    const k1 = primera(niveles, 1);
    if (k1 > 0) return { niveles, tono: 'mas', titulo: 'Quizás ' + textoHora(hs[k1], hoy), motivo: noAhora + '. ' + reparo(r[k1]) + '.' };
    return { niveles, tono: 'no', titulo: 'Mejor no', motivo: noAhora + ', y no hay un buen rato en las próximas 24 h.' };
  }

  // ---------- Riego ----------
  // llovio: { h24, h48, h72 } mm caídos (estación), o null.
  function riego(hs, now, llovio) {
    const dia = hs.slice(0, AHEAD), hoy = hs[0].day;
    const nada = dia.map(() => null);
    if (hs[0].raining) return { niveles: nada, tono: 'info', titulo: 'No hace falta', motivo: 'Está lloviendo.' };
    if (llovio && (llovio.h24 >= 3 || llovio.h48 >= 6 || llovio.h72 >= 12)) {
      const [mm, t] = llovio.h24 >= 3 ? [llovio.h24, '24 h'] : llovio.h48 >= 6 ? [llovio.h48, '2 días'] : [llovio.h72, '3 días'];
      return { niveles: nada, tono: 'info', titulo: 'No hace falta', motivo: 'Cayeron ' + mmTxt(mm) + ' en ' + (t === '24 h' ? 'las últimas ' : 'los últimos ') + t + '.' };
    }
    const mm = dia.reduce((s, c) => s + c.rain, 0);
    const pico = dia.reduce((m, c) => c.prob > m.prob ? c : m);
    if (pico.prob >= 60 && mm >= 3) {
      return { niveles: nada, tono: 'info', titulo: 'Esperá la lluvia', motivo: 'Se esperan unos ' + Math.round(mm) + ' mm, lo más probable ' + cuando(pico, hs) + ' (' + pico.prob + '%).' };
    }
    const why = [];
    const niveles = dia.map((c, k) => {
      const [l, w] = c.temp <= 3 ? [0, 'Hace mucho frío: puede helarse'] : c.sun >= 450 ? [0, 'Con este sol se evapora buena parte']
        : c.wind >= 30 ? [0, 'Hay demasiado viento'] : c.sun >= 200 ? [1, 'Todavía hay bastante sol: algo se evapora']
          : c.wind >= 20 ? [1, 'El viento desparrama el agua'] : (c.hour >= 23 || c.hour < 5) ? [1, 'De madrugada las hojas quedan mojadas muchas horas'] : [2, ''];
      why[k] = w; return l;
    });
    const seco = llovio && llovio.h72 < 1 ? 'Hace 3 días que casi no llueve. ' : '';
    if (niveles[0] === 2) return { niveles, tono: 'si', titulo: 'Sí, ahora', motivo: seco + 'Con poco sol y poco viento el agua se aprovecha.' };
    const k = primera(niveles, 2);
    if (k > 0) return { niveles, tono: 'mas', titulo: cap(desdeHora(hs[k], hoy)), motivo: seco + why[0] + '.' };
    if (niveles[0] === 1) return { niveles, tono: 'mas', titulo: 'Se puede', motivo: seco + why[0] + '.' };
    return { niveles, tono: 'no', titulo: 'Mejor no', motivo: why[0] + '.' };
  }

  // ---------- Auto ----------
  const LIMPIO_H = 36; // tiene que quedar limpio al menos este tiempo
  function auto(hs) {
    const hoy = hs[0].day, lluvias = [], why = [];
    const niveles = hs.slice(0, AHEAD).map((c, k) => {
      const luego = hs.slice(k, k + LIMPIO_H);
      const moja = luego.find(x => x.prob >= 50 || x.raining), quiza = luego.find(x => x.prob >= POSIBLE);
      lluvias[k] = moja || quiza;
      const [l, w] = moja ? [0, 'lluvia'] : (c.hour >= 22 || c.hour < 7) ? [0, 'De noche no se ve bien lo que queda']
        : quiza ? [1, 'lluvia'] : c.gust >= 45 ? [1, 'Con ráfagas de ' + Math.round(c.gust) + ' km/h se llena de tierra']
          : (c.sun >= 600 && c.temp >= 25) ? [1, 'Al rayo del sol el agua se seca rápido y deja manchas: buscá sombra'] : [2, ''];
      why[k] = w; return l;
    });
    const moja = lluvias[0];
    const avisoLluvia = moja ? (moja.raining ? 'Está lloviendo.' : 'Puede llover ' + cuando(moja, hs) + ' (' + moja.prob + '%).') : '';
    const txt = (k) => why[k] === 'lluvia' ? avisoLluvia : why[k] + '.';
    if (niveles[0] === 2) return { niveles, tono: 'si', titulo: 'Sí, ahora', motivo: 'No se espera lluvia en el próximo día y medio.' };
    const k = primera(niveles, 2);
    if (k > 0) return { niveles, tono: 'mas', titulo: cap(desdeHora(hs[k], hoy)), motivo: txt(0) };
    if (niveles[0] === 1) return { niveles, tono: 'mas', titulo: 'Se puede', motivo: txt(0) };
    const k1 = primera(niveles, 1);
    if (k1 > 0) return { niveles, tono: 'mas', titulo: 'Quizás ' + textoHora(hs[k1], hoy), motivo: txt(why[0] === 'lluvia' ? 0 : k1) };
    return { niveles, tono: 'no', titulo: 'Mejor esperá', motivo: avisoLluvia || txt(0) };
  }

  // ---------- Asado ----------
  // Mediodía: fuego desde las 11, hasta las 15. Noche: fuego desde las 19, hasta las 24.
  const COMIDAS = [[11, 15], [19, 24]];
  function asado(hs, now) {
    const hoy = hs[0].day, comidas = [];
    const niveles = hs.slice(0, AHEAD).map(() => null);
    [...new Set(hs.map(c => c.day))].slice(0, 2).forEach((day, d) => COMIDAS.forEach(([a, b], noche) => {
      const cs = hs.filter(c => c.day === day && c.hour >= a && c.hour < b);
      if (!cs.length || cs[cs.length - 1].from + H - now < 1.5 * H || comidas.length === 2) return; // ya no da el tiempo
      const mx = (k) => cs.reduce((m, c) => c[k] > m[k] ? c : m);
      const p = mx('prob'), g = mx('gust'), t = mx('temp'), frio = Math.min(...cs.map(c => c.temp)), hum = Math.min(...cs.map(c => c.hum));
      const [lvl, why] = p.raining ? [0, 'Está lloviendo'] : p.prob >= 50 ? [0, 'Puede llover ' + textoHora(p, day) + ' (' + p.prob + '%)']
        : g.gust >= 55 ? [0, 'Ráfagas de ' + Math.round(g.gust) + ' km/h, peligroso con fuego']
          : p.prob >= DUDOSA ? [1, 'Hay ' + p.prob + '% de chance de lluvia, tené un techo cerca']
            : g.gust >= 38 ? [1, 'Ráfagas de ' + Math.round(g.gust) + ' km/h' + (hum < 35 ? ' y aire seco, cuidado con las chispas' : ', cuidá el fuego')]
              : t.temp >= 35 ? [1, 'Mucho calor al lado del fuego, hasta ' + Math.round(t.temp) + '°'] : frio <= 6 ? [1, 'Va a hacer frío, baja a ' + Math.round(frio) + '°']
                : [2, 'Sin lluvia ni viento fuerte, entre ' + Math.round(frio) + '° y ' + Math.round(t.temp) + '°'];
      comidas.push({ lvl, why, nombre: day === hoy ? (noche ? 'esta noche' : 'este mediodía') : 'mañana ' + (noche ? 'a la noche' : 'al mediodía') });
      cs.forEach(c => { const i = hs.indexOf(c); if (i < AHEAD) niveles[i] = lvl; });
    }));
    const [x, y] = comidas;
    if (!x) return { niveles, tono: 'info', titulo: '—', motivo: 'Faltan datos del pronóstico.' };
    if (x.lvl === 2) return { niveles, tono: 'si', titulo: 'Sí, ' + x.nombre, motivo: x.why + '.' };
    if (y && y.lvl === 2) return { niveles, tono: 'mas', titulo: 'Mejor ' + y.nombre, motivo: cap(x.nombre) + ': ' + x.why.charAt(0).toLowerCase() + x.why.slice(1) + '.' };
    if (x.lvl === 1) return { niveles, tono: 'mas', titulo: 'Se puede ' + x.nombre, motivo: x.why + '.' };
    if (y && y.lvl === 1) return { niveles, tono: 'mas', titulo: 'Quizás ' + y.nombre, motivo: y.why + '.' };
    return { niveles, tono: 'no', titulo: 'Mejor adentro', motivo: cap(x.nombre) + ': ' + x.why.charAt(0).toLowerCase() + x.why.slice(1) + '.' };
  }

  // ---------- Actividades que se deciden hora por hora ----------
  // regla(c, k) devuelve [nivel, motivo]; bien(c) describe una hora buena.
  function porHora(hs, regla, bien) {
    const hoy = hs[0].day, dia = hs.slice(0, AHEAD), r = dia.map(regla);
    const niveles = r.map(x => x[0]), why = r[0][1], a = niveles[0];
    if (a === 2) {
      const fin = niveles.findIndex(x => x !== 2);
      return { niveles, tono: 'si', titulo: 'Sí, ahora', motivo: cap(bien(dia[0])) + (fin > 0 ? '. Hasta ' + textoHora(dia[fin], hoy).replace(/^a /, '') : '') + '.' };
    }
    const k = primera(niveles, 2);
    if (a === 1) return { niveles, tono: 'mas', titulo: 'Se puede', motivo: why + (k > 0 ? '. Mejor ' + desdeHora(dia[k], hoy) : '') + '.' };
    if (k > 0) return { niveles, tono: 'mas', titulo: cap(desdeHora(dia[k], hoy)), motivo: why + '. Después, ' + bien(dia[k]) + '.' };
    const k1 = primera(niveles, 1);
    if (k1 > 0) return { niveles, tono: 'mas', titulo: 'Quizás ' + textoHora(dia[k1], hoy), motivo: r[k1][1] + '.' };
    return { niveles, tono: 'no', titulo: 'Mejor no', motivo: why + ', y no mejora en las próximas 24 h.' };
  }
  const g0 = (v) => Math.round(v) + '°';
  const lluviaEn = (c) => c.raining ? 'Está lloviendo' : 'Puede llover (' + c.prob + '%)';
  const deMadrugada = (c) => c.hour < 6 || c.hour >= 23;

  // Lo común a moverse al aire libre: lluvia, calor o frío que se siente, y sol fuerte (la OMS pide
  // protegerse desde UV 3 y extremar cuidados desde 8).
  function aireLibre(c, calor, calorFuerte) {
    if (c.prob >= POSIBLE) return [0, lluviaEn(c)];
    if (c.feels >= calorFuerte) return [0, 'Mucho calor: se sienten ' + g0(c.feels)];
    if (c.feels <= -2) return [0, 'Mucho frío: se sienten ' + g0(c.feels)];
    if (c.uv >= 11) return [0, 'El sol está extremo (UV ' + Math.round(c.uv) + ')'];
    if (c.uv >= 8) return [1, 'Sol muy fuerte (UV ' + Math.round(c.uv) + '): gorra, protector y agua'];
    if (c.feels >= calor) return [1, 'Hace calor, se sienten ' + g0(c.feels) + ': llevá agua'];
    if (c.feels <= 4) return [1, 'Hace frío, se sienten ' + g0(c.feels) + ': abrigate'];
    if (c.prob >= DUDOSA) return [1, 'Hay algo de chance de lluvia (' + c.prob + '%)'];
    return null;
  }
  const lindo = (c) => 'se sienten ' + g0(c.feels) + ', sin lluvia ni viento fuerte';

  const caminar = (hs) => porHora(hs, (c) => {
    if (deMadrugada(c)) return [null, 'Es muy tarde para salir'];
    if (c.gust >= 55) return [0, 'Ráfagas de ' + Math.round(c.gust) + ' km/h'];
    return aireLibre(c, 28, 33) || (c.gust >= 40 ? [1, 'Ráfagas de ' + Math.round(c.gust) + ' km/h'] : [2, '']);
  }, lindo);

  // En bici el viento pesa más, y de noche hacen falta luces.
  const bici = (hs) => porHora(hs, (c) => {
    if (deMadrugada(c)) return [null, 'Es muy tarde para salir'];
    if (c.wind >= 32 || c.gust >= 50) return [0, 'Demasiado viento: ráfagas de ' + Math.round(c.gust) + ' km/h'];
    const a = aireLibre(c, 30, 34);
    if (a) return a;
    if (c.wind >= 20 || c.gust >= 35) return [1, 'Viento de ' + Math.round(c.wind) + ' km/h, con ráfagas de ' + Math.round(c.gust)];
    return c.light ? [2, ''] : [1, 'Está oscuro: llevá luces y algo reflectante'];
  }, lindo);

  // Asfalto al sol, a ojo: con 25° de aire y sol pleno ronda los 50°. Guarda calor un rato.
  const asfalto = (hs, k) => Math.max(hs[k].temp + hs[k].sun * 0.03, k ? hs[k - 1].temp + hs[k - 1].sun * 0.022 : 0);
  const perro = (hs) => porHora(hs, (c, k) => {
    if (deMadrugada(c)) return [null, 'Es muy tarde para salir'];
    if (c.prob >= POSIBLE) return [0, lluviaEn(c)];
    const piso = asfalto(hs, k);
    if (piso >= 50) return [0, 'El asfalto puede quemarle las patas (' + g0(piso) + ')'];
    if (c.feels >= 32) return [0, 'Mucho calor para el perro: se sienten ' + g0(c.feels)];
    if (piso >= 43) return [1, 'El asfalto está caliente: andá por la sombra o el pasto'];
    if (c.gust >= 55) return [0, 'Ráfagas de ' + Math.round(c.gust) + ' km/h'];
    if (c.feels >= 27) return [1, 'Hace calor, se sienten ' + g0(c.feels) + ': llevale agua'];
    if (c.feels <= 2) return [1, 'Hace frío, se sienten ' + g0(c.feels) + ': vuelta corta'];
    if (c.prob >= DUDOSA) return [1, 'Hay algo de chance de lluvia (' + c.prob + '%)'];
    return [2, ''];
  }, (c) => 'se sienten ' + g0(c.feels) + ' y el piso no quema');

  const uvTxt = (c) => 'UV ' + Math.round(c.uv);
  const sol = (hs) => porHora(hs, (c) => {
    if (!c.light || c.uv < 1) return [null, c.light ? 'Hay muy poco sol' : 'No hay sol'];
    if (c.prob >= POSIBLE) return [0, lluviaEn(c)];
    if (c.uv >= 8) return [0, 'Sol demasiado fuerte (' + uvTxt(c) + ')'];
    if (c.feels >= 35) return [0, 'Mucho calor: se sienten ' + g0(c.feels)];
    if (c.uv >= 6) return [1, 'Sol fuerte (' + uvTxt(c) + '): poco rato y con protector'];
    if (c.nubes >= 80) return [1, 'Está muy nublado'];
    if (c.feels <= 14) return [1, 'Está fresco para tomar sol, se sienten ' + g0(c.feels)];
    return [2, ''];
  }, (c) => uvTxt(c) + (c.uv >= 3 ? ', moderado: usá protector' : ', bajo: el sol está suave'));

  const ventilar = (hs) => porHora(hs, (c) => {
    if (c.raining || c.prob >= 50) return [0, lluviaEn(c)];
    if (c.gust >= 45) return [0, 'Ráfagas de ' + Math.round(c.gust) + ' km/h: entra tierra'];
    if (c.temp >= 29) return [0, 'Afuera hace ' + g0(c.temp) + ': entraría calor'];
    if (c.temp >= 26) return [1, 'Afuera hace ' + g0(c.temp) + ', refresca poco'];
    if (c.temp < 14) return [1, 'Afuera hace ' + g0(c.temp) + ': con 10 minutos alcanza'];
    if (c.hum >= 90) return [1, 'El aire de afuera está muy húmedo'];
    return [2, ''];
  }, (c) => 'afuera hace ' + g0(c.temp) + ', ideal para abrir todo');

  // El pasto mojado se corta mal: se esperan unas horas después de la lluvia y del rocío.
  const pasto = (hs, llovio) => porHora(hs, (c, k) => {
    if (c.prob >= POSIBLE) return [0, lluviaEn(c)];
    if (!c.light || c.hour < 8 || c.hour >= 21) return [null, c.light ? 'Es temprano para hacer ruido' : 'Está oscuro'];
    if ((k < 4 && llovio && llovio.h6 >= 1) || hs.slice(Math.max(0, k - 5), k).some(x => x.raining || (x.prob >= 50 && x.rain >= 0.5))) return [0, 'El pasto está mojado por la lluvia'];
    if (c.hum >= 88) return [0, 'El pasto está mojado por la humedad'];
    if (c.feels >= 33) return [0, 'Mucho calor: se sienten ' + g0(c.feels)];
    if (c.uv >= 8) return [1, 'Sol muy fuerte (' + uvTxt(c) + '): gorra, protector y agua'];
    if (c.feels >= 29) return [1, 'Hace calor, se sienten ' + g0(c.feels)];
    if (c.prob >= DUDOSA) return [1, 'Hay algo de chance de lluvia (' + c.prob + '%)'];
    return [2, ''];
  }, (c) => 'pasto seco y se sienten ' + g0(c.feels));

  // Lluvia caída según el contador diario de la estación (vuelve a cero a medianoche).
  // filas: [{ observed_at, rain_daily_mm }] ascendentes. dayOf: ms → fecha local.
  function lluviaCaida(filas, now, dayOf) {
    const v = (filas || []).filter(r => isNum(r.rain_daily_mm)).map(r => ({ t: Date.parse(r.observed_at), d: Number(r.rain_daily_mm) }));
    if (v.length < 2) return null;
    const out = { h6: 0, h24: 0, h48: 0, h72: 0 };
    for (let i = 1; i < v.length; i++) {
      const a = v[i - 1], c = v[i];
      const mm = c.d >= a.d ? c.d - a.d : dayOf(a.t) !== dayOf(c.t) ? c.d : 0;
      [6, 24, 48, 72].forEach(h => { if (c.t > now - h * H) out['h' + h] += mm; });
    }
    Object.keys(out).forEach(k => { out[k] = Math.round(out[k] * 10) / 10; });
    return out;
  }

  // Todo junto. Devuelve null si el pronóstico no alcanza (viejo o incompleto).
  function calcular({ om, now, est, llovio }) {
    const hs = horas(om, now, est);
    if (hs.length < AHEAD + LIMPIO_H || hs[0].from > now) return null;
    return { horas: hs.slice(0, AHEAD), ropa: ropa(hs, now), riego: riego(hs, now, llovio), auto: auto(hs),
      pasto: pasto(hs, llovio), ventilar: ventilar(hs), caminar: caminar(hs), bici: bici(hs), perro: perro(hs), sol: sol(hs), asado: asado(hs, now) };
  }

  window.ConvieneReglas = { calcular, lluviaCaida };
})();
