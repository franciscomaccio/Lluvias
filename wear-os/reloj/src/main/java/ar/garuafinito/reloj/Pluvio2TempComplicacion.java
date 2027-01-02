package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Esfera Pluviómetro 2: temperatura actual. */
public class Pluvio2TempComplicacion extends Pluvio2Numero {
    @Override protected double valor(JSONObject d) { return Formato.num(d, "temp_c"); }
    @Override protected String texto(double v) { return grados(v, 1); }
}
