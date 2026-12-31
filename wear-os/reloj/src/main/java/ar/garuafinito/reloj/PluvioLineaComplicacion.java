package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;

/** Esfera Pluviómetro: la línea de abajo (última lluvia, etc.). */
public class PluvioLineaComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        Estado e = estado(preview);
        if (e == null) return null;
        return largo(e.linea, "");
    }
}
