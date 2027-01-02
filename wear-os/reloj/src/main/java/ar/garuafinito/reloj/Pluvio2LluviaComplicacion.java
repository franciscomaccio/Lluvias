package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Esfera Pluviómetro 2, barra de la derecha: la chance de lluvia más alta de las próximas 12 horas (0-100). */
public class Pluvio2LluviaComplicacion extends Pluvio2Numero {
    @Override protected double valor(JSONObject d) { return Formato.num(d, "pron_lluvia12"); }
    @Override protected float min() { return 0f; }
    @Override protected float max() { return 100f; }
    @Override protected String texto(double v) { return "Chance de lluvia: " + Math.round(v) + "%"; }
}
