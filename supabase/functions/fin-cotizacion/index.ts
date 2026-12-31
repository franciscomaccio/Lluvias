// Cotización del dólar y el euro del Banco Nación (billetes, compra y venta) para el sitio de
// finanzas. El navegador no puede leer bna.com.ar directamente, por eso pasa por acá.
// No lee ni escribe la base: solo devuelve valores públicos.
import { type Cotizacion, leerBna } from "./bna.ts";

const PAGINA = "https://www.bna.com.ar/Personas";
const VALE = 5 * 60_000; // se guarda 5 minutos para no consultar al banco de más
const CORS = {
  "Access-Control-Allow-Origin": "https://4h0rr05.pages.dev",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (x: unknown, status = 200) =>
  new Response(JSON.stringify(x), { status, headers: { ...CORS, "Content-Type": "application/json" } });

let guardada: { cuando: number; valor: Cotizacion } | null = null;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    if (!guardada || Date.now() - guardada.cuando > VALE) {
      const r = await fetch(PAGINA, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`BNA HTTP ${r.status}`);
      guardada = { cuando: Date.now(), valor: leerBna(await r.text()) };
    }
    return json(guardada.valor);
  } catch (e) {
    console.error(e);
    return json({ error: "No se pudo leer la cotización del BNA" }, 502);
  }
});
