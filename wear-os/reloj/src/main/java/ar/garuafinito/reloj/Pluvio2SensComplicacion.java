package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Esfera Pluviómetro 2: sensación térmica. */
public class Pluvio2SensComplicacion extends Pluvio2Numero {
    @Override protected double valor(JSONObject d) { double s = Formato.num(d, "feels_like_c");
        return Double.isNaN(s) ? Formato.num(d, "temp_c") : s; }
    /** La humedad va en el mismo dato (la esfera tiene un máximo de 8 complicaciones). */
    @Override protected String titulo(JSONObject d) {
        double h = Formato.num(d, "humidity");
        return Double.isNaN(h) ? "--" : Math.round(h) + "%";
    }
    @Override protected String texto(double v) { return grados(Math.round(v), 0); }
}
