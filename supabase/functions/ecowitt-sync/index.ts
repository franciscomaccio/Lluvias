// Lee la estación desde la API oficial de Ecowitt (corre cada minuto).
// La lectura pisa la única fila de station_latest (lo que se muestra en vivo)
// y se guarda en el historial station_readings solo cada 10 minutos, para que
// la base no crezca de más. Si hay lluvia en el día, la vuelca a rain_entries sin
// pisar registros manuales (ver sync_station_rain en la migración); a medianoche
// usa la hora del dato de lluvia para no cargar hoy lo de ayer.
// Los datos de adentro van a indoor_readings, que no es pública.
//
// Secretos requeridos (Supabase > Edge Functions > Secrets):
//   ECOWITT_APPLICATION_KEY, ECOWITT_API_KEY, ECOWITT_MAC
// Opcional:
//   STATION_USER_ID  usuario al que se le carga la lluvia (por defecto, el perfil predeterminado)
import { createClient } from "jsr:@supabase/supabase-js@2";

const TZ = "America/Argentina/Cordoba";
// El historial se guarda en minutos redondos (:00, :10, :20...): la primera
// lectura de cada tramo de 10 minutos. Si la corrida del minuto redondo falla,
// guarda la siguiente del mismo tramo.
const HISTORY_SLOT_MS = 10 * 60 * 1000;

type Field = { value?: string; unit?: string; time?: string } | undefined;
const num = (f: Field): number | null => {
  if (!f || f.value === undefined || f.value === "" || f.value === "--") return null;
  const n = Number(f.value);
  return Number.isFinite(n) ? n : null;
};

function todayInTz(d: Date): string {
  // en-CA da formato YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

Deno.serve(async (req: Request) => {
  const appKey = Deno.env.get("ECOWITT_APPLICATION_KEY");
  const apiKey = Deno.env.get("ECOWITT_API_KEY");
  const mac = Deno.env.get("ECOWITT_MAC");
  if (!appKey || !apiKey || !mac) {
    return json({ ok: false, error: "Faltan los secretos de Ecowitt" }, 500);
  }

  const params = new URLSearchParams({
    application_key: appKey,
    api_key: apiKey,
    mac,
    call_back: "all",
    temp_unitid: "1",              // °C
    pressure_unitid: "3",          // hPa
    wind_speed_unitid: "7",        // km/h
    rainfall_unitid: "12",         // mm
    solar_irradiance_unitid: "16", // W/m²
  });

  const res = await fetch(`https://api.ecowitt.net/api/v3/device/real_time?${params}`);
  if (!res.ok) return json({ ok: false, error: `Ecowitt HTTP ${res.status}` }, 502);
  const body = await res.json();
  if (body.code !== 0 || !body.data) {
    return json({ ok: false, error: `Ecowitt: ${body.msg ?? "sin datos"}` }, 502);
  }

  const d = body.data;
  const out = d.outdoor ?? {};
  // Las estaciones con pluviómetro piezoeléctrico (WS90/WS85) usan rainfall_piezo.
  const rain = d.rainfall_piezo ?? d.rainfall ?? {};
  const wind = d.wind ?? {};
  const sol = d.solar_and_uvi ?? {};
  const press = d.pressure ?? {};
  const indoor = d.indoor ?? {};

  const ts = Number(body.time) ? new Date(Number(body.time) * 1000) : new Date();

  const reading = {
    observed_at: ts.toISOString(),
    temp_c: num(out.temperature),
    feels_like_c: num(out.feels_like) ?? num(out.app_temp),
    dew_point_c: num(out.dew_point),
    humidity: num(out.humidity),
    wind_kmh: num(wind.wind_speed),
    gust_kmh: num(wind.wind_gust),
    wind_dir: num(wind.wind_direction),
    pressure_hpa: num(press.relative),
    rain_rate_mmh: num(rain.rain_rate),
    rain_daily_mm: num(rain.daily),
    rain_event_mm: num(rain.event),
    rain_monthly_mm: num(rain.monthly),
    rain_yearly_mm: num(rain.yearly),
    uvi: num(sol.uvi),
    solar_wm2: num(sol.solar),
  };

  // Justo a medianoche la API devuelve todavía el contador diario de ayer (se
  // reinicia unos minutos después). Si el dato de lluvia es de otro día, la
  // lluvia de hoy todavía es 0: no se guarda lo de ayer como si fuera de hoy.
  const rainTime = Number(rain.daily?.time);
  const rainDay = todayInTz(rainTime ? new Date(rainTime * 1000) : ts);
  const today = todayInTz(ts);
  if (rainDay !== today && reading.rain_daily_mm !== null) reading.rain_daily_mm = 0;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Lo último, siempre (una sola fila que se pisa).
  const { error: latestErr } = await supabase.from("station_latest")
    .upsert({ id: 1, ...reading, updated_at: new Date().toISOString() });

  // Historial: solo la primera lectura de cada tramo de 10 minutos.
  const { data: lastRows, error: lastErr } = await supabase.from("station_readings")
    .select("observed_at").order("observed_at", { ascending: false }).limit(1);
  if (lastErr) return json({ ok: false, error: lastErr.message }, 500);
  const lastAt = lastRows?.[0] ? new Date(lastRows[0].observed_at).getTime() : 0;
  const slot = (ms: number) => Math.floor(ms / HISTORY_SLOT_MS);
  const saveHistory = slot(ts.getTime()) !== slot(lastAt);

  if (saveHistory) {
    const { error } = await supabase.from("station_readings").upsert(reading);
    if (error) return json({ ok: false, error: error.message }, 500);
  }

  // Adentro va aparte, en indoor_readings (privada: solo la leen los habilitados).
  // Si falla no corta la sincronización de afuera.
  const inside = {
    observed_at: reading.observed_at,
    temp_c: num(indoor.temperature),
    humidity: num(indoor.humidity),
    feels_like_c: num(indoor.feels_like) ?? num(indoor.app_temp),
    dew_point_c: num(indoor.dew_point),
  };
  let indoorError: string | undefined;
  if (saveHistory && (inside.temp_c !== null || inside.humidity !== null)) {
    const { error: inErr } = await supabase.from("indoor_readings").upsert(inside);
    if (inErr) indoorError = inErr.message;
  }

  // Lluvia del día a rain_entries. El día sale de la hora del propio dato de lluvia:
  // justo a medianoche la API puede devolver todavía el acumulado de ayer (la
  // estación reinicia el contador unos minutos después) y no hay que cargarlo hoy.
  const userId = Deno.env.get("STATION_USER_ID") ?? null;
  if (rainDay === today && reading.rain_daily_mm !== null) {
    if (reading.rain_daily_mm > 0) {
      const { error: rainErr } = await supabase.rpc("sync_station_rain", {
        p_user: userId,
        p_date: today,
        p_mm: reading.rain_daily_mm,
      });
      if (rainErr) return json({ ok: false, error: rainErr.message }, 500);
    } else {
      // Contador en 0: si quedó un registro de la estación para hoy (de antes del
      // reinicio), se borra. Los registros manuales no se tocan.
      let owner = userId;
      if (!owner) {
        const { data: def } = await supabase.from("profiles").select("id")
          .order("is_default", { ascending: false, nullsFirst: false }).limit(1);
        owner = def?.[0]?.id ?? null;
      }
      if (owner) {
        await supabase.from("rain_entries").delete()
          .eq("user_id", owner).eq("date", today).eq("source", "estacion");
      }
    }
  }

  // ?debug muestra qué grupos de datos manda la estación (sin claves).
  const debug = new URL(req.url).searchParams.has("debug")
    ? Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Object.keys(v as object)]))
    : undefined;
  return json({ ok: true, saveHistory, reading, latestError: latestErr?.message, indoorError, debug });
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
