package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;

/** Esfera Pluviómetro: mm de hoy sobre la escala de la regla (10, 25, 50 o 100 mm). */
public class PluvioAguaComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        Estado e = estado(preview);
        if (e == null) return null;
        return rango((float) Math.min(e.mm, e.escala), (float) e.escala, "Lluvia de hoy " + Formato.fmt(e.mm, 1) + " mm");
    }
}
