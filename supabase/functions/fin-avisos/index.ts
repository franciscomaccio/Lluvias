// Avisos al celular del sitio de finanzas (Web Push). La llama pg_cron todos los días a las 9.
//
// POST {}: manda el aviso del día, una sola vez, si hay algo que avisar (ver aviso.ts).
// POST {"clave": true}: devuelve la clave pública para suscribir un dispositivo.
// POST {"prueba": "<endpoint>"} con la sesión del dueño: manda un aviso de prueba a ese dispositivo.
//
// La anon key es pública, así que cualquiera puede llamarla: por eso no devuelve nada de lo que lee.
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { armarAviso, type Datos, mesesDe } from "./aviso.ts";

const SITIO = "https://4h0rr05.pages.dev";
const DESDE_LAS = 8; // antes de esta hora de Argentina no se avisa
const CORS = {
  "Access-Control-Allow-Origin": SITIO,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (x: unknown, status = 200) =>
  new Response(JSON.stringify(x), { status, headers: { ...CORS, "Content-Type": "application/json" } });
type Sub = { endpoint: string; p256dh: string; auth: string };

// Las claves VAPID se crean la primera vez y quedan en fin_avisos_estado, que solo lee la service role.
let servidor: { app: webpush.ApplicationServer; clave: string } | null = null;
async function preparar(db: SupabaseClient) {
  if (servidor) return servidor;
  const leer = async () => {
    const { data, error } = await db.from("fin_avisos_estado").select("valor").eq("id", "vapid").maybeSingle();
    if (error) throw error;
    return data?.valor;
  };
  let guardadas = await leer();
  if (!guardadas) {
    const nuevas = await webpush.generateVapidKeys({ extractable: true });
    await db.from("fin_avisos_estado").upsert({ id: "vapid", valor: await webpush.exportVapidKeys(nuevas) },
      { onConflict: "id", ignoreDuplicates: true });
    guardadas = await leer(); // por si otra ejecución las creó al mismo tiempo
  }
  const vapidKeys = await webpush.importVapidKeys(guardadas, { extractable: false });
  servidor = {
    clave: await webpush.exportApplicationServerKey(vapidKeys),
    app: await webpush.ApplicationServer.new({ contactInformation: SITIO, vapidKeys }),
  };
  return servidor;
}

async function mandar(db: SupabaseClient, subs: Sub[], aviso: { title: string; body: string }, tag: string) {
  const { app } = await preparar(db);
  let bien = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await app.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(JSON.stringify({ ...aviso, tag }), { ttl: 12 * 3600, urgency: webpush.Urgency.High, topic: tag });
      bien++;
    } catch (e) {
      const status = (e as { response?: Response }).response?.status;
      // 404/410: el dispositivo ya no está suscripto.
      if (status === 404 || status === 410) await db.from("fin_suscripciones").delete().eq("endpoint", s.endpoint);
      else console.error("push", status ?? String(e));
    }
  }));
  return bien;
}

async function esDueno(db: SupabaseClient, req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  const { data } = await db.auth.getUser(token);
  if (!data?.user) return false;
  const { data: dueno } = await db.from("fin_dueno").select("user_id").eq("user_id", data.user.id).maybeSingle();
  return !!dueno;
}

async function leerDatos(db: SupabaseClient, hoy: string): Promise<Datos> {
  const meses = mesesDe(hoy);
  const filas = async (consulta: PromiseLike<{ data: unknown; error: unknown }>) => {
    const { data, error } = await consulta;
    if (error) throw error;
    return data as never[];
  };
  const [items, montos, tarjetas, consumos, consumoMontos, pagos, feriados] = await Promise.all([
    filas(db.from("fin_items").select("id,nombre,tipo,de_a_poco,vence_dia").order("orden")),
    filas(db.from("fin_montos").select("item_id,mes,monto,hecho").in("mes", meses)),
    filas(db.from("fin_tarjetas").select("id,nombre,vence_dia").order("orden")),
    filas(db.from("fin_consumos").select("id,tarjeta_id")),
    filas(db.from("fin_consumo_montos").select("consumo_id,mes,monto").in("mes", meses)),
    filas(db.from("fin_tarjeta_pagos").select("tarjeta_id,mes").in("mes", meses)),
    filas(db.from("fin_feriados").select("fecha")),
  ]);
  return { items, montos, tarjetas, consumos, consumoMontos, pagos, feriados };
}

async function avisoDelDia(db: SupabaseClient) {
  const [hoy, hora] = new Date(Date.now() - 3 * 3600_000).toISOString().split("T"); // Argentina, UTC-3
  if (Number(hora.slice(0, 2)) < DESDE_LAS) return;
  const { data: subs, error } = await db.from("fin_suscripciones").select("endpoint,p256dh,auth");
  if (error) throw error;
  if (!subs.length) return;
  const aviso = armarAviso(hoy, await leerDatos(db, hoy));
  if (!aviso) return;
  // Reserva el día: si ya se avisó, la clave repetida lo corta acá.
  const id = "aviso-" + hoy;
  const { error: repetido } = await db.from("fin_avisos_estado").insert({ id });
  if (repetido) {
    if (repetido.code === "23505") return;
    throw repetido;
  }
  let bien = 0;
  try {
    bien = await mandar(db, subs, aviso, "dia");
  } finally {
    if (!bien) await db.from("fin_avisos_estado").delete().eq("id", id); // para que reintente
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const pedido = await req.json().catch(() => ({}));
    if (pedido.clave) return json({ clave: (await preparar(db)).clave });
    if (pedido.prueba) {
      if (!await esDueno(db, req)) return json({ error: "Sin acceso" }, 403);
      const { data } = await db.from("fin_suscripciones").select("endpoint,p256dh,auth").eq("endpoint", String(pedido.prueba));
      const bien = await mandar(db, data ?? [], { title: "4h0rr05", body: "Los avisos funcionan en este dispositivo." }, "prueba");
      return json({ ok: bien > 0 });
    }
    await avisoDelDia(db);
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: "No se pudo" }, 500);
  }
});
