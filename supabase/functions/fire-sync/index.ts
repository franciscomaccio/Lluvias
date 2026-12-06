// Tarjeta de incendios. Hace dos cosas:
//  1. Peligro de incendio (FWI) en una grilla sobre Córdoba, calculado con el
//     tiempo de Open-Meteo (gratis, sin clave, CC BY 4.0). Para no guardar
//     estado, recalcula cada vez los últimos 38 días desde valores de arranque.
//  2. Focos de calor satelitales de NASA FIRMS (VIIRS), si está el secreto
//     FIRMS_MAP_KEY (gratis en https://firms.modaps.eosdis.nasa.gov/api/map_key/).
//
// ?solo=focos  actualiza solo los focos (para correr cada hora)
// ?solo=riesgo actualiza solo el peligro (dos veces por día alcanza)
import { createClient } from "jsr:@supabase/supabase-js@2";
import { GRID } from "./grid.ts";
import { run } from "./fwi.ts";

const TZ = "America/Argentina/Cordoba";
const PAST_DAYS = 38;
const BBOX = "-65.9,-35.1,-61.6,-29.4"; // oeste,sur,este,norte
const FIRMS_SOURCES = ["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT"];

type Db = ReturnType<typeof createClient>;

Deno.serve(async (req: Request) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const only = new URL(req.url).searchParams.get("solo");
  const out: Record<string, unknown> = { ok: true };
  if (only !== "focos") {
    try { out.riesgo = await syncDanger(db); } catch (e) { out.ok = false; out.riesgo = String(e); }
  }
  if (only !== "riesgo") {
    try { out.focos = await syncHotspots(db); } catch (e) { out.ok = false; out.focos = String(e); }
  }
  return json(out, out.ok ? 200 : 500);
});

// ---------- Peligro de incendio ----------
async function syncDanger(db: Db) {
  const rows: Record<string, unknown>[] = [];
  const BATCH = 43;
  for (let i = 0; i < GRID.length; i += BATCH) {
    const pts = GRID.slice(i, i + BATCH);
    const q = new URLSearchParams({
      latitude: pts.map((p) => p[1]).join(","),
      longitude: pts.map((p) => p[0]).join(","),
      hourly: "temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation",
      past_days: String(PAST_DAYS),
      forecast_days: "2",
      timezone: TZ,
    });
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    let body = await res.json();
    if (!Array.isArray(body)) body = [body];
    body.forEach((loc: any, k: number) => {
      const [lon, lat] = pts[k];
      const h = loc.hourly;
      const days: { date: string; month: number; temp: number; rh: number; wind: number; rain: number }[] = [];
      // Condiciones a las 12 h y lluvia de las 24 h anteriores (13 h del día previo a 12 h).
      for (let j = 12; j < h.time.length; j += 24) {
        let rain = 0;
        for (let x = Math.max(0, j - 23); x <= j; x++) rain += h.precipitation[x] ?? 0;
        const temp = h.temperature_2m[j], rh = h.relative_humidity_2m[j], wind = h.wind_speed_10m[j];
        if ([temp, rh, wind].some((v) => v == null)) continue;
        days.push({ date: h.time[j].slice(0, 10), month: Number(h.time[j].slice(5, 7)), temp, rh, wind, rain });
      }
      const res = run(days, lat);
      // Guarda hoy y mañana.
      for (let d = Math.max(0, days.length - 2); d < days.length; d++) {
        const r = res[d], w = days[d];
        rows.push({
          day: w.date, lon, lat,
          fwi: round(r.fwi), ffmc: round(r.ffmc), isi: round(r.isi), bui: round(r.bui),
          temp_c: round(w.temp), rh: round(w.rh), wind_kmh: round(w.wind), rain_mm: round(w.rain),
        });
      }
    });
  }
  if (!rows.length) throw new Error("Open-Meteo no devolvió datos");
  const computed_at = new Date().toISOString();
  rows.forEach((r) => (r.computed_at = computed_at));
  const { error } = await db.from("fire_danger").upsert(rows, { onConflict: "day,lon,lat" });
  if (error) throw new Error(error.message);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  await db.from("fire_danger").delete().lt("day", today);
  return { puntos: GRID.length, filas: rows.length };
}

// ---------- Focos de calor ----------
async function syncHotspots(db: Db) {
  const key = Deno.env.get("FIRMS_MAP_KEY");
  if (!key) return "sin FIRMS_MAP_KEY";
  const rows: Record<string, unknown>[] = [];
  const report: Record<string, number | string> = {};
  for (const src of FIRMS_SOURCES) {
    const res = await fetch(`https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/${src}/${BBOX}/2`);
    const text = await res.text();
    if (!res.ok || !text.startsWith("latitude")) { report[src] = `error: ${text.slice(0, 120)}`; continue; }
    const [head, ...lines] = text.trim().split("\n");
    const cols = head.split(",");
    const ix = (n: string) => cols.indexOf(n);
    let n = 0;
    for (const line of lines) {
      const c = line.split(",");
      const lat = Number(c[ix("latitude")]), lon = Number(c[ix("longitude")]);
      const date = c[ix("acq_date")], time = c[ix("acq_time")].padStart(4, "0");
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const acq_at = `${date}T${time.slice(0, 2)}:${time.slice(2)}:00Z`;
      rows.push({
        id: `${src}:${lat.toFixed(4)}:${lon.toFixed(4)}:${date}${time}`,
        lat, lon, acq_at,
        satellite: src.replace("_NRT", ""),
        confidence: c[ix("confidence")] ?? null,
        frp: Number(c[ix("frp")]) || null,
        daynight: c[ix("daynight")] ?? null,
      });
      n++;
    }
    report[src] = n;
  }
  if (rows.length) {
    const { error } = await db.from("fire_hotspots").upsert(rows, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  await db.from("fire_hotspots").delete().lt("acq_at", new Date(Date.now() - 3 * 86400000).toISOString());
  return report;
}

const round = (v: number) => Math.round(v * 10) / 10;
function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
}
