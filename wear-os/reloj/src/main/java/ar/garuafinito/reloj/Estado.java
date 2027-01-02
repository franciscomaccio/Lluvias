package ar.garuafinito.reloj;

import android.content.Context;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Decide qué muestra la esfera Pluviómetro. El código va a la esfera como número:
 * código*10 + detalle. 0 seco de día · 1 lluvia · 2 lluvia con ráfagas · 3 tormenta (31 = con lluvia)
 * · 4 ráfagas · 5 calor · 6 frío · 7 niebla · 8 amanecer/atardecer · 9 noche despejada (90-97 = fase de
 * la luna) · 10 día especial (101 = de noche) · 11 récord de lluvia del año (111 = lloviendo).
 */
final class Estado {
    static final double RAFAGA = 50, CALOR = 35, FRIO = 3;

    final int valor;
    final String grande, chico;
    String linea;
    /** Dato chico al lado del grande (la humedad cuando el grande es la temperatura). */
    String lado = "";
    final double mm, escala;

    private Estado(int valor, String grande, String chico, String linea, double mm, double escala) {
        this.valor = valor; this.grande = grande; this.chico = chico; this.linea = linea; this.mm = mm; this.escala = escala;
    }

    static Estado calcular(Context ctx) {
        JSONObject d = Datos.guardado(ctx), x = Extras.guardado(ctx);
        if (d != null && d.optBoolean("lejos")) {
            // De viaje: lo de la estación (última lluvia, récord, alertas de Córdoba) no aplica; el evento del día sí.
            JSONObject solo = new JSONObject();
            try { solo.put("ev_dia", x.optString("ev_dia")); solo.put("ev_titulo", x.optString("ev_titulo")); } catch (Exception ignored) { }
            x = solo;
        }
        return calcular(d, x, System.currentTimeMillis());
    }

    static Estado calcular(JSONObject d, JSONObject x, long ahora) {
        Estado e = calcular0(d, x, ahora);
        if (e != null && e.grande.endsWith("°") && !Double.isNaN(Formato.num(d, "humidity"))) e.lado = "hum " + Formato.humedad(d);
        if (e != null && d.optBoolean("lejos") && !d.optString("ciudad").isEmpty()
                && (e.linea == null || e.linea.isEmpty() || e.linea.startsWith("Última") || e.linea.startsWith("Alerta")))
            e.linea = d.optString("ciudad");
        return e;
    }

    private static Estado calcular0(JSONObject d, JSONObject x, long ahora) {
        if (d == null) return null;
        double mm = val(d, "rain_daily_mm", 0), tasa = val(d, "rain_rate_mmh", 0), rafaga = val(d, "gust_kmh", 0);
        double temp = Formato.num(d, "temp_c"), hum = val(d, "humidity", 0), viento = val(d, "wind_kmh", 0);
        // Pasada la medianoche la estación puede traer todavía el contador de ayer.
        if (!Extras.dia(Formato.momento(d)).equals(Extras.dia(ahora))) mm = 0;
        boolean llueve = tasa > 0;
        double escala = mm <= 8 ? 10 : mm <= 20 ? 25 : mm <= 45 ? 50 : 100;
        String rumbo = Formato.rumbo(Formato.num(d, "wind_dir"));
        String tempTxt = Formato.fmt(temp, 1) + "°";
        String maxmin = Double.isNaN(Formato.num(d, "max_c")) ? "" :
                "↑" + Formato.fmt(Formato.num(d, "max_c"), 0) + "° ↓" + Formato.fmt(Formato.num(d, "min_c"), 0) + "°";
        // La animación de tormenta solo mientras la alerta rige; antes, un aviso quieto en la línea de abajo.
        boolean hayAlerta = !x.optString("smn_tormenta").isEmpty() && ahora - x.optLong("smn_t") < 3 * 3600000L;
        long alDesde = Extras.ms(x.optString("smn_desde"), 0), alHasta = Extras.ms(x.optString("smn_hasta"), Long.MAX_VALUE);
        boolean tormenta = hayAlerta && ahora >= alDesde && ahora < alHasta;
        String proxima = hayAlerta && ahora < alDesde ? "Alerta SMN de tormentas: " + cuando(alDesde, ahora) : "";
        double record = x.optDouble("record_mm", Double.NaN);
        boolean esRecord = mm >= 10 && !Double.isNaN(record) && mm > record;
        long[] sol = Astro.solDelDia(ahora, Extras.TZ);
        double altSol = Astro.altSol(ahora);
        boolean deNoche = altSol < -6;
        String evento = Extras.dia(ahora).equals(x.optString("ev_dia")) ? x.optString("ev_titulo") : "";

        String lluviaTxt = Formato.fmt(mm, mm >= 100 ? 0 : 1) + " mm";
        String sub;
        if (llueve) sub = (tasa < 2.5 ? "garúa · " : tasa >= 15 ? "lloviendo fuerte · " : "lloviendo · ") + Formato.fmt(tasa, tasa < 10 ? 1 : 0) + " mm/h";
        else sub = "hoy" + parado(x, ahora);
        if (llueve && rafaga >= RAFAGA) sub += " · ráfagas de " + Formato.fmt(rafaga, 0) + " km/h";

        String linea = "";
        if (mm <= 0 && x.has("ult_dia")) {
            long dias = diasDesde(x.optString("ult_dia"), ahora);
            linea = "Última lluvia: " + (dias <= 1 ? "ayer" : "hace " + dias + " días") + " · " + Formato.fmt(x.optDouble("ult_mm"), x.optDouble("ult_mm") >= 100 ? 0 : 1) + " mm";
        }

        if (!proxima.isEmpty() && (mm <= 0 || linea.isEmpty())) linea = proxima;

        if (tormenta) {
            String[] t = x.optString("smn_tormenta").split("\\|");
            String nivel = t.length > 1 && !t[1].isEmpty() ? "alerta " + t[1].toLowerCase(Locale.ROOT) : "alerta";
            if (mm > 0) return new Estado(llueve ? 31 : 30, lluviaTxt, nivel + " SMN · " + sub, "", mm, escala);
            return new Estado(30, tempTxt, nivel + " SMN · tormentas", linea, mm, escala);
        }
        if (esRecord) return new Estado(llueve ? 111 : 110, lluviaTxt, sub, "", mm, escala);
        if (llueve) return new Estado(rafaga >= RAFAGA ? 20 : 10, lluviaTxt, sub, "", mm, escala);
        if (rafaga >= RAFAGA) return new Estado(40, Formato.fmt(rafaga, 0) + " km/h",
                "ráfagas" + (rumbo.isEmpty() ? "" : " del " + rumbo) + " · viento " + Formato.fmt(viento, 0) + " km/h", linea, mm, escala);
        String despues = mm > 0 ? lluviaTxt + " hoy" : null; // si llovió, la lluvia queda en la línea de abajo
        String lineaOtro = despues != null && proxima.isEmpty() ? "Lluvia de hoy: " + lluviaTxt : linea;
        if (temp >= CALOR) return new Estado(50, tempTxt, "calor extremo · " + Formato.st(d) + (maxmin.isEmpty() ? "" : " · " + maxmin), lineaOtro, mm, escala);
        if (temp <= FRIO) return new Estado(60, tempTxt, "frío extremo · " + Formato.st(d) + (temp <= 0 ? " · helada" : ""), lineaOtro, mm, escala);
        if (hum >= 97 && viento < 3) return new Estado(70, Formato.fmt(hum, 0) + "% hum", "niebla · " + tempTxt + " · viento " + Formato.fmt(viento, 0) + " km/h", lineaOtro, mm, escala);
        if (mm > 0) {
            // Ya paró: se ve el agua del día con su dato.
            return new Estado(0, lluviaTxt, sub, proxima.isEmpty() ? tempTxt + (maxmin.isEmpty() ? "" : "  " + maxmin) : proxima, mm, escala);
        }
        // Estrellas fugaces solo en Año Nuevo y las lluvias de estrellas; los otros días especiales dejan solo el mensaje.
        boolean fugaz = evento.startsWith("¡Feliz año") || evento.toLowerCase(Locale.ROOT).contains("lluvia de estrellas");
        if (fugaz) return new Estado(deNoche ? 101 : 100, tempTxt, evento, linea, mm, escala);
        String ev = evento;
        long margen = 20 * 60000L;
        if (sol[0] > 0 && Math.abs(ahora - sol[0]) < margen) return new Estado(80, tempTxt, ev.isEmpty() ? "amanecer " + hora(sol[0]) : ev, linea, mm, escala);
        if (sol[1] > 0 && Math.abs(ahora - sol[1]) < margen) return new Estado(80, tempTxt, ev.isEmpty() ? "atardecer " + hora(sol[1]) : ev, linea, mm, escala);
        if (deNoche && hum < 85) {
            double[] f = Astro.faseLuna(ahora);
            int fase = (int) Math.round(f[2] / 45.0) % 8;
            return new Estado(90 + fase, tempTxt, ev.isEmpty() ? "noche despejada · luna " + Math.round(f[0] * 100) + "%" : ev, linea, mm, escala);
        }
        String datos = (maxmin.isEmpty() ? "" : maxmin + " · ") + "viento " + Formato.viento(d);
        return new Estado(0, tempTxt, ev.isEmpty() ? datos : ev, linea, mm, escala);
    }

    private static double val(JSONObject d, String k, double def) {
        double v = Formato.num(d, k);
        return Double.isNaN(v) ? def : v;
    }

    private static String parado(JSONObject x, long ahora) {
        try {
            long t = java.time.OffsetDateTime.parse(x.optString("ult_lloviendo")).toInstant().toEpochMilli();
            long min = (ahora - t) / 60000;
            if (min < 0 || min > 24 * 60) return "";
            return min < 60 ? " · paró hace " + Math.max(min, 10) + " min" : " · paró hace " + (min / 60) + " h";
        } catch (Exception e) {
            return "";
        }
    }

    private static long diasDesde(String dia, long ahora) {
        try {
            long a = java.time.LocalDate.parse(dia).toEpochDay();
            long b = java.time.LocalDate.parse(Extras.dia(ahora)).toEpochDay();
            return Math.max(1, b - a);
        } catch (Exception e) {
            return 1;
        }
    }

    private static final String[] DIAS = {"dom", "lun", "mar", "mié", "jue", "vie", "sáb"};

    /** "hoy 18:00", "mañana 6:00" o "dom 3/1". */
    static String cuando(long t, long ahora) {
        long d = java.time.LocalDate.parse(Extras.dia(t)).toEpochDay() - java.time.LocalDate.parse(Extras.dia(ahora)).toEpochDay();
        if (d <= 0) return "hoy " + hora(t);
        if (d == 1) return "mañana " + hora(t);
        java.util.Calendar c = java.util.Calendar.getInstance(Extras.TZ);
        c.setTimeInMillis(t);
        return DIAS[c.get(java.util.Calendar.DAY_OF_WEEK) - 1] + " " + c.get(java.util.Calendar.DAY_OF_MONTH) + "/" + (c.get(java.util.Calendar.MONTH) + 1);
    }

    static String hora(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("H:mm", Locale.US);
        f.setTimeZone(Extras.TZ);
        return f.format(new Date(ms));
    }
}
