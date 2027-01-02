package ar.garuafinito.reloj;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.CancellationSignal;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Clima de viaje: si el reloj está lejos de casa, baja el clima de donde está (Open-Meteo, estimado)
 * y las esferas lo usan en lugar de la estación. La tarjeta y la app siguen mostrando la casa.
 * La ubicación se redondea a 2 decimales (~1 km) antes de mandarla a cualquier servicio.
 */
final class Viaje {
    static final double LEJOS_KM = 25;
    private static final long VIGENTE = 3 * 3600000L;
    private static final String PREFS = "viaje";

    private Viaje() {}

    static boolean conPermiso(Context ctx) {
        return ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean conPermisoFondo(Context ctx) {
        return ctx.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    /** El clima de viaje vigente, o null si estás en casa (o no se sabe). */
    static JSONObject guardado(Context ctx) {
        String s = prefs(ctx).getString("datos", null);
        if (s == null) return null;
        try {
            JSONObject o = new JSONObject(s);
            if (!o.optBoolean("lejos") || System.currentTimeMillis() - o.optLong("bajado") > VIGENTE) return null;
            return o;
        } catch (Exception e) { return null; }
    }

    static void actualizar(Context ctx) {
        if (!conPermiso(ctx)) { prefs(ctx).edit().remove("datos").apply(); return; }
        Location l = ubicacion(ctx);
        if (l == null) return; // queda lo anterior mientras esté vigente
        float[] km = new float[1];
        Location.distanceBetween(Astro.LAT, Astro.LON, l.getLatitude(), l.getLongitude(), km);
        if (km[0] / 1000f < LEJOS_KM) { prefs(ctx).edit().remove("datos").apply(); return; }
        double lat = Math.round(l.getLatitude() * 100) / 100.0, lon = Math.round(l.getLongitude() * 100) / 100.0;
        try {
            JSONObject r = clima(lat, lon);
            r.put("ciudad", ciudad(ctx, lat, lon));
            r.put("lejos", true);
            r.put("bajado", System.currentTimeMillis());
            prefs(ctx).edit().putString("datos", r.toString()).apply();
        } catch (Exception ignored) { }
    }

    private static Location ubicacion(Context ctx) {
        LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return null;
        String[] prov = Build.VERSION.SDK_INT >= 31
                ? new String[]{LocationManager.FUSED_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER}
                : new String[]{LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER};
        Location mejor = null;
        try {
            for (String p : prov) {
                if (!lm.isProviderEnabled(p)) continue;
                Location x = lm.getLastKnownLocation(p);
                if (x != null && (mejor == null || x.getTime() > mejor.getTime())) mejor = x;
            }
            // Si lo último conocido tiene más de 30 minutos, pide una nueva (baja precisión, hasta 30 s).
            if (mejor == null || System.currentTimeMillis() - mejor.getTime() > 30 * 60000L) {
                for (String p : prov) {
                    if (!lm.isProviderEnabled(p)) continue;
                    final Location[] out = new Location[1];
                    CountDownLatch listo = new CountDownLatch(1);
                    CancellationSignal cancel = new CancellationSignal();
                    lm.getCurrentLocation(p, cancel, Executors.newSingleThreadExecutor(), loc -> { out[0] = loc; listo.countDown(); });
                    if (!listo.await(30, TimeUnit.SECONDS)) cancel.cancel();
                    if (out[0] != null) { mejor = out[0]; break; }
                }
            }
        } catch (SecurityException | InterruptedException ignored) { }
        return mejor;
    }

    private static JSONObject clima(double lat, double lon) throws Exception {
        JSONObject p = json("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon
                + "&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m,"
                + "wind_direction_10m,wind_gusts_10m,pressure_msl,uv_index"
                + "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum"
                + "&hourly=precipitation_probability&forecast_hours=12&timezone=auto&forecast_days=1");
        JSONObject c = p.getJSONObject("current"), d = p.getJSONObject("daily");
        JSONObject r = new JSONObject();
        r.put("temp_c", c.getDouble("temperature_2m"));
        r.put("feels_like_c", c.optDouble("apparent_temperature"));
        r.put("humidity", c.optDouble("relative_humidity_2m"));
        r.put("wind_kmh", c.optDouble("wind_speed_10m"));
        r.put("gust_kmh", c.optDouble("wind_gusts_10m"));
        r.put("wind_dir", c.optDouble("wind_direction_10m"));
        r.put("rain_rate_mmh", c.optDouble("precipitation", 0) * 4); // Open-Meteo da los últimos 15 minutos
        r.put("uvi", c.optDouble("uv_index"));
        r.put("pressure_hpa", c.optDouble("pressure_msl"));
        r.put("rain_daily_mm", d.getJSONArray("precipitation_sum").optDouble(0, 0));
        double max = d.getJSONArray("temperature_2m_max").optDouble(0), min = d.getJSONArray("temperature_2m_min").optDouble(0);
        r.put("max_c", max); r.put("min_c", min); r.put("pron_max_c", max);
        JSONArray pp = p.getJSONObject("hourly").getJSONArray("precipitation_probability");
        double mx = 0;
        for (int i = 0; i < pp.length(); i++) if (!pp.isNull(i)) mx = Math.max(mx, pp.getDouble(i));
        r.put("pron_lluvia12", mx);
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US);
        iso.setTimeZone(TimeZone.getTimeZone("America/Argentina/Cordoba"));
        r.put("observed_at", iso.format(new java.util.Date()));
        return r;
    }

    /** Nombre de la ciudad (se guarda por coordenada redondeada para no preguntar cada vez). */
    private static String ciudad(Context ctx, double lat, double lon) {
        String clave = lat + "," + lon;
        SharedPreferences sp = prefs(ctx);
        if (clave.equals(sp.getString("ciudad_clave", ""))) return sp.getString("ciudad", "");
        String nombre = "";
        try {
            if (android.location.Geocoder.isPresent()) {
                java.util.List<android.location.Address> a = new android.location.Geocoder(ctx, new Locale("es", "AR")).getFromLocation(lat, lon, 1);
                if (a != null && !a.isEmpty()) {
                    android.location.Address x = a.get(0);
                    nombre = x.getLocality() != null ? x.getLocality() : x.getSubAdminArea() != null ? x.getSubAdminArea() : x.getAdminArea();
                }
            }
        } catch (Exception ignored) { }
        if (nombre == null || nombre.isEmpty()) {
            try {
                JSONObject a = json("https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=es&lat=" + lat + "&lon=" + lon)
                        .optJSONObject("address");
                if (a != null) for (String k : new String[]{"city", "town", "village", "municipality", "county", "state"}) {
                    if (!a.optString(k).isEmpty()) { nombre = a.optString(k); break; }
                }
            } catch (Exception ignored) { }
        }
        if (nombre == null) nombre = "";
        if (!nombre.isEmpty()) sp.edit().putString("ciudad_clave", clave).putString("ciudad", nombre).apply();
        return nombre;
    }

    private static JSONObject json(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(15000);
        con.setRequestProperty("User-Agent", "Chaparron-reloj/1.0");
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

    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
}
