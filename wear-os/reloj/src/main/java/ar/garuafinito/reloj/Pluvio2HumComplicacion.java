package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Esfera Pluviómetro 2: humedad. */
public class Pluvio2HumComplicacion extends Pluvio2Numero {
    @Override protected double valor(JSONObject d) { return Formato.num(d, "humidity"); }
    @Override protected String texto(double v) { return Math.round(v) + "%"; }
}
