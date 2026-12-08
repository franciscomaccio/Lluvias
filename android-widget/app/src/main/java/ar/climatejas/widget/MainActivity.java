package ar.climatejas.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(R.layout.activity_main);
        ActualizarWorker.programar(this);
        ActualizarWorker.ahora(this);

        AppWidgetManager mgr = AppWidgetManager.getInstance(this);
        Button agregar = findViewById(R.id.agregar);
        if (Build.VERSION.SDK_INT >= 26 && mgr.isRequestPinAppWidgetSupported()) {
            agregar.setOnClickListener(v -> {
                mgr.requestPinAppWidget(new ComponentName(this, WidgetProvider.class), null, null);
            });
        } else {
            agregar.setVisibility(View.GONE);
            ((TextView) findViewById(R.id.texto)).setText(
                    "Mantené apretada la pantalla de inicio, tocá Widgets y buscá Clima Tejas.");
        }

        mostrarVersion();
        new Thread(() -> {
            Version.revisar(this, true);
            runOnUiThread(this::mostrarVersion);
            WidgetProvider.dibujarTodos(this, false);
        }).start();
        findViewById(R.id.actualizar).setOnClickListener(v ->
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Version.APK))));

        findViewById(R.id.fondo).setOnClickListener(v ->
                startActivity(new Intent(this, FondoActivity.class)));

        findViewById(R.id.abrir).setOnClickListener(v ->
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Datos.web(this)))));
    }

    private void mostrarVersion() {
        if (isFinishing()) return;
        boolean nueva = Version.hayNueva(this);
        ((TextView) findViewById(R.id.version)).setText(nueva
                ? "Versión " + Version.instalada(this) + " · hay una nueva (" + Version.ultima(this) + ")"
                : "Versión " + Version.instalada(this));
        findViewById(R.id.actualizar).setVisibility(nueva ? View.VISIBLE : View.GONE);
    }
}
