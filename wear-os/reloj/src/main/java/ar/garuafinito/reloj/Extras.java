package ar.garuafinito.reloj;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Lo que necesita la esfera Pluviómetro además de la última lectura: última lluvia,
 * récord del año, cuándo paró de llover, alertas del SMN y el evento del día.
 * Cada consulta puede fallar sola sin romper el resto.
 */
final class Extras {
    static final TimeZone TZ = TimeZone.getTimeZone("America/Argentina/Cordoba");
    private static final String PREFS = "extras";

    private Extras() {}

    static String hoy() { return dia(System.currentTimeMillis()); }

    static String dia(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TZ);
        return f.format(new Date(ms));
    }

    static void actualizar(Context ctx) {
        JSONObject e = guardado(ctx);
        String hoy = hoy();
        try {
            JSONArray a = Datos.get("station_daily?select=day,rain_mm&rain_mm=gt.0&day=lt." + hoy + "&order=day.desc&limit=1");
            if (a.length() > 0) { e.put("ult_dia", a.getJSONObject(0).getString("day")); e.put("ult_mm", a.getJSONObject(0).getDouble("rain_mm")); }
        } catch (Exception ignored) { }
        try {
            JSONArray a = Datos.get("station_daily?select=rain_mm&day=gte." + hoy.substring(0, 4) + "-01-01&day=lt." + hoy + "&order=rain_mm.desc.nullslast&limit=1");
            e.put("record_mm", a.length() > 0 ? a.getJSONObject(0).optDouble("rain_mm", 0) : 0);
        } catch (Exception ignored) { }
        try {
            JSONArray a = Datos.get("station_readings?select=observed_at&rain_rate_mmh=gt.0&order=observed_at.desc&limit=1");
            if (a.length() > 0) e.put("ult_lloviendo", a.getJSONObject(0).getString("observed_at"));
        } catch (Exception ignored) { }
        try {
            JSONArray a = Datos.get("smn_alerts?select=event,level,onset,expires&local=is.true");
            String tormenta = "", desde = "", hasta = "";
            long ahora = System.currentTimeMillis(), mejor = Long.MAX_VALUE;
            for (int i = 0; i < a.length(); i++) {
                JSONObject al = a.getJSONObject(i);
                if (!al.optString("event").toLowerCase(Locale.ROOT).contains("tormenta")) continue;
                long fin = ms(al.optString("expires"), Long.MAX_VALUE);
                if (fin <= ahora) continue;
                long ini = ms(al.optString("onset"), 0);
                // La que empieza primero (la vigente gana a las que vienen).
                if (ini < mejor) {
                    mejor = ini;
                    tormenta = al.optString("event") + "|" + al.optString("level");
                    desde = al.isNull("onset") ? "" : al.optString("onset");
                    hasta = al.isNull("expires") ? "" : al.optString("expires");
                }
            }
            e.put("smn_tormenta", tormenta);
            e.put("smn_desde", desde);
            e.put("smn_hasta", hasta);
            e.put("smn_t", System.currentTimeMillis());
        } catch (Exception ignored) { }
        // Eventos del año (los mismos del cartel de la web): una vez por día.
        if (!hoy.equals(e.optString("ev_bajado"))) {
            try {
                JSONArray a = new JSONArray(texto("https://chaparron.pages.dev/eventos/" + hoy.substring(0, 4) + ".json"));
                String titulo = "";
                for (int i = 0; i < a.length(); i++) {
                    JSONObject ev = a.getJSONObject(i);
                    if (hoy.equals(ev.optString("fecha"))) titulo = ev.optString("titulo");
                }
                e.put("ev_titulo", titulo);
                e.put("ev_dia", hoy);
                e.put("ev_bajado", hoy);
            } catch (Exception ignored) { }
        }
        prefs(ctx).edit().putString("e", e.toString()).apply();
    }

    static long ms(String iso, long def) {
        try { return java.time.OffsetDateTime.parse(iso).toInstant().toEpochMilli(); } catch (Exception x) { return def; }
    }

    static JSONObject guardado(Context ctx) {
        try { return new JSONObject(prefs(ctx).getString("e", "{}")); } catch (Exception x) { return new JSONObject(); }
    }

    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private static String texto(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(15000);
        try (InputStream in = con.getInputStream()) {
            if (con.getResponseCode() != 200) throw new Exception("HTTP " + con.getResponseCode());
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } finally {
            con.disconnect();
        }
    }
}
