package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Pastilla de temperatura: "24,8°" y "ST 25°". */
public class TempComplicacion extends Complicacion {
    @Override protected String texto(JSONObject d) { return Formato.temp(d); }
    @Override protected String titulo(JSONObject d) { return Formato.st(d); }
    @Override protected int icono(JSONObject d) { return R.drawable.ic_temp; }
    @Override protected String descripcion(JSONObject d) {
        return "Temperatura " + Formato.temp(d) + ", sensación " + Formato.st(d).substring(3);
    }
}
