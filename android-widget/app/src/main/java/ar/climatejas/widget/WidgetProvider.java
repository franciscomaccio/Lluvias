package ar.climatejas.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

public class WidgetProvider extends AppWidgetProvider {
    static final String ACCION_REFRESCAR = "ar.climatejas.widget.REFRESCAR";
    private static final long VIEJO_MS = 30 * 60 * 1000L;
    private static final String[] RUMBOS = {"N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
            "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"};

    @Override
    public void onEnabled(Context ctx) {
        ActualizarWorker.programar(ctx);
        ActualizarWorker.ahora(ctx);
    }

    @Override
    public void onDisabled(Context ctx) {
        ActualizarWorker.cancelar(ctx);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        // Solo se dibuja lo guardado: la descarga la hace el trabajo periódico
        // (pedirla acá puede generar un bucle con WorkManager).
        ActualizarWorker.programar(ctx);
        for (int id : ids) dibujar(ctx, mgr, id, false);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle opciones) {
        dibujar(ctx, mgr, id, false);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (ACCION_REFRESCAR.equals(intent.getAction())) {
            dibujarTodos(ctx, true);
            ActualizarWorker.programar(ctx);
            ActualizarWorker.ahora(ctx);
            return;
        }
        super.onReceive(ctx, intent);
    }

    static void dibujarTodos(Context ctx, boolean cargando) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, WidgetProvider.class));
        for (int id : ids) dibujar(ctx, mgr, id, cargando);
    }

    private static void dibujar(Context ctx, AppWidgetManager mgr, int id, boolean cargando) {
        JSONObject d = Datos.guardado(ctx);
        RemoteViews grande = armarGrande(ctx, d, cargando);
        RemoteViews chico = armarChico(ctx, d);
        RemoteViews vista;
        if (Build.VERSION.SDK_INT >= 31) {
            Map<SizeF, RemoteViews> porTamano = new HashMap<>();
            porTamano.put(new SizeF(110f, 40f), chico);
            porTamano.put(new SizeF(220f, 100f), grande);
            vista = new RemoteViews(porTamano);
        } else {
            Bundle op = mgr.getAppWidgetOptions(id);
            int ancho = op.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
            int alto = op.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110);
            vista = (ancho < 220 || alto < 100) ? chico : grande;
        }
        mgr.updateAppWidget(id, vista);
    }

    static RemoteViews armarGrande(Context ctx, JSONObject d, boolean cargando) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_grande);
        v.setInt(R.id.fondo, "setImageAlpha", Fondo.alfa(Fondo.opacidad(ctx)));
        v.setOnClickPendingIntent(R.id.raiz, abrirWeb(ctx));
        v.setOnClickPendingIntent(R.id.refrescar, refrescar(ctx));
        boolean nueva = Version.hayNueva(ctx);
        v.setViewVisibility(R.id.nueva, nueva ? View.VISIBLE : View.GONE);
        if (nueva) v.setOnClickPendingIntent(R.id.nueva, bajarApk(ctx));
        if (d == null) {
            v.setTextViewText(R.id.hora, cargando ? "Actualizando…" : "Cargando…");
            v.setViewVisibility(R.id.punto, View.GONE);
            ActualizarWorker.ahora(ctx);
            return v;
        }
        long obs = observado(d);
        boolean fresco = obs > 0 && System.currentTimeMillis() - obs < VIEJO_MS;
        v.setViewVisibility(R.id.punto, fresco ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.hora, cargando ? "Actualizando…" : hora(obs));

        v.setTextViewText(R.id.temp, num(d, "temp_c", 1) + "°");
        v.setTextViewText(R.id.sensacion, d.isNull("feels_like_c") ? "" : "Sensación " + num(d, "feels_like_c", 0) + "°");
        v.setTextViewText(R.id.maxmin, d.has("max_c")
                ? "Máx " + num(d, "max_c", 0) + "° · Mín " + num(d, "min_c", 0) + "°" : "");
        v.setTextViewText(R.id.humedad, num(d, "humidity", 0) + " %");

        String viento = num(d, "wind_kmh", 0) + " km/h";
        if (!d.isNull("wind_dir") && d.optDouble("wind_kmh", 0) >= 1) viento += " " + rumbo(d.optDouble("wind_dir"));
        v.setTextViewText(R.id.viento, viento);

        double tasa = d.optDouble("rain_rate_mmh", 0);
        boolean llueve = !Double.isNaN(tasa) && tasa > 0;
        v.setTextViewText(R.id.lluvia_titulo, llueve ? "Lloviendo " + fmt(tasa, 1) + " mm/h" : "Lluvia hoy");
        v.setTextColor(R.id.lluvia_titulo, ctx.getColor(llueve ? R.color.accent : R.color.ink_faint));
        v.setTextViewText(R.id.lluvia, num(d, "rain_daily_mm", 1) + " mm");
        return v;
    }

    private static RemoteViews armarChico(Context ctx, JSONObject d) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_chico);
        v.setInt(R.id.fondo, "setImageAlpha", Fondo.alfa(Fondo.opacidad(ctx)));
        v.setOnClickPendingIntent(R.id.raiz, abrirWeb(ctx));
        if (d == null) return v;
        v.setTextViewText(R.id.temp, num(d, "temp_c", 1) + "°");
        v.setTextViewText(R.id.resumen, num(d, "humidity", 0) + " % · " + num(d, "rain_daily_mm", 1) + " mm");
        return v;
    }

    private static PendingIntent abrirWeb(Context ctx) {
        // Si la PWA está instalada, Android la abre en lugar del navegador.
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(Datos.web(ctx)));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent bajarApk(Context ctx) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(Version.APK));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, 2, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent refrescar(Context ctx) {
        Intent i = new Intent(ctx, WidgetProvider.class).setAction(ACCION_REFRESCAR);
        return PendingIntent.getBroadcast(ctx, 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static long observado(JSONObject d) {
        String s = d.optString("observed_at", "");
        // Supabase devuelve p. ej. 2026-12-07T18:35:00+00:00
        String[] formatos = {"yyyy-MM-dd'T'HH:mm:ssXXX", "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"};
        for (String f : formatos) {
            try { return new SimpleDateFormat(f, Locale.US).parse(s).getTime(); } catch (Exception ignored) {}
        }
        return 0;
    }

    private static String hora(long ms) {
        if (ms <= 0) return "—";
        SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.US);
        f.setTimeZone(TimeZone.getDefault());
        return f.format(ms);
    }

    private static String rumbo(double grados) {
        int i = (int) Math.round(((grados % 360) + 360) % 360 / 22.5) % 16;
        return RUMBOS[i];
    }

    private static String num(JSONObject d, String col, int dec) {
        if (d.isNull(col) || !d.has(col)) return "—";
        return fmt(d.optDouble(col), dec);
    }

    private static String fmt(double x, int dec) {
        if (Double.isNaN(x)) return "—";
        String s = String.format(new Locale("es", "AR"), "%." + dec + "f", x);
        return s.equals("-0") || s.equals("-0,0") ? s.substring(1) : s;
    }
}
