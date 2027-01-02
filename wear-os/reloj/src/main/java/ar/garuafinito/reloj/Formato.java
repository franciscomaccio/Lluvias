package ar.garuafinito.reloj;

import org.json.JSONObject;

import java.util.Locale;

/** Cómo se muestran los números (igual que la web: coma decimal, rumbos en castellano). */
final class Formato {
    private static final String[] RUMBOS = {"N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
            "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"};

    private Formato() {}

    static double num(JSONObject d, String k) {
        if (d == null || d.isNull(k)) return Double.NaN;
        return d.optDouble(k, Double.NaN);
    }

    static String fmt(double x, int dec) {
        if (Double.isNaN(x)) return "—";
        String s = String.format(Locale.US, "%." + dec + "f", x).replace('.', ',');
        if (s.equals("-0") || s.equals("-0,0")) s = s.substring(1);
        return s;
    }

    static String rumbo(double g) {
        if (Double.isNaN(g)) return "";
        return RUMBOS[(int) Math.round((((g % 360) + 360) % 360) / 22.5) % 16];
    }

    static String temp(JSONObject d) { return fmt(num(d, "temp_c"), 1) + "°"; }

    static String st(JSONObject d) { return "ST " + fmt(num(d, "feels_like_c"), 0) + "°"; }

    static String lluvia(JSONObject d) {
        double mm = num(d, "rain_daily_mm");
        return fmt(Double.isNaN(mm) ? 0 : mm, mm >= 100 ? 0 : 1);
    }

    static String humedad(JSONObject d) { return fmt(num(d, "humidity"), 0) + "%"; }

    static String viento(JSONObject d) {
        String r = rumbo(num(d, "wind_dir"));
        return fmt(num(d, "wind_kmh"), 0) + " km/h" + (r.isEmpty() ? "" : " " + r);
    }

    /** Milisegundos de la lectura (observed_at), o 0 si no se entiende. */
    static long momento(JSONObject d) {
        if (d == null) return 0;
        try {
            return java.time.OffsetDateTime.parse(d.optString("observed_at")).toInstant().toEpochMilli();
        } catch (Exception e) {
            return d.optLong("bajado", 0);
        }
    }

    static String hace(JSONObject d) {
        long t = momento(d);
        if (t == 0) return "";
        long min = Math.max(0, (System.currentTimeMillis() - t) / 60000);
        if (min < 1) return "Actualizado recién";
        if (min < 60) return "Actualizado hace " + min + " min";
        long h = min / 60;
        if (h < 48) return "Actualizado hace " + h + " h";
        return "Actualizado hace " + (h / 24) + " días";
    }

    /** Datos de muestra para las vistas previas. */
    static JSONObject ejemplo() {
        try {
            return new JSONObject("{\"observed_at\":null,\"temp_c\":24.8,\"feels_like_c\":25.2,"
                    + "\"humidity\":58,\"wind_kmh\":12,\"wind_dir\":225,\"rain_daily_mm\":3.2,"
                    + "\"max_c\":29.1,\"pron_max_c\":31,\"pron_lluvia12\":20,\"min_c\":16.4,\"uvi\":7,\"pressure_hpa\":1013}");
        } catch (Exception e) {
            return new JSONObject();
        }
    }
}
