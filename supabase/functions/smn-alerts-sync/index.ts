// Alertas oficiales del Servicio Meteorológico Nacional (SMN) para Córdoba.
// Lee el feed CAP público del SMN (RSS con un XML CAP 1.2 por aviso), se queda con
// los avisos que tocan la provincia de Córdoba y los guarda en smn_alerts.
// La llama pg_cron cada 10 minutos. El feed solo lista avisos vigentes, así que cada
// corrida reemplaza la tabla entera (si el feed falla, no se toca nada).
//
// ?debug: muestra lo que leyó y lo que guardaría, sin escribir.
import { createClient } from "jsr:@supabase/supabase-js@2";

const FEED = "https://ssl.smn.gob.ar/CAP/AR.php";
// Estación de Fran: Tejas del Sur 3 (Malagueño).
const HOME = { lat: -31.438, lon: -64.312 };
// Rectángulo de la provincia de Córdoba (con un poco de margen).
const CBA = { latMin: -35.1, latMax: -29.4, lonMin: -65.9, lonMax: -61.7 };
// Sin "Mozilla" en el User-Agent: desde dic-2026 el SMN a veces devuelve una página HTML
// (para navegadores) en lugar del RSS. Se pide XML explícitamente.
const UA = {
  "User-Agent": "climatejas/1.1 (+https://climatejas.pages.dev)",
  "Accept": "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.1",
};

type Area = { desc: string; polygons: [number, number][][] };
type Row = {
  id: string; event: string; level: string | null; severity: string | null; urgency: string | null;
  headline: string | null; description: string | null; instruction: string | null;
  onset: string | null; expires: string | null; sent: string | null;
  areas: string; local: boolean; link: string | null;
  polygons: [number, number][][]; // [lat, lon] redondeados, solo los que tocan Córdoba
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const debug = url.searchParams.has("debug");
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const status = async (ok: boolean, error: string | null, count = 0) => {
    if (!debug) await db.from("smn_sync").upsert({ id: 1, checked_at: new Date().toISOString(), ok, error, count });
  };

  let feed: string;
  let items: { title: string | null; link: string | null; guid: string | null; pubDate: string | null }[];
  try {
    const res = await fetch(FEED, { headers: UA });
    feed = await res.text();
    if (!res.ok) throw new Error(`feed HTTP ${res.status}: ${feed.slice(0, 200)}`);
    if (/<rss/i.test(feed)) {
      items = blocks(feed, "item").map((it) => ({
        title: text(it, "title"), link: text(it, "link"), guid: text(it, "guid"), pubDate: text(it, "pubDate"),
      }));
    } else {
      // Página HTML: se sacan de ahí los enlaces a los XML CAP.
      const links = [...new Set([...feed.matchAll(/href\s*=\s*["']([^"']+\.xml)["']/gi)]
        .map((m) => new URL(decode(m[1]), FEED).href))];
      if (!links.length) throw new Error(`feed sin RSS ni enlaces XML: ${feed.slice(0, 200)}`);
      items = links.map((link) => ({ title: null, link, guid: null, pubDate: null }));
    }
  } catch (e) {
    await status(false, String(e));
    return json({ ok: false, error: String(e) }, 502);
  }

  const rows: Row[] = [];
  const report: unknown[] = [];
  for (const it of items) {
    if (!it.link) continue;
    try {
      const res = await fetch(it.link, { headers: UA });
      const xml = await res.text();
      if (!res.ok) { report.push({ link: it.link, error: `HTTP ${res.status}` }); continue; }
      const parsed = parseCap(xml, it.link, it.guid || it.title || "");
      report.push(debug ? { item: it, parsed, xml: xml.slice(0, 3000) } : { link: it.link, n: parsed.length });
      rows.push(...parsed);
    } catch (e) {
      report.push({ link: it.link, error: String(e) });
    }
  }

  // Un mismo aviso puede venir repetido: varias zonas con el mismo id, y además el SMN
  // publica la misma alerta en varios archivos del feed (Llanura, Patagonia, Cordillera...)
  // con ids distintos. Se juntan las que son iguales: mismo fenómeno, nivel, vencimiento y
  // texto, con inicio a menos de 30 minutos.
  const merged: Row[] = [];
  for (const r of rows) {
    const prev = merged.find((m) => m.id === r.id || sameAlert(m, r));
    if (!prev) { merged.push(r); continue; }
    prev.local ||= r.local;
    for (const a of r.areas.split("; ")) if (a && !prev.areas.split("; ").includes(a)) prev.areas = prev.areas ? prev.areas + "; " + a : a;
    const have = new Set(prev.polygons.map((p) => JSON.stringify(p)));
    for (const p of r.polygons) if (!have.has(JSON.stringify(p))) { prev.polygons.push(p); have.add(JSON.stringify(p)); }
  }
  const now = Date.now();
  const current = merged.filter((r) => !r.expires || Date.parse(r.expires) > now);

  if (debug) return json({ ok: true, items: items.length, guardaria: current, report, feed: feed.slice(0, 3000) });

  const { error: delErr } = await db.from("smn_alerts").delete().neq("id", "");
  if (delErr) { await status(false, delErr.message); return json({ ok: false, error: delErr.message }, 500); }
  if (current.length) {
    const { error } = await db.from("smn_alerts").insert(current);
    if (error) { await status(false, error.message); return json({ ok: false, error: error.message }, 500); }
  }
  await status(true, null, current.length);
  return json({ ok: true, items: items.length, cordoba: current.length, report });
});

function sameAlert(a: Row, b: Row): boolean {
  const near = (x: string | null, y: string | null, ms: number) =>
    x === y || (!!x && !!y && Math.abs(Date.parse(x) - Date.parse(y)) <= ms);
  return a.event.toLowerCase() === b.event.toLowerCase() && a.level === b.level &&
    near(a.expires, b.expires, 60e3) && near(a.onset, b.onset, 30 * 60e3) &&
    (a.description || "") === (b.description || "") && (a.instruction || "") === (b.instruction || "");
}

// ---------- CAP ----------
function parseCap(xml: string, link: string, fallbackId: string): Row[] {
  const msgType = text(xml, "msgType");
  if (/cancel/i.test(msgType || "")) return [];
  const id0 = text(xml, "identifier") || fallbackId || link;
  const sent = text(xml, "sent");
  const infos = blocks(xml, "info");
  // Si hay varios idiomas, preferimos español.
  const es = infos.filter((i) => /^es/i.test(text(i, "language") || "es"));
  const out: Row[] = [];
  (es.length ? es : infos).forEach((info, n) => {
    const params: Record<string, string> = {};
    for (const p of blocks(info, "parameter")) params[(text(p, "valueName") || "").toLowerCase()] = text(p, "value") || "";
    const areas: Area[] = blocks(info, "area").map((a) => ({
      desc: text(a, "areaDesc") || "",
      polygons: blocks(a, "polygon", true).map(parsePolygon).filter((p) => p.length >= 3),
    }));
    const inCba = areas.filter((a) => touchesCordoba(a));
    if (!inCba.length) return;
    const local = inCba.some((a) => a.polygons.length
      ? a.polygons.some((p) => inside(HOME, p))
      : /santa mar[ií]a|malague|capital/i.test(a.desc));
    const event = text(info, "event") || "Aviso";
    const all = [event, text(info, "headline"), JSON.stringify(params)].join(" ");
    out.push({
      id: `${id0}#${n}`,
      event: clean(event) ?? event,
      level: level(all, text(info, "severity")),
      severity: text(info, "severity"),
      urgency: text(info, "urgency"),
      headline: clean(text(info, "headline")),
      description: clean(text(info, "description")),
      instruction: clean(text(info, "instruction")),
      onset: iso(text(info, "onset") || text(info, "effective")),
      expires: iso(text(info, "expires")),
      sent: iso(sent),
      areas: [...new Set(inCba.map((a) => clean(a.desc)).filter(Boolean))].join("; "),
      local,
      link,
      polygons: inCba.flatMap((a) => a.polygons.filter(polyInCba))
        .map((p) => p.map(([la, lo]) => [Math.round(la * 1000) / 1000, Math.round(lo * 1000) / 1000] as [number, number])),
    });
  });
  return out;
}

// SMN usa colores (amarillo, naranja, rojo). Si no vienen, se deduce de la severidad CAP.
function level(s: string, severity: string | null): string | null {
  const t = s.toLowerCase();
  if (/\brojo|\bred\b/.test(t)) return "rojo";
  if (/naranja|orange/.test(t)) return "naranja";
  if (/amarill|yellow/.test(t)) return "amarillo";
  switch ((severity || "").toLowerCase()) {
    case "extreme": return "rojo";
    case "severe": return "naranja";
    case "moderate": case "minor": return "amarillo";
  }
  return null;
}

function polyInCba(p: [number, number][]): boolean {
  return inside(HOME, p) || p.some(([lat, lon]) =>
    lat >= CBA.latMin && lat <= CBA.latMax && lon >= CBA.lonMin && lon <= CBA.lonMax);
}
function touchesCordoba(a: Area): boolean {
  return /c[oó]rdoba/i.test(a.desc) || a.polygons.some(polyInCba);
}

// CAP: "lat,lon lat,lon ..."
function parsePolygon(s: string): [number, number][] {
  return s.trim().split(/\s+/).map((pt) => pt.split(",").map(Number) as [number, number])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
}
function inside(pt: { lat: number; lon: number }, poly: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > pt.lat) !== (yj > pt.lat) && pt.lon < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// ---------- XML mínimo (sin dependencias; CAP y RSS son simples) ----------
function blocks(xml: string, tag: string, inner = false): string[] {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, "gi");
  return [...xml.matchAll(re)].map((m) => inner ? decode(m[1]) : m[1]);
}
function text(xml: string, tag: string): string | null {
  const b = blocks(xml, tag);
  return b.length ? decode(b[0]).trim() : null;
}
// El SMN a veces manda las entidades escapadas dos veces (&amp;#xE1;) y en hexadecimal
// (&#xE1;): se decodifica hasta que no cambie más.
const NAMED: Record<string, string> = {
  lt: "<", gt: ">", quot: '"', apos: "'", amp: "&", nbsp: " ",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", Uuml: "Ü",
  ordm: "º", ordf: "ª", deg: "°", iquest: "¿", iexcl: "¡", laquo: "«", raquo: "»",
  ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};
function entities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
  });
}
function decode(s: string): string {
  let out = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  for (let i = 0; i < 3; i++) {
    const next = entities(out);
    if (next === out) break;
    out = next;
  }
  return out;
}
function clean(s: string | null): string | null {
  if (!s) return s;
  return s.replace(/<(br|\/p|\/li)\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}
function iso(s: string | null): string | null {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };
function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b, null, 1), { status, headers: { "Content-Type": "application/json", ...CORS } });
}
