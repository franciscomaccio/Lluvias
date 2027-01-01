package ar.garuafinito.reloj;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;

import java.util.List;

/**
 * Brújula de astros: el mapa del cielo gira con el reloj y dice qué hay hacia donde mirás.
 * Usa el sensor de rotación (brújula + giróscopo) y corrige la declinación magnética de Córdoba.
 */
public class BrujulaActivity extends Activity implements SensorEventListener {
    private SensorManager sm;
    private Vista vista;
    private float declinacion;

    static PendingIntent abrir(Context ctx) {
        Intent i = new Intent(ctx, BrujulaActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        vista = new Vista(this);
        setContentView(vista);
        sm = (SensorManager) getSystemService(SENSOR_SERVICE);
        declinacion = new GeomagneticField((float) Astro.LAT, (float) Astro.LON, 600, System.currentTimeMillis()).getDeclination();
    }

    @Override protected void onResume() {
        super.onResume();
        Sensor s = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (s == null) s = sm.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
        vista.sinSensor = s == null;
        if (s != null) sm.registerListener(this, s, SensorManager.SENSOR_DELAY_GAME);
        vista.cielo = Astro.cielo(System.currentTimeMillis());
        vista.invalidate();
    }

    @Override protected void onPause() {
        super.onPause();
        sm.unregisterListener(this);
    }

    private final float[] rot = new float[9], ori = new float[3];
    private boolean primera = true;

    @Override public void onSensorChanged(SensorEvent e) {
        SensorManager.getRotationMatrixFromVector(rot, e.values);
        SensorManager.getOrientation(rot, ori);
        float az = (float) ((Math.toDegrees(ori[0]) + declinacion + 360) % 360);
        if (primera) { vista.rumbo = az; primera = false; }
        else {
            float dif = ((az - vista.rumbo + 540) % 360) - 180;
            vista.rumbo = (vista.rumbo + dif * 0.15f + 360) % 360;
        }
        vista.invalidate();
    }

    @Override public void onAccuracyChanged(Sensor s, int a) {
        vista.calibrar = a <= SensorManager.SENSOR_STATUS_ACCURACY_LOW;
    }

    static final String[] RUMBOS8 = {"N", "NE", "E", "SE", "S", "SO", "O", "NO"};

    static final class Vista extends View {
        float rumbo; boolean sinSensor, calibrar;
        List<Astro.Cuerpo> cielo;
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        private long ultimo;

        Vista(Context c) { super(c); }

        @Override protected void onDraw(Canvas cv) {
            int size = Math.min(getWidth(), getHeight());
            long ahora = System.currentTimeMillis();
            if (cielo == null || ahora - ultimo > 60000) { cielo = Astro.cielo(ahora); ultimo = ahora; }
            CieloRender.dibujar(cv, size, ahora, rumbo, true, cielo);
            float s = size / 450f, cx = size / 2f;
            // Flecha: hacia donde apunta el reloj.
            Path f = new Path();
            f.moveTo(cx, 44 * s); f.lineTo(cx + 13 * s, 70 * s); f.lineTo(cx, 64 * s); f.lineTo(cx - 13 * s, 70 * s); f.close();
            p.setColor(Color.rgb(124, 196, 236));
            cv.drawPath(f, p);
            // Qué hay adelante: el astro sobre el horizonte más cerca del rumbo (dentro de 25°).
            Astro.Cuerpo mejor = null; double mejorDif = 25;
            for (Astro.Cuerpo c : cielo) {
                if (c.alt < 0) continue;
                if (c.tipo == Astro.ESTRELLA && !CieloRender.conNombre(c) && !c.nombre.equals("Acrux") && !c.nombre.equals("Alnilam")) continue;
                double dif = Math.abs(((c.az - rumbo + 540) % 360) - 180) - (c.tipo != Astro.ESTRELLA ? 4 : 0);
                if (dif < mejorDif) { mejorDif = dif; mejor = c; }
            }
            p.setTextAlign(Paint.Align.CENTER);
            p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            p.setTextSize(15 * s);
            p.setColor(Color.rgb(124, 196, 236));
            String rumboTxt = sinSensor ? "SIN BRÚJULA EN ESTE RELOJ" : calibrar ? "MOVÉ EL RELOJ EN FORMA DE 8" : "MIRANDO AL " + RUMBOS8[(int) Math.round(rumbo / 45) % 8];
            cv.drawText(rumboTxt, cx, 200 * s, p);
            p.setColor(Color.WHITE);
            p.setTextSize(30 * s);
            String nombre = mejor == null ? "Nada a la vista" : mejor.nombre.equals("Acrux") ? "Cruz del Sur" : mejor.nombre.equals("Alnilam") ? "Tres Marías" : mejor.nombre;
            cv.drawText(nombre, cx, 240 * s, p);
            if (mejor != null) {
                p.setTypeface(Typeface.DEFAULT);
                p.setTextSize(15 * s);
                p.setColor(Color.rgb(201, 214, 223));
                double altSol = Astro.altSol(ahora);
                String vis = mejor.tipo <= Astro.LUNA || (mejor.nombre.equals("Venus") && altSol < 2) || altSol < -6 ? "a simple vista" : "de día no se ve";
                cv.drawText(Math.round(mejor.alt) + "° de altura · " + vis, cx, 266 * s, p);
            }
        }
    }
}
