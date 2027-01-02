package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Índice UV de la estación: "7" y "UV". */
public class UvComplicacion extends Complicacion {
    @Override protected String texto(JSONObject d) { return Formato.fmt(Formato.num(d, "uvi"), 0); }
    @Override protected String titulo(JSONObject d) { return "UV"; }
    @Override protected int icono(JSONObject d) { return R.drawable.ic_sol; }
    @Override protected String descripcion(JSONObject d) { return "Índice UV " + texto(d); }
}
