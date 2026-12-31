// Genera el calendario de eventos del año (solsticios, eclipses, lluvias de estrellas, fechas del
// clima...) para Córdoba, un archivo por año: eventos/2026.json, eventos/2027.json...
// Los leen eventos.js (cartel al abrir) y la Edge Function weather-alerts (aviso al celular).
//
// Uso, desde la raíz del repo (astronomy-engine no se guarda en el repo):
//   npm i --prefix /tmp/ev astronomy-engine
//   ASTRONOMY=/tmp/ev/node_modules/astronomy-engine node herramientas/generar-eventos.mjs
//
// Los textos fijos de cada tipo (explicación y foto) están en eventos/tipos.json.
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
const A = createRequire(import.meta.url)(process.env.ASTRONOMY || 'astronomy-engine');

const DESDE = 2026, HASTA = 2035;
const TZ = 'America/Argentina/Cordoba', OFF = '-03:00';
const OBS = new A.Observer(-31.438, -64.312, 450);
const HORA = 3600e3, DIA = 24 * HORA;

// ---------- Fechas ----------
const ms = (t) => (t.date || t).valueOf();
const dia = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ms(t)));
// Al minuto más cercano (20:25:58 es 20:26).
const hm = (t) => new Date(Math.round(ms(t) / 60e3) * 60e3).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const a = (d, hora) => new Date(d + 'T' + hora + ':00' + OFF);
const masDias = (d, n) => dia(new Date(a(d, '12:00').valueOf() + n * DIA));
const iso = (t) => new Date(ms(t)).toISOString().slice(0, 16) + 'Z';
const num = (v, d = 0) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });

const eventos = [];
// avisos: [hora del aviso, título, texto]; hasta: cuándo deja de mostrarse el cartel.
function sumar(tipo, grupo, fecha, titulo, avisos, desde, hasta, datos) {
  eventos.push({
    id: fecha + '-' + tipo, tipo, grupo, fecha, titulo, desde: iso(desde), hasta: iso(hasta), datos,
    avisos: avisos.map(([t, ti, tx]) => ({ t: iso(t), titulo: ti, texto: tx })),
  });
}
// Evento de día completo: aviso a las 9, cartel todo el día.
const deDia = (tipo, grupo, d, titulo, texto, datos) =>
  sumar(tipo, grupo, d, titulo, [[a(d, '09:00'), titulo, texto]], a(d, '00:00'), a(masDias(d, 1), '00:00'), datos);
// Evento de noche (la del día d a la madrugada siguiente): aviso a las 19.
const deNoche = (tipo, d, titulo, texto, datos) =>
  sumar(tipo, 'cielo', d, titulo, [[a(d, '19:00'), titulo, texto]], a(d, '08:00'), a(masDias(d, 1), '06:00'), datos);

function sol(d) {
  const t = a(d, '00:00');
  const sale = A.SearchRiseSet('Sun', OBS, 1, t, 1), pone = A.SearchRiseSet('Sun', OBS, -1, t, 1);
  const min = Math.round((ms(pone) - ms(sale)) / 60e3);
  return { sale: hm(sale), pone: hm(pone), dura: Math.floor(min / 60) + ' h ' + String(min % 60).padStart(2, '0') + ' min' };
}
function altura(cuerpo, t) {
  const e = A.Equator(cuerpo, t, OBS, true, true);
  return A.Horizon(t, OBS, e.ra, e.dec, 'normal').altitude;
}

for (let y = DESDE; y <= HASTA; y++) {
  // ---------- Estaciones ----------
  const s = A.Seasons(y);
  const estacion = (tipo, t, titulo, nombre, texto) => {
    const d = dia(t), l = sol(d);
    deDia(tipo, 'cielo', d, titulo, texto(l, hm(t)),
      [[nombre, hm(t) + ' h'], ['Horas de sol', l.dura], ['Sale y se pone', l.sale + ' y ' + l.pone]]);
  };
  estacion('equinoccio-otono', s.mar_equinox, 'Hoy es el equinoccio: llega el otoño', 'Equinoccio',
    (l, h) => 'Es a las ' + h + '. El día y la noche duran casi lo mismo: hoy hay ' + l.dura + ' de sol.');
  estacion('solsticio-invierno', s.jun_solstice, 'Hoy es el día más corto del año', 'Solsticio',
    (l, h) => 'Solsticio de invierno a las ' + h + '. Solo ' + l.dura + ' de sol; desde mañana los días se alargan.');
  estacion('equinoccio-primavera', s.sep_equinox, 'Hoy es el equinoccio: llega la primavera', 'Equinoccio',
    (l, h) => 'Es a las ' + h + '. El día y la noche duran casi lo mismo: hoy hay ' + l.dura + ' de sol.');
  estacion('solsticio-verano', s.dec_solstice, 'Hoy es el día más largo del año', 'Solsticio',
    (l, h) => 'Solsticio de verano a las ' + h + '. Hay ' + l.dura + ' de sol; desde mañana los días se acortan.');

  // ---------- Amaneceres y atardeceres extremos ----------
  // No caen en los solsticios, y entre un día y el otro hay segundos de diferencia.
  const extremo = (sentido, desde, hasta, signo) => {
    let mejor = null;
    for (let d = y + desde; d <= y + hasta; d = masDias(d, 1)) {
      const hora = signo * (ms(A.SearchRiseSet('Sun', OBS, sentido, a(d, '00:00'), 1)) - a(d, '00:00'));
      if (!mejor || hora > mejor.hora) mejor = { d, hora };
    }
    return mejor.d;
  };
  for (const [tipo, d, titulo, texto] of [
    ['atardecer-tarde', extremo(-1, '-01-01', '-01-20', 1), 'Hoy es el atardecer más tarde del año',
      (l) => 'El sol se pone a las ' + l.pone + '. Desde mañana empieza a esconderse cada vez más temprano.'],
    ['atardecer-temprano', extremo(-1, '-06-01', '-06-20', -1), 'Hoy es el atardecer más temprano del año',
      (l) => 'El sol se pone a las ' + l.pone + '. Desde mañana empieza a esconderse cada vez más tarde.'],
  ]) {
    const l = sol(d);
    // Aviso a la tarde, antes de que se ponga; en junio se pone a las 18:21.
    sumar(tipo, 'cielo', d, titulo, [[a(d, tipo === 'atardecer-tarde' ? '19:00' : '17:00'), titulo, texto(l)]],
      a(d, '00:00'), a(masDias(d, 1), '00:00'), [['Se pone', l.pone + ' h'], ['Horas de sol', l.dura]]);
  }
  for (const [tipo, d, cual, despues] of [
    ['amanecer-tarde', extremo(1, '-06-20', '-07-12', 1), 'más tarde', 'más temprano'],
    ['amanecer-temprano', extremo(1, '-11-22', '-12-15', -1), 'más temprano', 'más tarde'],
  ]) {
    // Se avisa la tarde anterior, para poder verlo.
    const l = sol(d), dm = Number(d.slice(8)) + ' de ' + (d.slice(5, 7) === '12' ? 'diciembre' : d.slice(5, 7) === '07' ? 'julio' : 'junio');
    sumar(tipo, 'cielo', d, 'El amanecer ' + cual + ' del año',
      [[a(masDias(d, -1), '19:00'), 'Mañana: el amanecer ' + cual + ' del año',
        'El ' + dm + ' el sol sale a las ' + l.sale + '. Después empieza a asomar cada vez ' + despues + '.']],
      a(masDias(d, -1), '12:00'), a(masDias(d, 1), '00:00'), [['Sale', l.sale + ' h'], ['Horas de sol', l.dura]]);
  }

  // ---------- Perihelio y afelio ----------
  let ap = A.SearchPlanetApsis('Earth', a(y + '-01-01', '00:00'));
  for (let i = 0; i < 2; i++, ap = A.NextPlanetApsis('Earth', ap)) {
    const cerca = ap.kind === 0, km = num(ap.dist_km / 1e6, 1) + ' millones de km';
    deDia(cerca ? 'perihelio' : 'afelio', 'cielo', dia(ap.time),
      cerca ? 'Hoy la Tierra está más cerca del Sol' : 'Hoy la Tierra está más lejos del Sol',
      (cerca ? 'Es el perihelio: ' : 'Es el afelio: ') + km + ', a las ' + hm(ap.time) + '.',
      [['Distancia', km], ['Momento exacto', hm(ap.time) + ' h']]);
  }

  // ---------- Lluvias de estrellas ----------
  // Máximo según la longitud solar del calendario de la IMO; [hora local de mejor vista].
  for (const [tipo, nombre, lon, mes, mejor] of [
    ['eta-acuaridas', 'Eta Acuáridas', 45.5, '05-01', 5],
    ['delta-acuaridas', 'Delta Acuáridas', 128, '07-25', 2],
    ['orionidas', 'Oriónidas', 208, '10-15', 4],
    ['leonidas', 'Leónidas', 235.27, '11-12', 4],
    ['geminidas', 'Gemínidas', 262.2, '12-08', 2],
  ]) {
    // La IMO usa longitudes J2000: se pasan a la fecha sumando la precesión (0,01397° por año).
    const pico = A.SearchSunLongitude(lon + 0.01397 * (y - 2000), a(y + '-' + mes, '00:00'), 15);
    // La madrugada más cercana al máximo.
    // Las Gemínidas caen rápido después del máximo: conviene la madrugada anterior.
    const ref = ms(pico) - (tipo === 'geminidas' ? 6 * HORA : 0);
    let mad = a(dia(new Date(ref)), '0' + mejor + ':00').valueOf();
    if (ref - mad > DIA / 2) mad += DIA;
    if (mad - ref > DIA / 2) mad -= DIA;
    const t = new Date(mad), noche = masDias(dia(t), -1);
    const luz = Math.round(A.Illumination('Moon', t).phase_fraction * 100), arriba = altura('Moon', t) > 0;
    const luna = !arriba ? 'La luna no molesta.' : luz >= 60 ? 'La luna (' + luz + ' %) va a tapar las más débiles.'
      : luz >= 25 ? 'Hay algo de luna (' + luz + ' %).' : 'Casi no hay luna.';
    deNoche(tipo, noche, 'Esta noche: lluvia de estrellas ' + nombre,
      'Se ven mejor cerca de las ' + mejor + ' de la madrugada, lejos de las luces. ' + luna,
      [['Mejor hora', 'cerca de las ' + mejor + ' h'], ['Luna', luz + ' % iluminada' + (arriba ? '' : ', bajo el horizonte')]]);
  }

  // ---------- La luna llena más grande del año ----------
  let mejor = null;
  for (let m = A.SearchMoonPhase(180, a(y + '-01-01', '00:00'), 40); dia(m).startsWith(String(y)); m = A.SearchMoonPhase(180, m.AddDays(5), 40)) {
    const km = A.GeoVector('Moon', m, true).Length() * A.KM_PER_AU;
    if (!mejor || km < mejor.km) mejor = { m, km };
  }
  { // La noche más cercana al momento exacto (de madrugada o a la mañana, es la noche anterior).
    const h = Number(hm(mejor.m).slice(0, 2)), d = h < 12 ? masDias(dia(mejor.m), -1) : dia(mejor.m);
    const sale = A.SearchRiseSet('Moon', OBS, 1, a(d, '12:00'), 1), km = num(Math.round(mejor.km / 1000) * 1000) + ' km';
    deNoche('superluna', d, 'Esta noche: la luna llena más grande del año',
      'Sale a las ' + hm(sale) + ', a unos ' + km + ' de la Tierra. Mirala cerca del horizonte.',
      [['Sale', hm(sale) + ' h'], ['Distancia', km]]);
  }

  // ---------- Planetas en oposición ----------
  for (const [c, tipo, nombre] of [['Mars', 'marte', 'Marte'], ['Jupiter', 'jupiter', 'Júpiter'], ['Saturn', 'saturno', 'Saturno']]) {
    const t = A.SearchRelativeLongitude(c, 0, a(y + '-01-01', '00:00'));
    if (!dia(t).startsWith(String(y))) continue;
    const h = Number(hm(t).slice(0, 2)), d = h < 12 ? masDias(dia(t), -1) : dia(t);
    const alto = A.SearchHourAngle(c, OBS, 0, a(d, '19:00')).time;
    const km = num(Math.round(A.GeoVector(c, t, true).Length() * A.KM_PER_AU / 1e6)) + ' millones de km';
    deNoche(tipo, d, 'Esta noche: ' + nombre + ' en su mejor momento',
      'Está en oposición: brilla toda la noche y se ve más alto cerca de las ' + hm(alto) + '.',
      [['Más alto', hm(alto) + ' h'], ['Distancia', km]]);
  }

  // ---------- Fechas del clima ----------
  deDia('dia-meteorologico', 'clima', y + '-03-23', 'Hoy es el Día Meteorológico Mundial',
    'Recuerda la creación de la Organización Meteorológica Mundial, en 1950.', []);
  deDia('incendios', 'clima', y + '-06-01', 'Empieza la época de incendios en Córdoba',
    'Se juntan pasto seco, heladas y viento hasta que vuelven las lluvias. Evitá prender fuego.',
    [['Lluvia normal', '21 mm entre junio y agosto']]);
  deDia('veranito', 'clima', y + '-06-24', 'Día de San Juan: ¿habrá veranito?',
    'Así se les dice a los días templados que a veces cortan el invierno, entre fines de junio y julio.', []);
  deDia('santa-rosa', 'clima', y + '-08-30', 'Hoy es Santa Rosa: ¿llega la tormenta?',
    'En 57 de cada 100 años hubo tormenta entre el 25 de agosto y el 4 de septiembre, según el SMN.',
    [['Con tormenta', '67 de 118 años (1906 a 2023)']]);
  // Nochebuena y fin de año: aviso y cartel desde las 19 hasta la medianoche.
  for (const [d, titulo] of [[y + '-12-24', 'Nochebuena sin pirotecnia'], [y + '-12-31', 'Fin de año sin pirotecnia']]) {
    sumar('pirotecnia', 'clima', d, titulo,
      [[a(d, '19:00'), titulo, 'Cuidemos el aire, el monte, los animales y a quienes sufren el ruido. Esta noche, que brillen las estrellas.']],
      a(d, '19:00'), a(masDias(d, 1), '00:00'), [
        ['El aire', 'El humo deja partículas finas que respiramos durante horas y tapa las estrellas'],
        ['El fuego', 'Una chispa en el pasto seco puede terminar en un incendio'],
        ['Los animales', 'El estruendo los aterra: se escapan, se pierden y se lastiman'],
        ['Las personas', 'Sufren el ruido bebés, personas mayores y muchas personas con autismo'],
      ]);
  }
  deDia('tormentas', 'clima', y + '-10-01', 'Empieza la época de tormentas en Córdoba',
    'De octubre a marzo cae más del 80 % de la lluvia del año. En primavera son más probables las de granizo.',
    [['Lluvia normal', '679 de 816 mm, de octubre a marzo'], ['Mes más lluvioso', 'diciembre, 144 mm']]);

  // ---------- Año nuevo ----------
  // El cartel espera a la primera vez que se entra en el año, durante enero.
  // La lluvia del año que terminó la calcula eventos.js al abrirlo.
  const nuevo = y + '-01-01', feliz = '¡Feliz año ' + y + '!';
  sumar('anio-nuevo', 'clima', nuevo, feliz,
    [[a(nuevo, '10:00'), feliz, 'Gracias por acompañarnos. Mirá cuánto llovió en ' + (y - 1) + '.']],
    a(nuevo, '00:00'), a(y + '-02-01', '00:00'), []);
}

// ---------- Eclipses que se ven desde Córdoba ----------
const enRango = (t) => +dia(t).slice(0, 4) <= HASTA;
for (let e = A.SearchLocalSolarEclipse(a(DESDE + '-01-01', '00:00'), OBS); enRango(e.peak.time); e = A.NextLocalSolarEclipse(e.peak.time, OBS)) {
  if (e.peak.altitude < 0 || e.obscuration < 0.01) continue;
  const d = dia(e.peak.time), ini = e.partial_begin.time, fin = e.partial_end.time, pc = Math.round(e.obscuration * 100) + ' %';
  const t1 = 'Mañana hay eclipse de sol', t2 = 'En un rato empieza el eclipse de sol';
  sumar('eclipse-sol', 'cielo', d, 'Eclipse de sol', [
    [a(masDias(d, -1), '19:00'), t1, 'Desde Córdoba, de ' + hm(ini) + ' a ' + hm(fin) + '. A las ' + hm(e.peak.time) + ' la luna tapa el ' + pc + ' del sol. No lo mires sin filtro.'],
    [new Date(ms(ini) - HORA), t2, 'Empieza a las ' + hm(ini) + ' y el máximo es a las ' + hm(e.peak.time) + '. No lo mires sin anteojos para eclipses.'],
  ], a(masDias(d, -1), '08:00'), fin,
  [['Fecha', d.split('-').reverse().map(Number).join('/')], ['Empieza y termina', hm(ini) + ' y ' + hm(fin)], ['Máximo', hm(e.peak.time) + ' h, ' + pc + ' tapado']]);
}
for (let e = A.SearchLunarEclipse(a(DESDE + '-01-01', '00:00')); enRango(e.peak); e = A.NextLunarEclipse(e.peak)) {
  if (e.kind === 'penumbral' || e.obscuration < 0.02) continue;
  // Parte de la fase parcial o total con la luna sobre el horizonte.
  let ini = null, fin = null;
  for (let m = -Math.round(e.sd_partial); m <= e.sd_partial; m++) {
    const t = e.peak.AddDays(m / 1440);
    if (altura('Moon', t) > 0) { ini = ini || t; fin = t; }
  }
  if (!ini || ms(fin) - ms(ini) < 20 * 60e3) continue;
  const total = e.kind === 'total' && altura('Moon', e.peak) > 0;
  const d = Number(hm(ini).slice(0, 2)) < 12 ? masDias(dia(ini), -1) : dia(ini);
  const visto = altura('Moon', e.peak) > 0;
  const cuando = hm(ini) + ' a ' + hm(fin);
  const titulo = 'Esta noche: eclipse ' + (total ? 'total' : 'parcial') + ' de luna';
  sumar('eclipse-luna', 'cielo', d, titulo, [[a(d, '19:00'), titulo,
    'Desde Córdoba se ve de ' + cuando + (visto ? ', con el máximo a las ' + hm(e.peak) : '') + '. Se mira a simple vista, sin riesgo.']],
  a(d, '08:00'), fin, [['Se ve', 'de ' + cuando]].concat(visto ? [['Máximo', hm(e.peak) + ' h']] : [])
    .concat(total ? [['Totalidad', Math.round(2 * e.sd_total) + ' min']] : []));
}

eventos.sort((x, y) => x.fecha.localeCompare(y.fecha) || x.id.localeCompare(y.id));
const tipos = JSON.parse(readFileSync('eventos/tipos.json', 'utf8'));
for (const e of eventos) if (!tipos[e.tipo]) throw new Error('Falta el tipo ' + e.tipo);
for (let y = DESDE; y <= HASTA; y++) {
  writeFileSync('eventos/' + y + '.json', '[\n' + eventos.filter(e => e.fecha.startsWith(String(y))).map(e => JSON.stringify(e)).join(',\n') + '\n]\n');
}
console.log(eventos.length + ' eventos, ' + DESDE + ' a ' + HASTA);
