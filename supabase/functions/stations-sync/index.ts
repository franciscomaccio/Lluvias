// Sincroniza las estaciones Ecowitt de otros usuarios (cron 'stations-sync', cada 5 min).
// Las claves salen del Vault con station_credentials() (solo service_role).
// Pisa station_live y guarda en station_history cada ~10 min; borra historial de más de 7 días.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { ecowitt, json, parseReading } from "../_shared/ecowitt.ts";

const HISTORY_EVERY_MS = 9.5 * 60 * 1000;
const KEEP_DAYS = 7;

Deno.serve(async () => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: creds, error } = await db.rpc("station_credentials");
  if (error) return json({ ok: false, error: error.message }, 500);

  const results: { station: string; ok: boolean; error?: string }[] = [];
  const list = creds ?? [];
  // De a 4 por vez, para no saturar la API de Ecowitt.
  for (let i = 0; i < list.length; i += 4) {
    await Promise.all(list.slice(i, i + 4).map(async (c: { station_id: string; mac: string; app_key: string; api_key: string }) => {
      const r = await ecowitt("real_time", c);
      if (!r.ok) {
        await db.from("stations").update({ last_error: r.error }).eq("id", c.station_id);
        results.push({ station: c.station_id, ok: false, error: r.error });
        return;
      }
      const reading = { station_id: c.station_id, ...parseReading(r.data, r.time) };
      await db.from("station_live").upsert({ ...reading, updated_at: new Date().toISOString() });
      const { data: last } = await db.from("station_history").select("observed_at")
        .eq("station_id", c.station_id).order("observed_at", { ascending: false }).limit(1);
      const lastAt = last?.[0] ? new Date(last[0].observed_at).getTime() : 0;
      if (new Date(reading.observed_at).getTime() - lastAt >= HISTORY_EVERY_MS) {
        await db.from("station_history").upsert(reading);
      }
      await db.from("stations").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("id", c.station_id);
      results.push({ station: c.station_id, ok: true });
    }));
  }

  const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();
  await db.from("station_history").delete().lt("observed_at", cutoff);
  return json({ ok: true, stations: results.length, results });
});
