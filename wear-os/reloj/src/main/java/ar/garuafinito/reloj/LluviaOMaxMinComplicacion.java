package ar.garuafinito.reloj;

import org.json.JSONObject;

/** Si llovió hoy muestra los mm; si no, la máxima y la mínima de hoy. */
public class LluviaOMaxMinComplicacion extends Complicacion {
    private static boolean llovio(JSONObject d) {
        double mm = Formato.num(d, "rain_daily_mm");
        return !Double.isNaN(mm) && mm > 0;
    }

    @Override protected String texto(JSONObject d) {
        if (llovio(d)) return Formato.lluvia(d);
        double max = Formato.num(d, "max_c"), min = Formato.num(d, "min_c");
        if (Double.isNaN(max)) return "0,0";
        return "↑" + Formato.fmt(max, 0) + "° ↓" + Formato.fmt(min, 0) + "°";
    }
    @Override protected String titulo(JSONObject d) {
        return llovio(d) || Double.isNaN(Formato.num(d, "max_c")) ? "mm hoy" : "";
    }
    @Override protected int icono(JSONObject d) { return llovio(d) ? R.drawable.ic_gota : R.drawable.ic_sol; }
    @Override protected String descripcion(JSONObject d) {
        if (llovio(d)) return "Lluvia de hoy " + Formato.lluvia(d) + " mm";
        return "Sin lluvia hoy. Máxima " + Formato.fmt(Formato.num(d, "max_c"), 0)
                + ", mínima " + Formato.fmt(Formato.num(d, "min_c"), 0);
    }
}
