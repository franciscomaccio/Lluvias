package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Presión de la estación: "1013" y "hPa". */
public class PresionComplicacion extends Complicacion {
    @Override protected String texto(JSONObject d) { return Formato.fmt(Formato.num(d, "pressure_hpa"), 0); }
    @Override protected String titulo(JSONObject d) { return "hPa"; }
    @Override protected int icono(JSONObject d) { return R.drawable.ic_presion; }
    @Override protected String descripcion(JSONObject d) { return "Presión " + texto(d) + " hectopascales"; }
}
