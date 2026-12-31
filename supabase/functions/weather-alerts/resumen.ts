// Resumen de la mañana: un aviso por día con máxima, mínima, lluvia, viento y UV de lo que queda del día.
// Sin red ni base de datos, para poder probarlo solo.
import { type Alert, dayKey, dirName, fmt, hourOf, isNum, type Reading, type State } from "./reglas.ts";

export const RESUMEN_HORA = 8;
const RESUMEN_HASTA = 11; // si a las 8 falla el pronóstico, se reintenta en cada pasada hasta esta hora
const HOUR = 3600e3;
// Los mismos cortes que "Próximas 12 h" (pronostico.js).
const POCA = 20, POSIBLE = 40, PROBABLE = 60;

// Pronóstico por hora de Open-Meteo. t en ms; lluvia, probabilidad y ráfaga son de la hora que TERMINA en t.
export interface PorHora {
  t: number[];
  temp: (number | null)[];
  prob: (number | null)[];
  rain: (number | null)[];
  code: (number | null)[];
  gust: (number | null)[];
  dir: (number | null)[];
  uv: (number | null)[];
}

export function tocaResumen(st: State, now: number): boolean {
  const h = hourOf(now);
  return h >= RESUMEN_HORA && h < RESUMEN_HASTA && st.resumenDay !== dayKey(now);
}

const uvNombre = (v: number) => v <= 2 ? "bajo" : v <= 5 ? "moderado" : v <= 7 ? "alto" : v <= 10 ? "muy alto" : "extremo";
const aLas = (t: number) => (hourOf(t) === 1 ? "a la 1 h" : "a las " + hourOf(t) + " h");

// Devuelve null si el pronóstico no cubre lo que queda del día.
export function armarResumen(f: PorHora | null, readings: Reading[], now: number): Alert | null {
  if (!f?.t?.length) return null;
  const hoy = dayKey(now);
  // Horas que terminan después de ahora y hasta la medianoche inclusive.
  const hrs = f.t.map((t, i) => ({
    t, from: t - HOUR, temp: f.temp[i], prob: f.prob[i], rain: f.rain[i], code: f.code[i], gust: f.gust[i], dir: f.dir[i], uv: f.uv[i],
  })).filter((h) => h.t > now && dayKey(h.t - 1) === hoy);
  const ultima = hrs[hrs.length - 1];
  if (!ultima || dayKey(ultima.t) === hoy || hrs.some((h) => !isNum(h.temp) || !isNum(h.prob))) return null;

  // Temperatura: lo que falta del día más lo que ya midió la estación desde las 0 h
  // (la mínima suele ser al amanecer, antes del aviso).
  const medidas = readings
    .filter((r) => isNum(r.temp_c) && dayKey(new Date(r.observed_at).getTime()) === hoy)
    .map((r) => Number(r.temp_c));
  const temps = [...hrs.map((h) => Number(h.temp)), ...medidas];
  const max = Math.round(Math.max(...temps)), min = Math.round(Math.min(...temps));

  const lineas = [lluvia(hrs, now)];

  const conRafaga = hrs.filter((h) => isNum(h.gust));
  if (conRafaga.length) {
    const p = conRafaga.reduce((a, h) => Number(h.gust) > Number(a.gust) ? h : a);
    const g = Math.round(Number(p.gust));
    lineas.push(g < 30
      ? "Viento: tranquilo, ráfagas de hasta " + g + " km/h."
      : "Viento: ráfagas de hasta " + g + " km/h" + (isNum(p.dir) ? " del " + dirName(Number(p.dir)) : "") + " " + aLas(p.t) + ".");
  }
  const conUv = hrs.filter((h) => isNum(h.uv));
  if (conUv.length) {
    const p = conUv.reduce((a, h) => Number(h.uv) > Number(a.uv) ? h : a);
    const v = Math.round(Number(p.uv));
    lineas.push("UV: " + uvNombre(v) + " (" + v + ")" + (v >= 3 ? " " + aLas(p.t) : "") + ".");
  }
  return {
    kind: "resumen",
    title: "Hoy: máxima " + fmt(max) + "°, mínima " + fmt(min) + "°",
    body: lineas.join("\n"),
    url: "extendido.html",
    tag: "resumen",
    ttl: 6 * 3600,
  };
}

type Hora = { t: number; from: number; prob: number | null; rain: number | null; code: number | null };
function lluvia(hrs: Hora[], now: number): string {
  const prob = Math.round(Math.max(...hrs.map((h) => Number(h.prob))));
  if (prob < POCA) return "Sin lluvia a la vista.";
  if (prob < POSIBLE) return "Poca chance de lluvia: " + prob + "%.";
  const mojadas = hrs.filter((h) => Number(h.prob) >= POSIBLE);
  const desde = mojadas[0].from, hasta = mojadas[mojadas.length - 1].t;
  const tormenta = mojadas.some((h) => Number(h.code) >= 95);
  const que = prob >= PROBABLE ? (tormenta ? "Tormentas probables" : "Lluvia probable") : (tormenta ? "Posibles tormentas" : "Puede llover");
  const yaEmpieza = desde <= now, todoElDia = hasta === hrs[hrs.length - 1].t;
  const cuando = yaEmpieza && todoElDia ? "durante todo el día"
    : yaEmpieza ? "hasta las " + hourOf(hasta) + " h"
    : todoElDia ? "desde las " + hourOf(desde) + " h"
    : "entre las " + hourOf(desde) + " y las " + hourOf(hasta) + " h";
  const mm = mojadas.reduce((a, h) => a + Number(h.rain ?? 0), 0);
  return que + " " + cuando + " (" + prob + "%" + (mm >= 0.5 ? ", unos " + fmt(mm, mm < 10 ? 1 : 0) + " mm" : "") + ").";
}
