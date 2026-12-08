package ar.climatejas.widget;

import android.content.Context;

import androidx.annotation.NonNull;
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

/** Baja los datos y redibuja todos los widgets. */
public class ActualizarWorker extends Worker {
    private static final String PERIODICO = "clima-periodico";
    private static final String YA = "clima-ya";

    public ActualizarWorker(@NonNull Context ctx, @NonNull WorkerParameters params) {
        super(ctx, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        try {
            Version.revisar(ctx, false);
            Datos.actualizar(ctx);
            WidgetProvider.dibujarTodos(ctx, false);
            return Result.success();
        } catch (Exception e) {
            WidgetProvider.dibujarTodos(ctx, false);
            return getRunAttemptCount() < 2 ? Result.retry() : Result.failure();
        }
    }

    private static Constraints conRed() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    /** Cada 15 minutos (el mínimo que permite Android). */
    static void programar(Context ctx) {
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(ActualizarWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(conRed())
                .build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(PERIODICO, ExistingPeriodicWorkPolicy.KEEP, req);
    }

    static void ahora(Context ctx) {
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(ActualizarWorker.class)
                .setConstraints(conRed())
                .build();
        WorkManager.getInstance(ctx).enqueueUniqueWork(YA, ExistingWorkPolicy.KEEP, req);
    }

    static void cancelar(Context ctx) {
        WorkManager.getInstance(ctx).cancelUniqueWork(PERIODICO);
    }
}
