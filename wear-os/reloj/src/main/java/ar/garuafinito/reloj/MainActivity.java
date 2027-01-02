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
        findViewById(R.id.viaje).setOnClickListener(v -> pedirUbicacion());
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
                try { Viaje.actualizar(this); } catch (Exception ignored) { }
                Actualizar.avisar(this);
            } catch (Exception ignored) { }
            h.post(this::mostrar);
        }).start();
    }

    /** Clima de viaje: primero la ubicación, después "todo el tiempo" (para que ande con la app cerrada). */
    private void pedirUbicacion() {
        if (!Viaje.conPermiso(this)) requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
        else if (!Viaje.conPermisoFondo(this)) requestPermissions(new String[]{android.Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 2);
        mostrarViaje();
    }

    @Override
    public void onRequestPermissionsResult(int req, @androidx.annotation.NonNull String[] p, @androidx.annotation.NonNull int[] r) {
        super.onRequestPermissionsResult(req, p, r);
        if (req == 1 && Viaje.conPermiso(this) && !Viaje.conPermisoFondo(this))
            requestPermissions(new String[]{android.Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 2);
        mostrarViaje();
        if (Viaje.conPermiso(this)) bajar();
    }

    private void mostrarViaje() {
        TextView b = findViewById(R.id.viaje);
        JSONObject v = Viaje.guardado(this);
        if (!Viaje.conPermiso(this) || !Viaje.conPermisoFondo(this)) b.setText("Activar clima de viaje");
        else if (v != null) b.setText("De viaje: " + (v.optString("ciudad").isEmpty() ? "clima de la zona" : v.optString("ciudad")));
        else b.setText("Clima de viaje activado");
    }

    private void mostrar() {
        mostrarViaje();
        JSONObject d = Datos.guardadoCasa(this);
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
