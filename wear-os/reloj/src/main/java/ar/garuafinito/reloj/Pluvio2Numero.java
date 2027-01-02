package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.RangedValueComplicationData;

import org.json.JSONObject;

/**
 * Esfera Pluviómetro 2: un número (temperatura, máxima, sensación o humedad).
 * VALUE = el número (la esfera lo usa para elegir el color), TEXT = cómo se muestra.
 */
public abstract class Pluvio2Numero extends ComplicacionDirecta {
    static final float MIN = -20f, MAX = 60f;

    /** El número, o NaN si no hay. */
    protected abstract double valor(JSONObject d);
    protected abstract String texto(double v);
    /** Texto extra (TITLE), o null. */
    protected String titulo(JSONObject d) { return null; }
    protected float min() { return MIN; }
    protected float max() { return MAX; }

    @Override protected ComplicationData datos(boolean preview) {
        JSONObject d = preview ? Formato.ejemplo() : Datos.guardado(this);
        if (d == null) return null;
        double v = valor(d);
        if (Double.isNaN(v)) return null;
        float f = (float) Math.max(min(), Math.min(max(), v));
        String t = texto(v);
        RangedValueComplicationData.Builder b = new RangedValueComplicationData.Builder(f, min(), max(), plano(t))
                .setText(plano(t)).setTapAction(Complicacion.abrir(this));
        String ti = titulo(d);
        if (ti != null) b.setTitle(plano(ti));
        return b.build();
    }

    static String grados(double v, int dec) { return Formato.fmt(v, dec) + "°"; }
}
