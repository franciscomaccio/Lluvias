// Guarda la estación Ecowitt de un usuario (desde Configuración > Mi estación).
// Prueba las claves contra Ecowitt antes de guardarlas; si no andan, no guarda nada.
// Las claves y la MAC van al Vault (save_station_secrets) y nunca vuelven al navegador.
// Cambiar nombre, ubicación, pública/privada o borrar la hace el navegador directo (RLS).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { cors, ecowitt, json, parseReading } from "../_shared/ecowitt.ts";

const MAC_RE = /^([0-9A-F]{2})[:-]?([0-9A-F]{2})[:-]?([0-9A-F]{2})[:-]?([0-9A-F]{2})[:-]?([0-9A-F]{2})[:-]?([0-9A-F]{2})$/i;
const KEY_RE = /^[A-Za-z0-9-]{16,64}$/;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Método no permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ ok: false, error: "Iniciá sesión para cargar tu estación." }, 401);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ ok: false, error: "Datos inválidos" }, 400); }
  const m = String(body.mac ?? "").trim().match(MAC_RE);
  const app_key = String(body.application_key ?? "").trim();
  const api_key = String(body.api_key ?? "").trim();
  if (!m) return json({ ok: false, error: "La MAC tiene que tener 12 letras o números, por ejemplo 48:3F:DA:12:34:56." }, 400);
  if (!KEY_RE.test(app_key) || !KEY_RE.test(api_key)) return json({ ok: false, error: "Revisá la Application Key y la API Key: parecen incompletas." }, 400);
  const mac = m.slice(1).join(":").toUpperCase();
  const creds = { mac, app_key, api_key };

  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: prev } = await db.from("stations").select("*").eq("owner", user.id).maybeSingle();
  // La estación principal (Tejas) usa los secretos de ecowitt-sync, no se carga por acá.
  if (prev?.builtin) return json({ ok: false, error: "Tu cuenta ya tiene la estación principal." }, 400);

  // Prueba real: si Ecowitt no devuelve datos con esas claves, no se guarda.
  const live = await ecowitt("real_time", creds);
  if (!live.ok) return json({ ok: false, error: live.error + ". Revisá las claves y la MAC." }, 400);
  const info = await ecowitt("info", creds); // nombre y ubicación cargados en Ecowitt (si hay)
  // deno-lint-ignore no-explicit-any
  const d: any = info.ok ? info.data : {};
  const lat = Number(d.latitude), lon = Number(d.longitude);
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0);

  const name = String(body.name ?? "").trim().slice(0, 60) || prev?.name || String(d.name ?? "").trim().slice(0, 60) || "Mi estación";
  const row = {
    owner: user.id,
    name,
    is_public: typeof body.is_public === "boolean" ? body.is_public : (prev?.is_public ?? false),
    lat: prev?.lat ?? (hasLoc ? lat : null),
    lon: prev?.lon ?? (hasLoc ? lon : null),
    last_ok_at: new Date().toISOString(),
    last_error: null,
  };
  const { data: station, error } = await db.from("stations").upsert(row, { onConflict: "owner" }).select().single();
  if (error) return json({ ok: false, error: "No se pudo guardar la estación." }, 500);

  const { error: secErr } = await db.rpc("save_station_secrets", {
    p_station: station.id, p_mac: mac, p_app_key: app_key, p_api_key: api_key,
  });
  if (secErr) {
    if (!prev) await db.from("stations").delete().eq("id", station.id);
    return json({ ok: false, error: "No se pudieron guardar las claves." }, 500);
  }

  const reading = { station_id: station.id, ...parseReading(live.data, live.time) };
  await db.from("station_live").upsert({ ...reading, updated_at: new Date().toISOString() });
  await db.from("station_history").upsert(reading);
  return json({ ok: true, station });
});
