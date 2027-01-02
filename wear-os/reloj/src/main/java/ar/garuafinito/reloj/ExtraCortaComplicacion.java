package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Humedad y viento en corto, para la esfera columna: "Hum 53% · 7 km/h N". */
public class ExtraCortaComplicacion extends Complicacion {
    @Override protected String texto(JSONObject d) { return Formato.humedad(d); }
    @Override protected String titulo(JSONObject d) { return "Hum"; }
    @Override protected int icono(JSONObject d) { return 0; }
    @Override protected String descripcion(JSONObject d) {
        return "Hum " + Formato.humedad(d) + " · " + Formato.viento(d);
    }
}
