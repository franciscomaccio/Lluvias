package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Pastilla de lluvia de hoy: "3,2" y "mm hoy". */
public class LluviaComplicacion extends Complicacion {
    @Override protected String texto(JSONObject d) { return Formato.lluvia(d); }
    @Override protected String titulo(JSONObject d) { return "mm hoy"; }
    @Override protected int icono(JSONObject d) { return R.drawable.ic_gota; }
    @Override protected String descripcion(JSONObject d) {
        return "Lluvia de hoy " + Formato.lluvia(d) + " mm";
    }
}
