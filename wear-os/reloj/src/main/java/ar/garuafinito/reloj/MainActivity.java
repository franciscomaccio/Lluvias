package ar.garuafinito.reloj;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.TextView;

import org.json.JSONObject;

/** Pantalla de la app en el reloj: muestra lo último y explica cómo poner la esfera y la tarjeta. */
public class MainActivity extends Activity {
    private final Handler h = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(R.layout.activity_main);
        findViewById(R.id.actualizar).setOnClickListener(v -> bajar());
        findViewById(R.id.brujula).setOnClickListener(v ->
                startActivity(new android.content.Intent(this, BrujulaActivity.class)));
        findViewById(R.id.abrir).setOnClickListener(v ->
                startActivity(new android.content.Intent(this, AbrirActivity.class)));
        Actualizar.programar(this);
        mostrar();
        bajar();
    }

    private void bajar() {
        ((TextView) findViewById(R.id.hace)).setText("Actualizando…");
        new Thread(() -> {
            try {
                Datos.actualizar(this);
                Actualizar.avisar(this);
            } catch (Exception ignored) { }
            h.post(this::mostrar);
        }).start();
    }

    private void mostrar() {
        JSONObject d = Datos.guardado(this);
        TextView temp = findViewById(R.id.temp);
        TextView det = findViewById(R.id.detalle);
        TextView hace = findViewById(R.id.hace);
        if (d == null) {
            temp.setText("—");
            det.setText("Sin datos todavía");
            hace.setText("Revisá que el reloj tenga internet");
            return;
        }
        temp.setText(Formato.temp(d));
        String maxMin = "";
        double max = Formato.num(d, "max_c"), min = Formato.num(d, "min_c");
        if (!Double.isNaN(max)) maxMin = "  ↑" + Formato.fmt(max, 1) + "°  ↓" + Formato.fmt(min, 1) + "°";
        det.setText(Formato.st(d) + maxMin);
        ((TextView) findViewById(R.id.hum)).setText(Formato.humedad(d));
        String r = Formato.rumbo(Formato.num(d, "wind_dir"));
        ((TextView) findViewById(R.id.viento)).setText(Formato.fmt(Formato.num(d, "wind_kmh"), 0) + (r.isEmpty() ? "" : " " + r));
        ((TextView) findViewById(R.id.lluvia)).setText(Formato.lluvia(d) + " mm");
        hace.setText(Formato.hace(d));
    }
}
