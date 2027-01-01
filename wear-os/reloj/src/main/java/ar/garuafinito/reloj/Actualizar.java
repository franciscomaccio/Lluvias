package ar.garuafinito.reloj;

import android.content.ComponentName;
import android.content.Context;

import androidx.annotation.NonNull;
import androidx.wear.tiles.TileService;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.concurrent.TimeUnit;

/** Baja los datos de la estación y avisa a la esfera y a la tarjeta. */
public class Actualizar extends Worker {
    private static final String PERIODICO = "garua-periodico";
    private static final String YA = "garua-ya";

    public Actualizar(@NonNull Context ctx, @NonNull WorkerParameters params) {
        super(ctx, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        try {
            Datos.actualizar(ctx);
            Extras.actualizar(ctx);
            avisar(ctx);
            return Result.success();
        } catch (Exception e) {
            return getRunAttemptCount() < 2 ? Result.retry() : Result.failure();
        }
    }

    /** Pide a la esfera y a la tarjeta que se redibujen con lo guardado. */
    static void avisar(Context ctx) {
        Class<?>[] comps = {TempComplicacion.class, LluviaComplicacion.class, ExtraComplicacion.class,
                LluviaOMaxMinComplicacion.class, UvComplicacion.class, PresionComplicacion.class,
                ExtraCortaComplicacion.class, PluvioEstadoComplicacion.class, PluvioAguaComplicacion.class,
                PluvioDatoComplicacion.class, PluvioSubComplicacion.class, PluvioLineaComplicacion.class, CieloComplicacion.class, CieloTextoComplicacion.class,
                CieloSolComplicacion.class, CieloLunaComplicacion.class, CieloMercurioComplicacion.class, CieloVenusComplicacion.class,
                CieloMarteComplicacion.class, CieloJupiterComplicacion.class, CieloSaturnoComplicacion.class,
                Pluvio2TempComplicacion.class, Pluvio2MaxComplicacion.class, Pluvio2SensComplicacion.class, Pluvio2HumComplicacion.class};
        for (Class<?> c : comps) {
            try {
                ComplicationDataSourceUpdateRequester.create(ctx, new ComponentName(ctx, c)).requestUpdateAll();
            } catch (Exception ignored) { }
        }
        try {
            TileService.getUpdater(ctx).requestUpdate(GaruaTile.class);
        } catch (Exception ignored) { }
    }

    private static Constraints conRed() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    /** Cada 15 minutos (el mínimo que permite Android). */
    static void programar(Context ctx) {
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(Actualizar.class, 15, TimeUnit.MINUTES)
                .setConstraints(conRed())
                .build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(PERIODICO, ExistingPeriodicWorkPolicy.KEEP, req);
    }

    static void ahora(Context ctx) {
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(Actualizar.class)
                .setConstraints(conRed())
                .build();
        WorkManager.getInstance(ctx).enqueueUniqueWork(YA, ExistingWorkPolicy.REPLACE, req);
    }
}
