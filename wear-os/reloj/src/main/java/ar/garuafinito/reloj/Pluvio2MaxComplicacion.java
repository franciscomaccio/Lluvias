package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Esfera Pluviómetro 2: máxima esperada para hoy (pronóstico, o lo medido si ya la pasó). */
public class Pluvio2MaxComplicacion extends Pluvio2Numero {
    @Override protected double valor(JSONObject d) { double p = Formato.num(d, "pron_max_c"), m = Formato.num(d, "max_c");
        if (Double.isNaN(p)) return m;
        return Double.isNaN(m) ? p : Math.max(p, m); }
    @Override protected String texto(double v) { return grados(Math.round(v), 0); }
}
