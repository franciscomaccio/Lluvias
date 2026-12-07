// Lectura de la API v3 de Ecowitt, compartida por stations-sync y station-save.
// (ecowitt-sync, la de la estación de Tejas, queda como está.)
type Field = { value?: string; unit?: string; time?: string } | undefined;
const num = (f: Field): number | null => {
  if (!f || f.value === undefined || f.value === "" || f.value === "--") return null;
  const n = Number(f.value);
  return Number.isFinite(n) ? n : null;
};

export type Creds = { mac: string; app_key: string; api_key: string };

const UNITS = {
  temp_unitid: "1", pressure_unitid: "3", wind_speed_unitid: "7",
  rainfall_unitid: "12", solar_irradiance_unitid: "16",
};

export async function ecowitt(path: "real_time" | "info", c: Creds) {
  const params = new URLSearchParams({
    application_key: c.app_key, api_key: c.api_key, mac: c.mac,
    ...(path === "real_time" ? { call_back: "all", ...UNITS } : {}),
  });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`https://api.ecowitt.net/api/v3/device/${path}?${params}`, { signal: ctrl.signal });
    if (!res.ok) return { ok: false as const, error: `Ecowitt respondió ${res.status}` };
    const body = await res.json();
    if (body.code !== 0 || !body.data || (Array.isArray(body.data) && !body.data.length)) {
      return { ok: false as const, error: body.msg ? `Ecowitt: ${body.msg}` : "Ecowitt no devolvió datos" };
    }
    return { ok: true as const, data: body.data, time: Number(body.time) };
  } catch (_e) {
    return { ok: false as const, error: "No se pudo conectar con Ecowitt" };
  } finally {
    clearTimeout(t);
  }
}

// deno-lint-ignore no-explicit-any
export function parseReading(d: any, time?: number) {
  const out = d.outdoor ?? {};
  const rain = d.rainfall_piezo ?? d.rainfall ?? {};
  const wind = d.wind ?? {};
  const sol = d.solar_and_uvi ?? {};
  const press = d.pressure ?? {};
  const ts = time ? new Date(time * 1000) : new Date();
  return {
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
}

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...cors } });
}
