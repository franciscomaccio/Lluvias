// Garua finito: widget de iPhone para la app Scriptable (gratis en la App Store).
// Muestra la estación en vivo (temperatura, humedad, viento y lluvia de hoy).
// Tamaños: chico y mediano. Al tocarlo abre https://garuafinito.pages.dev
// Instrucciones: https://github.com/franciscomaccio/Lluvias/tree/master/ios-widget

// Las mismas credenciales públicas (anon) que usan la web y el widget de Android.
const SUPABASE_URL = "https://boquitxppvmiiwricnvz.supabase.co";
const ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU";
const WEB = "https://garuafinito.pages.dev/?desde=widget-ios";
const TITULO = "GARUA FINITO";
const VIEJO_MS = 30 * 60 * 1000;

// Mismos colores que el widget de Android.
const C = {
  arriba: new Color("#12324A"),
  abajo: new Color("#0C1820"),
  ink: new Color("#F2F6F8"),
  soft: new Color("#9FB4C3"),
  faint: new Color("#5F7788"),
  accent: new Color("#7CC4EC"),
  live: new Color("#4FD18B"),
  pastilla: new Color("#FFFFFF", 0.05),
};
const RUMBOS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];

async function get(ruta) {
  const r = new Request(SUPABASE_URL + "/rest/v1/" + ruta);
  r.headers = { apikey: ANON_KEY, Authorization: "Bearer " + ANON_KEY, Accept: "application/json" };
  r.timeoutInterval = 15;
  const j = await r.loadJSON();
  if (!Array.isArray(j)) throw new Error("respuesta rara");
  return j;
}

// Medianoche de hoy en Córdoba (UTC-3, sin horario de verano).
function medianocheCordoba() {
  const ahora = new Date(Date.now() - 3 * 3600 * 1000);
  const y = ahora.getUTCFullYear(), m = ahora.getUTCMonth(), d = ahora.getUTCDate();
  return new Date(Date.UTC(y, m, d, 3, 0, 0)).toISOString();
}

// Guarda lo último en el iPhone para mostrarlo si un día no hay internet.
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.cacheDirectory(), "garua-widget.json");

async function datos() {
  const cols = "select=observed_at,temp_c,feels_like_c,humidity,wind_kmh,gust_kmh,wind_dir,rain_daily_mm,rain_rate_mmh";
  try {
    let ultima = [];
    try { ultima = await get("station_latest?" + cols + "&id=eq.1"); } catch (e) {}
    if (!ultima.length) ultima = await get("station_readings?" + cols + "&order=observed_at.desc&limit=1");
    if (!ultima.length) throw new Error("sin lecturas");
    const d = ultima[0];
    try {
      const hoy = await get("station_readings?select=temp_c&observed_at=gte." +
        encodeURIComponent(medianocheCordoba()) + "&limit=400");
      const ts = hoy.map(h => h.temp_c).filter(t => t != null);
      if (d.temp_c != null) ts.push(d.temp_c);
      if (ts.length) { d.max_c = Math.max(...ts); d.min_c = Math.min(...ts); }
    } catch (e) {}
    fm.writeString(CACHE, JSON.stringify(d));
    return d;
  } catch (e) {
    if (fm.fileExists(CACHE)) return JSON.parse(fm.readString(CACHE));
    return null;
  }
}

function fmt(x, dec) {
  if (x == null || isNaN(x)) return "—";
  let s = Number(x).toFixed(dec).replace(".", ",");
  if (s === "-0" || s === "-0,0") s = s.slice(1);
  return s;
}
function rumbo(g) { return RUMBOS[Math.round((((g % 360) + 360) % 360) / 22.5) % 16]; }
function hora(iso) {
  const t = new Date(iso);
  if (isNaN(t)) return "—";
  const df = new DateFormatter();
  df.dateFormat = "HH:mm";
  return df.string(t);
}

function texto(stack, s, size, color, serif) {
  const t = stack.addText(s);
  t.font = serif ? new Font("Georgia", size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function fondo(w) {
  const g = new LinearGradient();
  g.colors = [C.arriba, C.abajo];
  g.locations = [0, 1];
  w.backgroundGradient = g;
}

function chico(d) {
  const w = new ListWidget();
  fondo(w);
  w.setPadding(10, 10, 10, 10);
  w.addSpacer();
  const fila = w.addStack();
  fila.addSpacer();
  texto(fila, d ? fmt(d.temp_c, 1) + "°" : "—", 36, C.ink, true);
  fila.addSpacer();
  w.addSpacer(4);
  const r = w.addStack();
  r.addSpacer();
  texto(r, d ? fmt(d.humidity, 0) + " % · " + fmt(d.rain_daily_mm, 1) + " mm" : "Sin datos", 12, C.soft);
  r.addSpacer();
  if (d && d.observed_at) {
    w.addSpacer(4);
    const h = w.addStack();
    h.addSpacer();
    texto(h, hora(d.observed_at), 10, C.faint);
    h.addSpacer();
  }
  w.addSpacer();
  return w;
}

function pastilla(fila, titulo, valor, colorTitulo) {
  // Pastilla horizontal con un spacer adentro para que las tres repartan el ancho.
  const p = fila.addStack();
  p.backgroundColor = C.pastilla;
  p.cornerRadius = 12;
  p.setPadding(6, 9, 6, 6);
  const col = p.addStack();
  col.layoutVertically();
  texto(col, titulo, 10, colorTitulo || C.faint);
  texto(col, valor, 14, C.ink);
  p.addSpacer();
  return p;
}

function mediano(d) {
  const w = new ListWidget();
  fondo(w);
  w.setPadding(14, 14, 14, 14);

  // Encabezado: punto verde si el dato es fresco, título y hora.
  const top = w.addStack();
  top.centerAlignContent();
  const fresco = d && Date.now() - new Date(d.observed_at).getTime() < VIEJO_MS;
  if (fresco) {
    const p = top.addText("●");
    p.font = Font.systemFont(8);
    p.textColor = C.live;
    top.addSpacer(6);
  }
  const ti = texto(top, TITULO, 11, C.soft);
  top.addSpacer();
  texto(top, d ? hora(d.observed_at) : "—", 11, C.faint);

  w.addSpacer();

  // Temperatura grande + sensación y máx/mín.
  const mid = w.addStack();
  mid.centerAlignContent();
  texto(mid, d ? fmt(d.temp_c, 1) + "°" : "—", 44, C.ink, true);
  mid.addSpacer(14);
  const col = mid.addStack();
  col.layoutVertically();
  if (d && d.feels_like_c != null) texto(col, "Sensación " + fmt(d.feels_like_c, 0) + "°", 13, C.soft);
  if (d && d.max_c != null) texto(col, "Máx " + fmt(d.max_c, 0) + "° · Mín " + fmt(d.min_c, 0) + "°", 12, C.faint);
  if (!d) texto(col, "Sin conexión", 13, C.soft);
  mid.addSpacer();

  w.addSpacer();

  // Pastillas: humedad, viento, lluvia.
  const fila = w.addStack();
  let viento = "—";
  if (d) {
    viento = fmt(d.wind_kmh, 0) + " km/h";
    if (d.wind_dir != null && (d.wind_kmh || 0) >= 1) viento += " " + rumbo(d.wind_dir);
  }
  const tasa = d ? d.rain_rate_mmh || 0 : 0;
  const llueve = tasa > 0;
  pastilla(fila, "Humedad", d ? fmt(d.humidity, 0) + " %" : "—");
  fila.addSpacer(6);
  pastilla(fila, "Viento", viento);
  fila.addSpacer(6);
  pastilla(fila, llueve ? "Lloviendo " + fmt(tasa, 1) + " mm/h" : "Lluvia hoy",
    d ? fmt(d.rain_daily_mm, 1) + " mm" : "—", llueve ? C.accent : C.faint);
  return w;
}

const d = await datos();
const familia = config.widgetFamily || "medium";
const w = familia === "small" ? chico(d) : mediano(d);
w.url = WEB;
// iOS decide cuándo refresca; le pedimos cada ~10 minutos.
w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);

if (config.runsInWidget) {
  Script.setWidget(w);
} else if (familia === "small") {
  await w.presentSmall();
} else {
  await w.presentMedium();
}
Script.complete();
