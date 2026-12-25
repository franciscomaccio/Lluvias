// Avisos al celular (Web Push). La llama pg_cron cada 5 minutos, después de ecowitt-sync.
// Lee la estación, decide qué avisar (ver reglas.ts) y lo manda a los celulares suscriptos
// según las preferencias de cada uno.
//
// POST {"prueba": true} con la sesión de un usuario habilitado: le manda un aviso de prueba
// solo a sus celulares.
// ?debug: calcula todo pero no manda ni guarda nada.
// POST {"clave": true}: devuelve la clave pública VAPID para suscribir el celular.
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { Alert, dayKey, evaluate, evaluateEventos, evaluateSmn, Evento, Forecast, HOME, Kind, SmnAlert, State, TZ } from "./reglas.ts";

const CONTACT = "https://climatejas.pages.dev";

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; prefs: Record<string, boolean> };

// Las claves VAPID las genera la propia función la primera vez y las guarda en
// alert_state (id 'vapid'), que solo lee la service role. Así nadie tiene que copiarlas.
let appServer: webpush.ApplicationServer | null = null;
let publicKey = "";
async function server(db: SupabaseClient): Promise<webpush.ApplicationServer> {
  if (appServer) return appServer;
  const read = async () => (await db.from("alert_state").select("data").eq("id", "vapid").maybeSingle()).data?.data;
  let exported = await read();
  if (!exported?.privateKey) {
    const keys = await webpush.generateVapidKeys({ extractable: true });
    await db.from("alert_state").upsert({ id: "vapid", data: await webpush.exportVapidKeys(keys) },
      { onConflict: "id", ignoreDuplicates: true });
    exported = await read(); // por si otra ejecución las creó al mismo tiempo
  }
  const vapidKeys = await webpush.importVapidKeys(exported, { extractable: false });
  publicKey = await webpush.exportApplicationServerKey(vapidKeys);
  appServer = await webpush.ApplicationServer.new({ contactInformation: CONTACT, vapidKeys });
  return appServer;
}

async function send(db: SupabaseClient, subs: Sub[], a: Alert): Promise<number> {
  const as = await server(db);
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await as.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(JSON.stringify({ title: a.title, body: a.body, url: a.url, tag: a.tag }), {
          ttl: a.ttl,
          urgency: a.urgent ? webpush.Urgency.High : webpush.Urgency.Normal,
          topic: a.tag,
        });
      ok++;
    } catch (e) {
      const status = (e as { response?: Response }).response?.status;
      // 404/410: el celular ya no está suscripto.
      if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push", status ?? String(e));
    }
  }));
  return ok;
}

async function forecast(): Promise<Forecast | null> {
  try {
    const u = "https://api.open-meteo.com/v1/forecast?latitude=" + HOME.lat + "&longitude=" + HOME.lon +
      "&hourly=cape,precipitation_probability,weather_code&forecast_hours=3&timezone=" + encodeURIComponent(TZ);
    const h = (await (await fetch(u)).json()).hourly;
    const max = (a: (number | null)[] | undefined) => Math.max(0, ...(a ?? []).filter((v): v is number => v != null));
    const codes: number[] = (h.weather_code ?? []).filter((c: number | null) => c != null);
    return {
      cape: max(h.cape),
      prob: max(h.precipitation_probability),
      thunder: codes.some((c) => c >= 95),
      hailCode: codes.some((c) => c === 96 || c === 99),
    };
  } catch (_e) {
    return null;
  }
}

// Calendario de eventos del año: el mismo archivo que usa el cartel de la web.
const SITIO = "https://chaparron.pages.dev";
let calendario: { anio: string; eventos: Evento[] } | null = null;
async function eventos(now: number): Promise<Evento[]> {
  const anio = dayKey(now).slice(0, 4);
  if (calendario?.anio === anio) return calendario.eventos;
  try {
    const r = await fetch(SITIO + "/eventos/" + anio + ".json", { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    calendario = { anio, eventos: await r.json() };
    return calendario.eventos;
  } catch (e) {
    console.error("eventos", String(e)); // se reintenta en la próxima pasada
    return [];
  }
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let body: Record<string, unknown> = {};
  if (req.method === "POST") body = await req.json().catch(() => ({}));

  if (body.clave) {
    await server(db);
    return json({ ok: true, publicKey });
  }

  // ---------- Aviso de prueba ----------
  if (body.prueba) {
    const auth = req.headers.get("Authorization") ?? "";
    const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await userDb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    const { data: allowed } = await userDb.rpc("can_see_private");
    if (!user || allowed !== true) return json({ ok: false, error: "No habilitado" }, 403);
    const { data: subs } = await db.from("push_subscriptions").select("*").eq("user_id", user.id);
    const sent = await send(db, (subs ?? []) as Sub[], {
      kind: "lluvia",
      title: "Aviso de prueba",
      body: "Así se van a ver los avisos de Clima Tejas.",
      url: "./",
      tag: "prueba",
      ttl: 600,
    });
    return json({ ok: true, sent, subs: subs?.length ?? 0 });
  }

  // ---------- Revisión periódica ----------
  const now = Date.now();
  const since = new Date(now - 13 * 3600e3).toISOString();
  const [{ data: readings, error }, { data: stRow }, fc, { data: latest }, { data: smnRows }, evs] = await Promise.all([
    db.from("station_readings")
      .select("observed_at, temp_c, gust_kmh, wind_dir, pressure_hpa, rain_rate_mmh, rain_event_mm")
      .gte("observed_at", since).order("observed_at", { ascending: true }).limit(400),
    db.from("alert_state").select("data").eq("id", "main").maybeSingle(),
    forecast(),
    // Lo último (se actualiza cada minuto); el historial es cada 10 min.
    db.from("station_latest")
      .select("observed_at, temp_c, gust_kmh, wind_dir, pressure_hpa, rain_rate_mmh, rain_event_mm")
      .eq("id", 1).maybeSingle(),
    // Alertas oficiales del SMN que alcanzan a Tejas (las carga smn-alerts-sync).
    db.from("smn_alerts").select("id, event, level, headline, description, onset, expires, local").eq("local", true),
    eventos(now),
  ]);
  if (error) return json({ ok: false, error: error.message }, 500);
  const series = [...(readings ?? [])];
  const lastAt = series.length ? new Date(series[series.length - 1].observed_at).getTime() : 0;
  if (latest && new Date(latest.observed_at).getTime() > lastAt) series.push(latest);

  const prev = (stRow?.data ?? {}) as State;
  const station = evaluate(series, prev, now, fc);
  const smn = evaluateSmn((smnRows ?? []) as SmnAlert[], station.state, now);
  const ev = evaluateEventos(evs, smn.state, now);
  const alerts = [...station.alerts, ...smn.alerts, ...ev.alerts];
  const state = ev.state;
  const info = station.info;

  if (url.searchParams.has("debug")) return json({ ok: true, alerts, state, info, fc, eventos: evs.length });

  const { error: stErr } = await db.from("alert_state")
    .upsert({ id: "main", data: state, updated_at: new Date().toISOString() });
  if (stErr) return json({ ok: false, error: stErr.message }, 500);

  let results: { kind: Kind; sent: number }[] = [];
  if (alerts.length) {
    const { data: subs } = await db.from("push_subscriptions").select("*");
    results = await Promise.all(alerts.map(async (a) => {
      const to = ((subs ?? []) as Sub[]).filter((s) => s.prefs?.[a.kind] !== false);
      const sent = to.length ? await send(db, to, a) : 0;
      await db.from("alert_log").insert({ kind: a.kind, title: a.title, body: a.body, sent });
      return { kind: a.kind, sent };
    }));
  }
  return json({ ok: true, results, info });
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
