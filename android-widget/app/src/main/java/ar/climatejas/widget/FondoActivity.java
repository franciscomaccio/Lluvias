package ar.climatejas.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.SeekBar;
import android.widget.TextView;

/**
 * Elegir la opacidad del fondo del widget. Se abre desde la app ("Fondo del widget")
 * o al tocar el lápiz / "Configurar" del widget en la pantalla de inicio.
 */
public class FondoActivity extends Activity {
    private static final int PASO = 5;
    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private int pct;
    private ImageView fondoMuestra;
    private TextView valor;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(R.layout.activity_fondo);

        Intent in = getIntent();
        if (in != null && in.getExtras() != null) {
            widgetId = in.getExtras().getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        }
        // Si el usuario sale con "atrás" al agregar un widget, igual queda agregado con lo que ya había.
        responder();

        pct = Fondo.opacidad(this);
        valor = findViewById(R.id.valor);

        // Vista previa: el mismo widget que se dibuja en la pantalla de inicio.
        ViewGroup muestra = findViewById(R.id.muestra);
        View w = WidgetProvider.armarGrande(this, Datos.guardado(this), false).apply(this, muestra);
        quitarToques(w);
        muestra.addView(w);
        fondoMuestra = w.findViewById(R.id.fondo);

        SeekBar barra = findViewById(R.id.barra);
        barra.setMax(100 / PASO);
        barra.setProgress(pct / PASO);
        barra.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar s, int p, boolean user) { mostrar(p * PASO); }
            @Override public void onStartTrackingTouch(SeekBar s) {}
            @Override public void onStopTrackingTouch(SeekBar s) {}
        });

        int[][] atajos = {{R.id.p0, 0}, {R.id.p25, 25}, {R.id.p50, 50}, {R.id.p75, 75}, {R.id.p100, 100}};
        for (int[] a : atajos) {
            int v = a[1];
            findViewById(a[0]).setOnClickListener(x -> barra.setProgress(v / PASO));
        }

        findViewById(R.id.listo).setOnClickListener(x -> {
            Fondo.guardar(this, pct);
            WidgetProvider.dibujarTodos(this, false);
            responder();
            finish();
        });
        mostrar(pct);
    }

    private void mostrar(int p) {
        pct = p;
        fondoMuestra.setImageAlpha(Fondo.alfa(p));
        valor.setText(p == 0 ? "Transparente" : p == 100 ? "Sólido" : p + " %");
    }

    private void responder() {
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return;
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
    }

    private static void quitarToques(View v) {
        v.setOnClickListener(null);
        v.setClickable(false);
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) quitarToques(g.getChildAt(i));
        }
    }
}
