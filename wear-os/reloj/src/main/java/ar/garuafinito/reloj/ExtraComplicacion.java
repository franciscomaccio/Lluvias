package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Línea larga: "Hum 58% · Viento 12 km/h SO" (corta: "58%" y "Hum"). */
public class ExtraComplicacion extends Complicacion {
    @Override protected String texto(JSONObject d) { return Formato.humedad(d); }
    @Override protected String titulo(JSONObject d) { return "Hum"; }
    @Override protected int icono(JSONObject d) { return 0; }
    @Override protected String descripcion(JSONObject d) {
        return "Hum " + Formato.humedad(d) + " · Viento " + Formato.viento(d);
    }
}
