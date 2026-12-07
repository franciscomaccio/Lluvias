// Trae las alturas de los ríos de Córdoba desde la API pública del INA
// (Sistema de Información y Alerta Hidrológico, alerta.ina.gob.ar) y las
// guarda en river_readings. No necesita claves. La lista de estaciones vive
// en la tabla river_stations (series_id = id de la serie de altura en el INA).
import { createClient } from "jsr:@supabase/supabase-js@2";

const INA = "https://alerta.ina.gob.ar/a5/getObservaciones";
// El gráfico de Ríos muestra 30 días (rios.js); se guarda uno más de margen.
const KEEP_DAYS = 31;

Deno.serve(async (req: Request) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const url = new URL(req.url);
  // ?dias=30 carga más historia (por ejemplo la primera vez).
  const days = Math.min(KEEP_DAYS, Math.max(1, Number(url.searchParams.get("dias")) || 3));

  // Sincroniza todas, también las inactivas: así una estación nueva ya tiene historia cuando se activa.
  const { data: stations, error } = await db.from("river_stations").select("series_id");
  if (error) return json({ ok: false, error: error.message }, 500);

  const end = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const start = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const report: Record<string, number | string> = {};

  for (const s of stations ?? []) {
    try {
      const q = new URLSearchParams({ tipo: "puntual", series_id: String(s.series_id), timestart: start, timeend: end, format: "json" });
      const res = await fetch(`${INA}?${q}`, { headers: { "User-Agent": "climatejas/1.0" } });
      if (!res.ok) { report[s.series_id] = `HTTP ${res.status}`; continue; }
      const body = await res.json();
      const obs: { timestart: string; valor: number }[] = Array.isArray(body) ? body : (body.rows ?? []);
      const rows = obs
        .filter((o) => o && o.timestart && Number.isFinite(Number(o.valor)))
        .map((o) => ({ series_id: s.series_id, observed_at: o.timestart, level_m: Number(o.valor) }));
      if (rows.length) {
        const { error: e } = await db.from("river_readings").upsert(rows, { onConflict: "series_id,observed_at" });
        report[s.series_id] = e ? e.message : rows.length;
      } else report[s.series_id] = 0;
    } catch (e) {
      report[s.series_id] = String(e);
    }
  }

  await db.from("river_readings").delete().lt("observed_at", new Date(Date.now() - KEEP_DAYS * 86400000).toISOString());
  return json({ ok: true, days, report });
});

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
}
