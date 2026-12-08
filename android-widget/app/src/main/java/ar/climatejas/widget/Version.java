package ar.climatejas.widget;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Versión instalada y aviso de versión nueva (consulta GitHub Releases cada 6 horas). */
final class Version {
    static final String APK = "https://github.com/franciscomaccio/Lluvias/releases/download/widget/clima-tejas-widget.apk";
    private static final String API = "https://api.github.com/repos/franciscomaccio/Lluvias/releases/tags/widget";
    private static final String PREFS = "version";
    private static final long CADA_MS = 6 * 3600 * 1000L;

    private Version() {}

    /** Número de compilación instalado (el workflow usa el número de corrida). */
    @SuppressWarnings("deprecation")
    static long instalada(Context ctx) {
        try {
            PackageInfo p = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    /** Última publicada según la última consulta (0 si no se sabe). */
    static long ultima(Context ctx) {
        return prefs(ctx).getLong("ultima", 0);
    }

    static boolean hayNueva(Context ctx) {
        long u = ultima(ctx), i = instalada(ctx);
        return u > 0 && i > 0 && u > i;
    }

    /** Consulta GitHub si pasaron más de 6 horas (o si se fuerza). No tira excepciones. */
    static void revisar(Context ctx, boolean forzar) {
        SharedPreferences p = prefs(ctx);
        long ahora = System.currentTimeMillis();
        if (!forzar && ahora - p.getLong("revisado", 0) < CADA_MS) return;
        try {
            HttpURLConnection con = (HttpURLConnection) new URL(API).openConnection();
            con.setConnectTimeout(15000);
            con.setReadTimeout(15000);
            con.setRequestProperty("Accept", "application/vnd.github+json");
            con.setRequestProperty("User-Agent", "clima-tejas-widget");
            try {
                if (con.getResponseCode() != 200) return;
                try (InputStream in = con.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    String nombre = new JSONObject(out.toString("UTF-8")).optString("name", "");
                    Matcher m = Pattern.compile("#(\\d+)").matcher(nombre);
                    if (m.find()) p.edit().putLong("ultima", Long.parseLong(m.group(1))).apply();
                }
            } finally {
                con.disconnect();
            }
            p.edit().putLong("revisado", ahora).apply();
        } catch (Exception ignored) {
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
