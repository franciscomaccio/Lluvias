// Reglas de los avisos. Sin red ni base de datos, para poder probarlas solas.
//
// Avisos (cada uno una sola vez por evento):
//   lluvia   empezó a llover / paró (con el total)
//   rafaga   ráfaga de 60 km/h o más
//   granizo  riesgo de granizo alto (estimación con Open-Meteo)
//   presion  la presión baja rápido (sin contar la marea diaria)
//   helada   afuera bajó de 0°
//   cielo    solsticios, eclipses, lluvias de estrellas... (calendario de /eventos)
//   clima    fechas del clima: Santa Rosa, época de tormentas... (calendario de /eventos)
//   resumen  todos los días a las 8: máxima, mínima, lluvia, viento y UV (ver resumen.ts)
// De noche (23 a 7 h) solo se manda granizo; el resumen de una lluvia nocturna
// y la helada se avisan a la mañana.

export const TZ = "America/Argentina/Cordoba";
export const HOME = { lat: -31.46, lon: -64.36 };

export const GUST_KMH = 60;
export const PRESSURE_DROP_HPA = 3; // en 3 h, ya sin la marea diaria
export const NIGHT_FROM = 23;
export const NIGHT_TO = 7;

const MIN = 60e3;
const HOUR = 3600e3;

export type Kind = "lluvia" | "rafaga" | "granizo" | "presion" | "helada" | "smn" | "cielo" | "clima" | "resumen";

export interface Reading {
  observed_at: string;
  temp_c?: number | null;
  gust_kmh?: number | null;
  wind_dir?: number | null;
  pressure_hpa?: number | null;
  rain_rate_mmh?: number | null;
  rain_event_mm?: number | null;
}

export interface Forecast {
  cape: number;      // máximo de las próximas 3 h (J/kg)
  prob: number;      // probabilidad de lluvia máxima (%)
  thunder: boolean;  // algún weather_code de tormenta (95+)
  hailCode: boolean; // weather_code 96/99 (tormenta con granizo)
}

export interface Alert {
  kind: Kind;
  title: string;
  body: string;
  url: string;
  tag: string;
  ttl: number;    // segundos que el aviso sigue teniendo sentido
  urgent?: boolean;
}

export interface State {
  rain?: {
    start: number;     // ms
    base: number;      // rain_event_mm antes de empezar
    acc: number;       // mm acumulados antes de un reinicio del contador
    lastEvent: number; // último rain_event_mm visto
    lastWet: number;   // última vez que estaba lloviendo (ms)
    maxRate: number;
  };
  pendingRain?: { at: number; mm: number; start: number; end: number; maxRate: number };
  gustLast?: number;
  pressureAt?: number;
  hailAt?: number;
  frostDay?: string;
  smnSent?: Record<string, number>; // alerta del SMN (id + nivel) -> cuándo se avisó
  eventosSent?: Record<string, number>; // aviso del calendario (id + hora) -> cuándo se mandó
  resumenDay?: string; // último día con el resumen de la mañana mandado
}

export const isNum = (v: unknown): v is number => v !== null && v !== undefined && v !== "" && !isNaN(Number(v));
const ms = (r: Reading) => new Date(r.observed_at).getTime();
export const fmt = (v: number, d = 0) =>
  Number(v).toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
export const hourOf = (t: number) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date(t)));
export const timeLabel = (t: number) =>
  new Date(t).toLocaleTimeString("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const dayKey = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(t));

export function isNight(t: number): boolean {
  const h = hourOf(t);
  return h >= NIGHT_FROM || h < NIGHT_TO;
}

const DIRS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
export const dirName = (deg: number) => DIRS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];

function duration(msec: number): string {
  const m = Math.max(1, Math.round(msec / MIN));
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60), r = m % 60;
  return h + " h" + (r ? " " + r + " min" : "");
}

// Marea barométrica semidiurna (igual que pronostico.js).
const TIDE_HPA = 0.9;
function tide(t: number, lon: number) {
  const d = new Date(t);
  const solarHours = (d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15 + 24) % 24;
  return TIDE_HPA * Math.cos(2 * Math.PI * (solarHours - 10) / 12);
}

// Cambio de presión en 3 h sin la marea diaria (null si faltan datos).
export function pressureChange3h(readings: Reading[]): { change: number; now: number } | null {
  const pts = readings.filter((r) => isNum(r.pressure_hpa));
  const last = pts[pts.length - 1];
  if (!last) return null;
  const tLast = ms(last);
  const past = pts.find((r) => ms(r) >= tLast - 3 * HOUR);
  if (!past || tLast - ms(past) < 2.5 * HOUR) return null;
  const avgAround = (t: number) => {
    const near = pts.filter((r) => Math.abs(ms(r) - t) <= 7.5 * MIN);
    return near.reduce((a, r) => a + Number(r.pressure_hpa), 0) / near.length;
  };
  const pNow = avgAround(tLast - 5 * MIN);
  const pPast = avgAround(ms(past) + 5 * MIN);
  const hours = (tLast - ms(past)) / HOUR;
  const raw = (pNow - pPast) * 3 / hours;
  const tideChange = (tide(tLast, HOME.lon) - tide(ms(past), HOME.lon)) * 3 / hours;
  return { change: raw - tideChange, now: pNow };
}

export function hailHigh(fc: Forecast | null): boolean {
  if (!fc) return false;
  return fc.hailCode || (fc.cape >= 2000 && (fc.prob >= 40 || fc.thunder));
}

function rainSummary(mm: number, start: number, end: number, maxRate: number, morning: boolean): Alert {
  const rate = maxRate >= 1 ? " Intensidad máxima: " + fmt(maxRate) + " mm/h." : "";
  return {
    kind: "lluvia",
    title: morning ? "Llovió durante la noche: " + fmt(mm, 1) + " mm" : "Paró de llover: " + fmt(mm, 1) + " mm",
    body: "Llovió entre las " + timeLabel(start) + " y las " + timeLabel(end) +
      (morning ? "." : " (" + duration(end - start) + ").") + rate,
    url: "./",
    tag: "lluvia",
    ttl: 6 * 3600,
  };
}

// readings: lecturas ascendentes de las últimas ~13 h. now: hora actual (ms).
export function evaluate(
  readings: Reading[],
  prev: State,
  now: number,
  fc: Forecast | null,
): { alerts: Alert[]; state: State; info: Record<string, unknown> } {
  const st: State = JSON.parse(JSON.stringify(prev || {}));
  const alerts: Alert[] = [];
  const info: Record<string, unknown> = { night: isNight(now) };
  const night = isNight(now);

  // ---------- Granizo (también de noche) ----------
  if (hailHigh(fc) && (!st.hailAt || now - st.hailAt > 6 * HOUR)) {
    st.hailAt = now;
    alerts.push({
      kind: "granizo",
      title: "Riesgo de granizo alto",
      body: "Atmósfera muy inestable" + (fc && fc.cape ? " (CAPE " + fmt(fc.cape) + " J/kg)" : "") +
        (fc && (fc.thunder || fc.hailCode) ? " y tormentas" : "") +
        " en las próximas horas. Es una estimación, mirá el radar.",
      url: "radar.html",
      tag: "granizo",
      ttl: 3 * 3600,
      urgent: true,
    });
  }

  const last = readings[readings.length - 1];
  // Sin datos frescos de la estación no se evalúa nada más.
  if (!last || now - ms(last) > 20 * MIN) {
    info.stale = true;
    return { alerts, state: st, info };
  }
  const tLast = ms(last);

  // ---------- Lluvia ----------
  const prev15 = [...readings].reverse().find((r) => ms(r) <= tLast - 14 * MIN && isNum(r.rain_event_mm));
  const evNow = isNum(last.rain_event_mm) ? Number(last.rain_event_mm) : null;
  const evPrev = prev15 && isNum(prev15.rain_event_mm) ? Number(prev15.rain_event_mm) : null;
  let inc = 0;
  if (evNow !== null && evPrev !== null) inc = evNow >= evPrev ? evNow - evPrev : evNow; // el contador se reinició
  const rate = isNum(last.rain_rate_mmh) ? Number(last.rain_rate_mmh) : 0;
  const wet = inc >= 0.2 || rate >= 0.5;
  info.rain = { inc, rate, wet };

  if (!st.rain && wet && evNow !== null) {
    const base = evPrev !== null && evPrev <= evNow ? evPrev : 0;
    st.rain = { start: tLast, base, acc: 0, lastEvent: evNow, lastWet: tLast, maxRate: rate };
    if (!night) {
      alerts.push({
        kind: "lluvia",
        title: "Empezó a llover",
        body: "Van " + fmt(Math.max(0, evNow - base), 1) + " mm" +
          (rate >= 1 ? " con una intensidad de " + fmt(rate) + " mm/h." : "."),
        url: "./",
        tag: "lluvia",
        ttl: 3600,
      });
    }
  } else if (st.rain) {
    const r = st.rain;
    if (evNow !== null) {
      if (evNow < r.lastEvent - 0.05) { r.acc += Math.max(0, r.lastEvent - r.base); r.base = 0; }
      r.lastEvent = evNow;
    }
    if (wet) { r.lastWet = tLast; r.maxRate = Math.max(r.maxRate, rate); }
    // Paró: una hora sin lluvia.
    if (tLast - r.lastWet >= 60 * MIN) {
      const mm = r.acc + Math.max(0, r.lastEvent - r.base);
      if (mm >= 0.5) {
        if (night) st.pendingRain = { at: tLast, mm, start: r.start, end: r.lastWet, maxRate: r.maxRate };
        else alerts.push(rainSummary(mm, r.start, r.lastWet, r.maxRate, false));
      }
      delete st.rain;
    }
  }
  // Resumen de la lluvia de la noche, a la mañana.
  if (!night && st.pendingRain) {
    const p = st.pendingRain;
    if (now - p.at < 12 * HOUR) alerts.push(rainSummary(p.mm, p.start, p.end, p.maxRate, true));
    delete st.pendingRain;
  }

  // ---------- Ráfaga ----------
  const gust = isNum(last.gust_kmh) ? Number(last.gust_kmh) : 0;
  if (gust >= GUST_KMH) {
    const quiet = !st.gustLast || tLast - st.gustLast > 3 * HOUR;
    st.gustLast = tLast;
    if (quiet && !night) {
      alerts.push({
        kind: "rafaga",
        title: "Ráfaga fuerte: " + fmt(gust) + " km/h",
        body: "Viento" + (isNum(last.wind_dir) ? " del " + dirName(Number(last.wind_dir)) : "") +
          " con ráfagas de " + fmt(gust) + " km/h en la estación.",
        url: "./",
        tag: "rafaga",
        ttl: 3600,
      });
    }
  }

  // ---------- Presión ----------
  const pc = pressureChange3h(readings);
  if (pc) info.pressure = { change: Math.round(pc.change * 10) / 10, now: Math.round(pc.now * 10) / 10 };
  if (pc && pc.change <= -PRESSURE_DROP_HPA && !night && (!st.pressureAt || now - st.pressureAt > 12 * HOUR)) {
    st.pressureAt = now;
    alerts.push({
      kind: "presion",
      title: "La presión está bajando rápido",
      body: "Bajó " + fmt(-pc.change, 1) + " hPa en 3 horas (ahora " + fmt(pc.now) +
        " hPa). Suele anticipar tormenta o un cambio de tiempo.",
      url: "./",
      tag: "presion",
      ttl: 3 * 3600,
    });
  }

  // ---------- Helada ----------
  // Una vez por día; si fue de noche, se avisa a la mañana con la mínima.
  if (!night && st.frostDay !== dayKey(now)) {
    let min: Reading | null = null;
    for (const r of readings) {
      if (ms(r) < now - 12 * HOUR || !isNum(r.temp_c)) continue;
      if (!min || Number(r.temp_c) < Number(min.temp_c)) min = r;
    }
    if (min && Number(min.temp_c) < 0) {
      st.frostDay = dayKey(now);
      const tMin = ms(min);
      const atNight = isNight(tMin) || dayKey(tMin) !== dayKey(now);
      alerts.push({
        kind: "helada",
        title: atNight ? "Heló esta noche: " + fmt(Number(min.temp_c), 1) + "°" : "Helada: " + fmt(Number(min.temp_c), 1) + "° afuera",
        body: atNight
          ? "La mínima fue de " + fmt(Number(min.temp_c), 1) + "° a las " + timeLabel(tMin) + "."
          : "La temperatura bajó de 0° en la estación a las " + timeLabel(tMin) + ".",
        url: "./",
        tag: "helada",
        ttl: 6 * 3600,
      });
    }
  }

  return { alerts, state: st, info };
}

// ---------- Alertas oficiales del SMN ----------
// Filas de smn_alerts (las carga smn-alerts-sync). Se avisa una vez por alerta y nivel
// (si sube de amarilla a naranja, se vuelve a avisar). El SMN repite la misma alerta con
// ids distintos (en varios archivos del feed, y la vuelve a emitir cada tanto sin cambios),
// así que también se recuerda por fenómeno + nivel + vencimiento. De noche solo naranja y roja;
// una amarilla nocturna se avisa a la mañana si sigue vigente.
export interface SmnAlert {
  id: string;
  event: string;
  level: string | null;
  headline: string | null;
  description: string | null;
  onset: string | null;
  expires: string | null;
  local: boolean;
}
const SMN_NAME: Record<string, string> = { amarillo: "amarilla", naranja: "naranja", rojo: "roja" };

function whenLabel(iso: string, now: number): string {
  const t = new Date(iso).getTime();
  const days = Math.round((Date.parse(dayKey(t)) - Date.parse(dayKey(now))) / 86400e3);
  const day = days === 0 ? "hoy" : days === 1 ? "mañana"
    : new Date(t).toLocaleDateString("es-AR", { timeZone: TZ, weekday: "long", day: "numeric" });
  const hm = timeLabel(t);
  return day + " a las " + (hm.endsWith(":00") ? String(Number(hm.slice(0, 2))) : hm) + " h";
}

// Vencimiento redondeado al minuto (el SMN a veces cambia los segundos).
function minuteKey(iso: string): string {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(Math.round(t / 60e3) * 60e3).toISOString().slice(0, 16) : iso;
}
// Por las dudas: entidades HTML que hayan quedado sin decodificar (&#xE1; -> á).
function unescapeHtml(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  for (let i = 0; i < 3; i++) {
    const next = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] !== "#") return named[e.toLowerCase()] ?? m;
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    });
    if (next === s) break;
    s = next;
  }
  return s;
}

export function evaluateSmn(rows: SmnAlert[], prev: State, now: number): { alerts: Alert[]; state: State } {
  const st: State = JSON.parse(JSON.stringify(prev || {}));
  const sent = st.smnSent ?? {};
  const alerts: Alert[] = [];
  const night = isNight(now);
  for (const a of rows) {
    if (!a.local) continue;
    if (a.expires && Date.parse(a.expires) <= now) continue;
    const key = a.id + "|" + (a.level ?? "");
    const same = "smn|" + a.event.toLowerCase() + "|" + (a.level ?? "") + "|" + (a.expires ? minuteKey(a.expires) : "");
    if (sent[key] || sent[same]) { sent[key] ??= sent[same]; sent[same] ??= sent[key]; continue; }
    const serious = a.level === "naranja" || a.level === "rojo";
    if (night && !serious) continue;
    sent[key] = now;
    sent[same] = now;
    const started = !a.onset || Date.parse(a.onset) <= now;
    const span = a.expires
      ? (started ? "Vigente hasta " + whenLabel(a.expires, now) : "Desde " + whenLabel(a.onset!, now) + " hasta " + whenLabel(a.expires, now))
      : (started ? "Vigente ahora" : "Desde " + whenLabel(a.onset!, now));
    let detail = unescapeHtml(a.description || a.headline || "").replace(/\s+/g, " ").trim();
    if (detail.length > 140) detail = detail.slice(0, 137).replace(/\s+\S*$/, "") + "…";
    alerts.push({
      kind: "smn",
      title: (a.level ? "Alerta " + SMN_NAME[a.level] : "Aviso") + " del SMN: " + a.event,
      body: span + " para tu zona." + (detail ? " " + detail : ""),
      url: "alertas.html",
      tag: "smn-" + a.id,
      ttl: a.expires ? Math.max(600, Math.min(48 * 3600, Math.round((Date.parse(a.expires) - now) / 1000))) : 12 * 3600,
      urgent: serious,
    });
  }
  // Se olvidan las de hace más de 3 días.
  for (const k of Object.keys(sent)) if (now - sent[k] > 72 * HOUR) delete sent[k];
  st.smnSent = sent;
  return { alerts, state: st };
}

// ---------- Eventos del año ----------
// Calendario de eventos/AAAA.json (lo genera herramientas/generar-eventos.mjs). Cada aviso trae su
// hora, siempre de día; si la función estuvo caída, se manda igual hasta 3 horas después.
export interface Evento {
  id: string;
  tipo: string;
  grupo: "cielo" | "clima";
  avisos: { t: string; titulo: string; texto: string }[];
}
const EVENTO_TARDE = 3 * HOUR;

export function evaluateEventos(eventos: Evento[], prev: State, now: number): { alerts: Alert[]; state: State } {
  const st: State = JSON.parse(JSON.stringify(prev || {}));
  const sent = st.eventosSent ?? {};
  const alerts: Alert[] = [];
  for (const e of eventos) {
    e.avisos.forEach((a, i) => {
      const t = Date.parse(a.t), key = e.id + "|" + i;
      // El segundo aviso de un eclipse ("en un rato empieza") no sirve si ya empezó.
      const late = i > 0 ? HOUR : EVENTO_TARDE;
      if (now < t || now >= t + late || sent[key]) return;
      sent[key] = now;
      alerts.push({
        kind: e.grupo,
        title: a.titulo,
        body: a.texto,
        url: "./?evento=" + e.id,
        tag: "evento-" + e.tipo,
        ttl: i > 0 ? 3600 : 6 * 3600,
      });
    });
  }
  for (const k of Object.keys(sent)) if (now - sent[k] > 72 * HOUR) delete sent[k];
  st.eventosSent = sent;
  return { alerts, state: st };
}
