package ar.garuafinito.reloj;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/** Trae la última lectura de la estación desde Supabase y la guarda en el reloj. */
final class Datos {
    // Las mismas credenciales públicas (anon) que usa la web en config.js.
    static final String SUPABASE_URL = "https://boquitxppvmiiwricnvz.supabase.co";
    static final String ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU";
    /** La web, marcada para saber que se abrió desde el reloj. */
    static final String WEB = "https://chaparron.pages.dev/?desde=reloj";

    private static final String PREFS = "datos";
    private static final String CLAVE = "ultima";

    private Datos() {}

    /** Baja lo último y el mín/máx de hoy. Devuelve el JSON guardado. */
    static JSONObject actualizar(Context ctx) throws Exception {
        String cols = "select=observed_at,temp_c,feels_like_c,humidity,wind_kmh,gust_kmh,wind_dir,rain_daily_mm,rain_rate_mmh,uvi,pressure_hpa";
        // Lo último al minuto; si falla, la última del historial (cada 10 min).
        JSONArray ultima;
        try {
            ultima = get("station_latest?" + cols + "&id=eq.1");
        } catch (Exception e) {
            ultima = new JSONArray();
        }
        if (ultima.length() == 0) ultima = get("station_readings?" + cols + "&order=observed_at.desc&limit=1");
        if (ultima.length() == 0) throw new Exception("sin lecturas");
        JSONObject r = ultima.getJSONObject(0);

        // Desde la medianoche local (Córdoba).
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("America/Argentina/Cordoba"));
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US);
        iso.setTimeZone(c.getTimeZone());
        String desde = URLEncoder.encode(iso.format(c.getTime()), "UTF-8");
        JSONArray hoy = get("station_readings?select=temp_c&observed_at=gte." + desde + "&limit=400");
        double max = Double.NaN, min = Double.NaN;
        for (int i = 0; i < hoy.length(); i++) {
            JSONObject h = hoy.getJSONObject(i);
            if (h.isNull("temp_c")) continue;
            double t = h.getDouble("temp_c");
            if (Double.isNaN(max) || t > max) max = t;
            if (Double.isNaN(min) || t < min) min = t;
        }
        if (!Double.isNaN(max)) { r.put("max_c", max); r.put("min_c", min); }
        // Máxima pronosticada para hoy (Open-Meteo, lo mismo que usa la web). Si falla, queda la anterior del día.
        SimpleDateFormat fd = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        fd.setTimeZone(c.getTimeZone());
        String dia = fd.format(c.getTime());
        JSONObject antes = guardadoCasa(ctx);
        try {
            JSONObject p = getJson("https://api.open-meteo.com/v1/forecast?latitude=-31.46&longitude=-64.36"
                    + "&daily=temperature_2m_max&hourly=precipitation_probability&forecast_hours=12"
                    + "&timezone=America%2FArgentina%2FCordoba&forecast_days=1");
            r.put("pron_max_c", p.getJSONObject("daily").getJSONArray("temperature_2m_max").getDouble(0));
            r.put("pron_dia", dia);
            JSONArray pp = p.getJSONObject("hourly").getJSONArray("precipitation_probability");
            double mx = 0;
            for (int i = 0; i < pp.length(); i++) if (!pp.isNull(i)) mx = Math.max(mx, pp.getDouble(i));
            r.put("pron_lluvia12", mx);
        } catch (Exception e) {
            if (antes != null && dia.equals(antes.optString("pron_dia")) && antes.has("pron_max_c")) {
                r.put("pron_max_c", antes.optDouble("pron_max_c"));
                r.put("pron_dia", dia);
            }
        }
        r.put("bajado", System.currentTimeMillis());

        prefs(ctx).edit().putString(CLAVE, r.toString()).apply();
        return r;
    }

    /** Lo que muestran las esferas: el clima de viaje si estás lejos de casa, si no la estación. */
    static JSONObject guardado(Context ctx) {
        JSONObject v = Viaje.guardado(ctx);
        return v != null ? v : guardadoCasa(ctx);
    }

    /** Lo último de la estación de casa, o null si todavía no hay nada. */
    static JSONObject guardadoCasa(Context ctx) {
        String s = prefs(ctx).getString(CLAVE, null);
        if (s == null) return null;
        try { return new JSONObject(s); } catch (Exception e) { return null; }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static JSONObject getJson(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(15000);
        try {
            if (con.getResponseCode() != 200) throw new Exception("HTTP " + con.getResponseCode());
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                return new JSONObject(out.toString("UTF-8"));
            }
        } finally {
            con.disconnect();
        }
    }

    static JSONArray get(String ruta) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(SUPABASE_URL + "/rest/v1/" + ruta).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(15000);
        con.setRequestProperty("apikey", ANON_KEY);
        con.setRequestProperty("Authorization", "Bearer " + ANON_KEY);
        con.setRequestProperty("Accept", "application/json");
        try {
            int code = con.getResponseCode();
            if (code != 200) throw new Exception("HTTP " + code);
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                return new JSONArray(out.toString("UTF-8"));
            }
        } finally {
            con.disconnect();
        }
    }
}
